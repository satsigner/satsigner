import ExpoModulesCore
import UIKit

// Matches Colors.gray[950] (#0A0A0A) in apps/mobile/styles/colors.ts.
private let curtainColor = UIColor(red: 10.0 / 255.0, green: 10.0 / 255.0, blue: 10.0 / 255.0, alpha: 1.0)
private let curtainTag = 0x5353_5043

/**
 * Covers the active key window synchronously when the app is about to resign
 * active or enter the background (including screen lock), before iOS captures
 * the app-switcher snapshot. Stays covered on foreground return until JS
 * explicitly dismisses it after rendering /unlock (or confirming no lock).
 */
public final class SsPrivacyCurtainModule: Module {
  private var enabled = false
  private var observers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("SsPrivacyCurtain")

    OnCreate {
      let center = NotificationCenter.default
      let resignObserver = center.addObserver(
        forName: UIApplication.willResignActiveNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.handleWillResignActive()
      }
      let backgroundObserver = center.addObserver(
        forName: UIApplication.didEnterBackgroundNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.handleWillResignActive()
      }
      observers = [resignObserver, backgroundObserver]
    }

    OnDestroy {
      let center = NotificationCenter.default
      for observer in observers {
        center.removeObserver(observer)
      }
      observers = []
      DispatchQueue.main.async { [weak self] in
        self?.removeCurtain()
      }
    }

    Function("setEnabled") { (isEnabled: Bool) in
      self.enabled = isEnabled
      if !isEnabled {
        DispatchQueue.main.async { [weak self] in
          self?.removeCurtain()
        }
      }
    }

    Function("hideCurtain") {
      DispatchQueue.main.async { [weak self] in
        self?.removeCurtain()
      }
    }
  }

  private func handleWillResignActive() {
    guard enabled else { return }
    showCurtain()
  }

  private func targetWindows() -> [UIWindow] {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .filter { !$0.isHidden }
  }

  private func showCurtain() {
    for window in targetWindows() {
      if let existing = window.viewWithTag(curtainTag) {
        existing.frame = window.bounds
        existing.isHidden = false
        window.bringSubviewToFront(existing)
        continue
      }
      let curtain = UIView(frame: window.bounds)
      curtain.tag = curtainTag
      curtain.backgroundColor = curtainColor
      curtain.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      curtain.isUserInteractionEnabled = true
      window.addSubview(curtain)
    }
  }

  private func removeCurtain() {
    for window in targetWindows() {
      window.viewWithTag(curtainTag)?.removeFromSuperview()
    }
  }
}
