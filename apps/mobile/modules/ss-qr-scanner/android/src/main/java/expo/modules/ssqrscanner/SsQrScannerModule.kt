package expo.modules.ssqrscanner

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SsQrScannerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SsQrScanner")

    View(SsQrScannerView::class) {
      Events("onCodeScanned", "onCameraError", "onMetrics")

      Prop("scanning") { view: SsQrScannerView, scanning: Boolean ->
        view.scanning = scanning
      }

      Prop("zoom") { view: SsQrScannerView, zoom: Float ->
        view.setZoom(zoom)
      }

      Prop("torch") { view: SsQrScannerView, torch: Boolean ->
        view.setTorch(torch)
      }

      Prop("reportMetrics") { view: SsQrScannerView, reportMetrics: Boolean ->
        view.reportMetrics = reportMetrics
      }

      OnViewDestroys { view: SsQrScannerView ->
        view.release()
      }
    }
  }
}
