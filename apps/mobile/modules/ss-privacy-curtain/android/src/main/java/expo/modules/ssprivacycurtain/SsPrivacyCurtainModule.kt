package expo.modules.ssprivacycurtain

import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Matches Colors.gray[950] (#0A0A0A) in apps/mobile/styles/colors.ts.
private const val CURTAIN_COLOR = 0xFF0A0A0A.toInt()
private const val CURTAIN_TAG = "ss_privacy_curtain"

/**
 * Covers the Activity's decor view natively when the app pauses so the screen
 * is already opaque before the OS takes a recents snapshot or turns off the
 * display, and stays covered on resume until JS explicitly dismisses it after
 * rendering /unlock (or confirming no lock is needed).
 */
class SsPrivacyCurtainModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var enabled = false
  @Volatile private var isForeground = true

  override fun definition() = ModuleDefinition {
    Name("SsPrivacyCurtain")

    Function("setEnabled") { isEnabled: Boolean ->
      enabled = isEnabled
      runOnMain {
        applyRecentsScreenshotPolicy(isEnabled)
        if (!isEnabled) {
          removeCurtain()
        }
      }
    }

    // A hide queued by JS before the activity paused must not remove the
    // curtain the pause installed; the next `active` event issues a fresh hide.
    Function("hideCurtain") {
      runOnMain {
        if (isForeground) {
          removeCurtain()
        }
      }
    }

    OnActivityEntersBackground {
      isForeground = false
      if (!enabled) {
        return@OnActivityEntersBackground
      }
      runOnMain {
        showCurtain()
      }
    }

    OnActivityEntersForeground {
      isForeground = true
      runOnMain {
        applyRecentsScreenshotPolicy(enabled)
      }
    }

    OnDestroy {
      runOnMain {
        removeCurtain()
      }
    }
  }

  private fun runOnMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
      block()
    } else {
      mainHandler.post(block)
    }
  }

  private fun applyRecentsScreenshotPolicy(isEnabled: Boolean) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      return
    }
    val activity: Activity = appContext.currentActivity ?: return
    // Prevents the OS from capturing/showing sensitive UI in the Recents
    // overview without blocking in-app screenshots when the user wants them.
    activity.setRecentsScreenshotEnabled(!isEnabled)
  }

  private fun showCurtain() {
    val activity: Activity = appContext.currentActivity ?: return
    val decorView = activity.window?.decorView as? ViewGroup ?: return
    val existing = decorView.findViewWithTag<View>(CURTAIN_TAG)
    if (existing != null) {
      existing.visibility = View.VISIBLE
      existing.bringToFront()
      return
    }
    val curtain = View(activity).apply {
      tag = CURTAIN_TAG
      setBackgroundColor(CURTAIN_COLOR)
      isClickable = true
      isFocusable = true
      elevation = Float.MAX_VALUE
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
      )
    }
    decorView.addView(curtain)
  }

  private fun removeCurtain() {
    val activity: Activity = appContext.currentActivity ?: return
    val decorView = activity.window?.decorView as? ViewGroup ?: return
    val existing = decorView.findViewWithTag<View>(CURTAIN_TAG) ?: return
    decorView.removeView(existing)
  }
}
