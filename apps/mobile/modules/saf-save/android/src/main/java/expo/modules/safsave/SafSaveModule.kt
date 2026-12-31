package expo.modules.safsave

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.toCodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream
import java.io.IOException
import java.io.InputStream
import java.nio.charset.StandardCharsets

private const val REQUEST_CODE = 74
private const val COPY_BUFFER_BYTES = 64 * 1024

class SafSaveInProgressException :
  CodedException("A save is already in progress")

class SafSaveModule : Module() {
  private var pendingBase64 = false
  private var pendingContents: String? = null
  private var pendingSourceUri: String? = null
  private var pendingPromise: Promise? = null

  private fun openSourceStream(resolver: ContentResolver, sourceUri: String): InputStream {
    val parsed = Uri.parse(sourceUri)
    return if (parsed.scheme == "content") {
      resolver.openInputStream(parsed)
        ?: throw IOException("Unable to open the source file")
    } else {
      val path = if (parsed.scheme == "file") parsed.path else sourceUri
      if (path.isNullOrEmpty()) {
        throw IOException("Invalid source file URI")
      }
      FileInputStream(File(path))
    }
  }

  private fun launchCreateDocument(filename: String, mimeType: String) {
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = mimeType
      putExtra(Intent.EXTRA_TITLE, filename)
    }
    appContext.throwingActivity.startActivityForResult(intent, REQUEST_CODE)
  }

  override fun definition() = ModuleDefinition {
    Name("SafSave")

    AsyncFunction("saveDocument") { filename: String, mimeType: String, contents: String, encoding: String, promise: Promise ->
      if (pendingPromise != null) {
        throw SafSaveInProgressException()
      }
      launchCreateDocument(filename, mimeType)
      pendingContents = contents
      pendingSourceUri = null
      pendingBase64 = encoding == "base64"
      pendingPromise = promise
    }

    AsyncFunction("copyDocument") { sourceUri: String, filename: String, mimeType: String, promise: Promise ->
      if (pendingPromise != null) {
        throw SafSaveInProgressException()
      }
      launchCreateDocument(filename, mimeType)
      pendingContents = null
      pendingSourceUri = sourceUri
      pendingBase64 = false
      pendingPromise = promise
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_CODE) {
        return@OnActivityResult
      }
      val promise = pendingPromise
      val contents = pendingContents
      val sourceUri = pendingSourceUri
      val isBase64 = pendingBase64
      pendingPromise = null
      pendingContents = null
      pendingSourceUri = null
      pendingBase64 = false
      if (promise == null) {
        return@OnActivityResult
      }
      if (payload.resultCode != Activity.RESULT_OK) {
        promise.resolve(false)
        return@OnActivityResult
      }
      val uri = payload.data?.data
      if (uri == null || (contents == null && sourceUri == null)) {
        promise.resolve(false)
        return@OnActivityResult
      }
      val resolver = appContext.reactContext?.contentResolver
      if (resolver == null) {
        promise.reject(CodedException("React context lost"))
        return@OnActivityResult
      }
      Thread {
        try {
          if (sourceUri != null) {
            openSourceStream(resolver, sourceUri).use { input ->
              resolver.openOutputStream(uri, "wt")?.use { output ->
                input.copyTo(output, COPY_BUFFER_BYTES)
              } ?: throw IOException("Unable to open the selected file")
            }
          } else {
            val nonNullContents = contents ?: throw IOException("Missing file contents")
            val bytes =
              if (isBase64) {
                Base64.decode(nonNullContents, Base64.DEFAULT)
              } else {
                nonNullContents.toByteArray(StandardCharsets.UTF_8)
              }
            resolver.openOutputStream(uri, "wt")?.use { output ->
              output.write(bytes)
            } ?: throw IOException("Unable to open the selected file")
          }
          promise.resolve(true)
        } catch (error: Throwable) {
          promise.reject(error.toCodedException())
        }
      }.start()
    }
  }
}
