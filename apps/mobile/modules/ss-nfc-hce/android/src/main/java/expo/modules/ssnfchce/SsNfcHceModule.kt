package expo.modules.ssnfchce

import android.content.ComponentName
import android.content.pm.PackageManager
import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SsNfcHceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SsNfcHce")

    Events("onHceEvent")

    OnStartObserving {
      SatsignerHceRepository.setListener { event ->
        sendEvent("onHceEvent", event)
      }
    }

    OnStopObserving {
      SatsignerHceRepository.setListener(null)
    }

    OnDestroy {
      stopEmulationInternal()
      SatsignerHceRepository.setListener(null)
    }

    Function("getCapabilities") {
      val context = appContext.reactContext
      val pm = context?.packageManager
      val adapter = context?.let { NfcAdapter.getDefaultAdapter(it) }
      val hasNfcHardware =
        pm?.hasSystemFeature(PackageManager.FEATURE_NFC) == true || adapter != null
      val hasHceFeature =
        pm?.hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION) == true
      val isNfcEnabled = adapter?.isEnabled == true
      val isSecureNfcSupported =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          adapter?.isSecureNfcSupported == true
        } else {
          false
        }
      val isSecureNfcEnabled =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          adapter?.isSecureNfcEnabled == true
        } else {
          false
        }

      mapOf(
        "androidApiLevel" to Build.VERSION.SDK_INT,
        "deviceModel" to (Build.MODEL ?: "unknown"),
        "hasHceFeature" to hasHceFeature,
        "hasNfcHardware" to hasNfcHardware,
        "isNfcEnabled" to isNfcEnabled,
        "isSecureNfcEnabled" to isSecureNfcEnabled,
        "isSecureNfcSupported" to isSecureNfcSupported,
        "manufacturer" to (Build.MANUFACTURER ?: "unknown")
      )
    }

    AsyncFunction("startEmulation") { payloadBase64: String, ndefBase64: String?, transferIdHash: Int ->
      val payloadBytes = Base64.decode(payloadBase64, Base64.DEFAULT)
      val ndefBytes = ndefBase64?.let { Base64.decode(it, Base64.DEFAULT) }
      SatsignerHceRepository.start(payloadBytes, ndefBytes, transferIdHash)

      val activity = appContext.currentActivity
      val context = appContext.reactContext
      val adapter = context?.let { NfcAdapter.getDefaultAdapter(it) }

      if (activity != null && adapter != null) {
        activity.runOnUiThread {
          try {
            val cardEmulation = CardEmulation.getInstance(adapter)
            val component = ComponentName(activity, SatsignerHceService::class.java)
            cardEmulation.setPreferredService(activity, component)
          } catch (_: Throwable) {
            // Some OEMs restrict setPreferredService when activity is transitioning;
            // HCE still functions via AID routing.
          }

          if (Build.VERSION.SDK_INT >= 35) {
            try {
              adapter.setDiscoveryTechnology(
                activity,
                NfcAdapter.FLAG_READER_DISABLE,
                NfcAdapter.FLAG_LISTEN_NFC_PASSIVE_A or NfcAdapter.FLAG_LISTEN_NFC_PASSIVE_B
              )
            } catch (_: Throwable) {
              // Optional optimization on Android 15+ to prevent reader-polling collisions.
            }
          }
        }
      }
      true
    }

    AsyncFunction("stopEmulation") {
      stopEmulationInternal()
      true
    }
  }

  private fun stopEmulationInternal() {
    SatsignerHceRepository.stop()
    val activity = appContext.currentActivity
    val context = appContext.reactContext
    val adapter = context?.let { NfcAdapter.getDefaultAdapter(it) }

    if (activity != null && adapter != null) {
      activity.runOnUiThread {
        try {
          val cardEmulation = CardEmulation.getInstance(adapter)
          cardEmulation.unsetPreferredService(activity)
        } catch (_: Throwable) {
          // Ignore cleanup errors when activity is already finishing.
        }

        if (Build.VERSION.SDK_INT >= 35) {
          try {
            adapter.resetDiscoveryTechnology(activity)
          } catch (_: Throwable) {
            // Ignore cleanup errors.
          }
        }
      }
    }
  }
}
