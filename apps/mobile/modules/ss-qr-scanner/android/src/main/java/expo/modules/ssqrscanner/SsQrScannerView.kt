package expo.modules.ssqrscanner

import android.content.Context
import android.os.SystemClock
import android.util.Size
import android.view.ViewGroup
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceOrientedMeteringPointFactory
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import zxingcpp.BarcodeReader

// The same payload is reported again only after this long, so a QR code held
// in front of the camera doesn't flood JS with one event per frame. Animated
// multi-part QR codes change payload every frame and are always reported.
private const val REPEAT_INTERVAL_MS = 1_000L

// CameraX analyses at 640x480 by default, too coarse for dense PSBT, UR and
// BBQr frames. Full HD keeps their modules resolvable without the decode cost
// of the sensor's maximum resolution.
private val ANALYSIS_TARGET_SIZE = Size(1920, 1080)

// The center focus and metering pass set when the camera binds auto-cancels
// after this long, and autofocus goes back to continuous.
private const val FOCUS_METERING_AUTO_CANCEL_SECONDS = 3L

// Decode metrics go to JS at most this often.
private const val METRICS_REPORT_INTERVAL_MS = 500L

class SsQrScannerView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val onCodeScanned by EventDispatcher()
  private val onCameraError by EventDispatcher()
  private val onMetrics by EventDispatcher()
  private val previewView = PreviewView(context).apply {
    layoutParams = ViewGroup.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT
    )
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
  }
  private val analysisExecutor: ExecutorService = Executors.newSingleThreadExecutor()
  // Fast reader runs first on every camera frame with minimal CPU cost (~4-10 ms),
  // enabling 10-20 FPS animated QR capture. Only if it misses does the harder
  // fallback reader run (invert + rotate + downscale for tricky screens/angles).
  private val fastReader = BarcodeReader(
    BarcodeReader.Options(
      formats = setOf(BarcodeReader.Format.QR_CODE),
      tryHarder = false,
      tryRotate = false,
      tryInvert = false,
      tryDownscale = false
    )
  )
  private val thoroughReader = BarcodeReader(
    BarcodeReader.Options(
      formats = setOf(BarcodeReader.Format.QR_CODE),
      tryHarder = true,
      tryRotate = true,
      // Terminals often draw QR codes light-on-dark once ANSI colors are stripped.
      tryInvert = true,
      // Off by default in the Android wrapper. Full HD frames of a soft or
      // screen-sized QR code only decode once downscaled.
      tryDownscale = true
    )
  )
  private var cameraProvider: ProcessCameraProvider? = null
  private var camera: Camera? = null
  private var zoom = 0f
  private var torch = false
  private var lastPayload: String? = null
  private var lastReportedAt = 0L
  private var released = false
  private var framesAnalyzed = 0L
  private var framesDecoded = 0L
  private var totalDecodeMs = 0L
  private var lastMetricsAt = 0L

  @Volatile
  var scanning = true

  @Volatile
  var reportMetrics = false

  init {
    addView(previewView)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    startCamera()
  }

  override fun onDetachedFromWindow() {
    cameraProvider?.unbindAll()
    super.onDetachedFromWindow()
  }

  fun setZoom(value: Float) {
    zoom = value.coerceIn(0f, 1f)
    camera?.cameraControl?.setLinearZoom(zoom)
  }

  fun setTorch(enabled: Boolean) {
    torch = enabled
    camera?.cameraControl?.enableTorch(torch)
  }

  fun release() {
    released = true
    cameraProvider?.unbindAll()
    analysisExecutor.shutdown()
  }

  private fun startCamera() {
    if (released) {
      return
    }
    val lifecycleOwner = appContext.currentActivity as? LifecycleOwner ?: return
    val providerFuture = ProcessCameraProvider.getInstance(context)
    providerFuture.addListener({
      // The provider resolves asynchronously: the view may have been released
      // or detached meanwhile, and binding then would leave the camera on with
      // nothing left to unbind it.
      if (released || !isAttachedToWindow) {
        return@addListener
      }
      try {
        bindCamera(providerFuture.get(), lifecycleOwner)
      } catch (error: Exception) {
        reportCameraError(error)
      }
    }, ContextCompat.getMainExecutor(context))
  }

  private fun bindCamera(provider: ProcessCameraProvider, lifecycleOwner: LifecycleOwner) {
    cameraProvider = provider
    val preview = Preview.Builder().build().also {
      it.surfaceProvider = previewView.surfaceProvider
    }
    val analysis = ImageAnalysis.Builder()
      .setResolutionSelector(
        ResolutionSelector.Builder()
          .setResolutionStrategy(
            ResolutionStrategy(
              ANALYSIS_TARGET_SIZE,
              ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER
            )
          )
          .build()
      )
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .build()
    analysis.setAnalyzer(analysisExecutor, ::analyze)
    provider.unbindAll()
    camera = provider.bindToLifecycle(
      lifecycleOwner,
      CameraSelector.DEFAULT_BACK_CAMERA,
      preview,
      analysis
    )
    camera?.cameraControl?.setLinearZoom(zoom)
    camera?.cameraControl?.enableTorch(torch)
    // One AF/AE pass on the center of the preview, where the QR code is aimed.
    // Focus stays locked until the action auto-cancels.
    val factory = SurfaceOrientedMeteringPointFactory(1f, 1f)
    val centerPoint = factory.createPoint(0.5f, 0.5f)
    val focusAction = FocusMeteringAction.Builder(
      centerPoint,
      FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE
    )
      .setAutoCancelDuration(FOCUS_METERING_AUTO_CANCEL_SECONDS, TimeUnit.SECONDS)
      .build()
    runCatching { camera?.cameraControl?.startFocusAndMetering(focusAction) }
  }

  // No back camera, camera in use by another app, or disabled by device policy.
  private fun reportCameraError(error: Exception) {
    camera = null
    cameraProvider?.unbindAll()
    onCameraError(mapOf("message" to (error.message ?: error.javaClass.simpleName)))
  }

  private fun analyze(image: ImageProxy) {
    image.use {
      if (!scanning) {
        return
      }
      val startedAt = SystemClock.elapsedRealtime()
      val fastPayload = runCatching { fastReader.read(image) }
        .getOrNull()
        ?.firstNotNullOfOrNull { result -> result.text?.takeIf { it.isNotEmpty() } }
      val payload = fastPayload ?: runCatching { thoroughReader.read(image) }
        .getOrNull()
        ?.firstNotNullOfOrNull { result -> result.text?.takeIf { it.isNotEmpty() } }
      val elapsedMs = SystemClock.elapsedRealtime() - startedAt

      framesAnalyzed += 1
      totalDecodeMs += elapsedMs
      if (payload != null) {
        framesDecoded += 1
      }

      val now = SystemClock.elapsedRealtime()
      if (reportMetrics && now - lastMetricsAt >= METRICS_REPORT_INTERVAL_MS) {
        val avgMs = if (framesAnalyzed > 0) totalDecodeMs.toDouble() / framesAnalyzed else 0.0
        val analyzed = framesAnalyzed
        val decoded = framesDecoded
        val width = image.width
        val height = image.height
        lastMetricsAt = now
        post {
          onMetrics(
            mapOf(
              "framesAnalyzed" to analyzed,
              "framesDecoded" to decoded,
              "avgDecodeMs" to avgMs,
              "lastDecodeMs" to elapsedMs,
              "width" to width,
              "height" to height
            )
          )
        }
      }

      if (payload == null) {
        return
      }
      if (payload == lastPayload && now - lastReportedAt < REPEAT_INTERVAL_MS) {
        return
      }
      lastPayload = payload
      lastReportedAt = now
      post { onCodeScanned(mapOf("data" to payload)) }
    }
  }
}
