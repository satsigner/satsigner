# Development

## Requirements

- **Node.js:** `^22.23.4 || ^24.22.1 || >=26.12.1` (see root `package.json`)
- **pnpm:** `12.x` (`packageManager` in root `package.json`)
- **Android:** JDK 17 and Android Studio (or Android SDK command-line tools)
- **iOS:** Xcode and CocoaPods (macOS only)
- **Optional:** [just](https://github.com/casey/just#installation) for `just clean-workspace`

Set `ANDROID_HOME` and add the SDK binaries to `PATH` (typically `~/Library/Android/sdk` on macOS or `/opt/android-sdk` on Linux):

```bash
export ANDROID_HOME=~/Library/Android/sdk
export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator"
```

Follow Expo's [local environment setup](https://docs.expo.dev/get-started/set-up-your-environment/) for **Development builds** (without EAS). Do not start Metro with bare `npx expo start`; use the `pnpm` scripts below.

## Install

From the repository root:

```bash
pnpm install
```

## Run

From `apps/mobile`:

```bash
cd apps/mobile
pnpm android          # Android dev build
pnpm ios              # iOS dev build
pnpm start            # Metro bundler only
```

Build or run a per-branch/per-PR variant (unique package ID so builds can coexist on one device):

```bash
pnpm variant                          # current branch -> unique package ID
pnpm variant -- --suffix pr123        # explicit suffix
pnpm variant -- --apk --release       # release APK in apps/mobile/dist/apks
pnpm variant -- --ios                 # run on iOS
```

## Check

From the repository root:

```bash
pnpm run check        # oxlint + oxfmt via ultracite
pnpm run fix          # auto-fix lint and format issues
```

From `apps/mobile`:

```bash
pnpm typecheck        # TypeScript check (tsc --noEmit)
pnpm test:unit        # unit tests
pnpm test:int         # integration tests
pnpm test             # unit, integration, relay, and script tests
```

## Telemetry

Expo CLI sends no telemetry and makes no calls to `expo.dev` in this repo:

- A pnpm patch on `@expo/cli` enables `EXPO_NO_TELEMETRY` and `EXPO_OFFLINE` by default (covering `npx expo ...`).
- `apps/mobile` scripts run Expo through `scripts/expo.mjs`, which loads variables from `constants/expoEnv.cjs`. Override for a single command with `EXPO_OFFLINE=0 npx expo install <package>`. (`npx expo-doctor` still contacts `expo.dev`.)
- The `withoutGooglePlayServices` plugin strips Google Play services, ML Kit, and Firebase from Android builds. Because `expo-dev-client`'s QR scanner relies on ML Kit, tapping "scan QR" in the dev launcher crashes; connect to Metro via `adb reverse` or enter the URL manually. Release builds fail if any of these libraries sneak in.
- Outside the repo's control: do not sign into an Expo account in the dev launcher; pass `--offline` to Gradle after the first build; disable Android Studio data sharing in Settings; note that React Native DevTools runs in Chrome/Edge.

## Troubleshooting

- **`[CXX5304]` during Android build:** run `unset _JAVA_OPTIONS` before building.
- **Broken native dirs or stale dependencies:** run `just clean-workspace` from the repo root to wipe `node_modules`, `android/`, and `ios/`, reinstall, and prebuild cleanly.
