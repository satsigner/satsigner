#!/usr/bin/env node
/**
 * Per-branch / per-PR app variant builder.
 *
 * Usage:
 *   pnpm variant                              current git branch -> unique id
 *   pnpm variant -- --suffix pr453            explicit suffix
 *   pnpm variant -- --plain                   no suffix (today's behavior)
 *   pnpm variant -- --release                 standalone release build
 *   pnpm variant -- --prod --suffix pr453     production variant + suffix
 *   pnpm variant -- --prebuild-only           stop after prebuild
 *   pnpm variant -- --apk --suffix pr453 --release   named APK in dist/apks
 *   pnpm variant -- --apk --abi x86_64        one CPU type (arm64-v8a or x86_64)
 *   pnpm variant -- --ios                     run on iOS instead of Android
 *   pnpm variant -- --device Pixel_9          passthrough flags to expo
 */

import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { applyKeyRotation } from '../../../tools/release/apk-signer.mjs'
import { signingEnv } from '../../../tools/release/keystore.mjs'
import { assertApkPermissions } from '../../../tools/release/permission-check.mjs'
import { EXPO_PRIVACY_ENV } from '../constants/expoEnv.cjs'
import {
  ANDROID_ABI_LABELS,
  APP_VARIANT_PRODUCTION,
  getVariantAppName,
  getVariantPackageId,
  sanitizePackageSegment
} from '../constants/variant.cjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const MOBILE_DIR = join(SCRIPT_DIR, '..')

function removeNativeDir(path: string) {
  if (!existsSync(path)) {
    return
  }

  try {
    rmSync(path, {
      force: true,
      maxRetries: 5,
      recursive: true,
      retryDelay: 100
    })
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : ''

    if (code !== 'ENOTEMPTY' && code !== 'EBUSY' && code !== 'EPERM') {
      throw error
    }

    if (process.platform === 'win32') {
      execFileSync('cmd', ['/c', 'rmdir', '/s', '/q', path])
    } else {
      execFileSync('rm', ['-rf', path])
    }
  }
}

type VariantArgs = {
  abi: string | undefined
  apk: boolean
  device: string[]
  ios: boolean
  plain: boolean
  prebuildOnly: boolean
  prod: boolean
  release: boolean
  suffix: string | undefined
}

function parseArgs(argv: string[]) {
  const args: VariantArgs = {
    abi: undefined,
    apk: false,
    device: [],
    ios: false,
    plain: false,
    prebuildOnly: false,
    prod: false,
    release: false,
    suffix: undefined
  }

  const remaining = [...argv]

  while (remaining.length > 0) {
    const arg = remaining.shift()

    if (!arg) {
      continue
    }

    switch (arg) {
      case '--abi': {
        const abi = remaining.shift()
        if (!abi || !ANDROID_ABI_LABELS.has(abi)) {
          console.error(`unsupported abi: ${abi ?? '(missing)'}`)
          process.exit(1)
        }
        args.abi = abi
        break
      }
      case '--apk':
        args.apk = true
        break
      case '--branch':
        break
      case '--ios':
        args.ios = true
        break
      case '--plain':
        args.plain = true
        break
      case '--prebuild-only':
        args.prebuildOnly = true
        break
      case '--prod':
        args.prod = true
        break
      case '--release':
        args.release = true
        break
      case '--suffix':
        args.suffix = remaining.shift()
        break
      default:
        args.device.push(arg)
    }
  }

  return args
}

function getGitBranch() {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd: MOBILE_DIR,
      encoding: 'utf8'
    }).trim()
  } catch {
    return ''
  }
}

function resolveSuffix(args: VariantArgs) {
  if (args.plain) {
    return { raw: '', source: 'plain' }
  }

  if (args.suffix !== undefined) {
    return { raw: args.suffix, source: 'flag' }
  }

  const branch = getGitBranch()
  return { raw: branch, source: `branch ${branch || '(unknown)'}` }
}

function run(
  command: string,
  commandArgs: string[],
  env: NodeJS.ProcessEnv,
  cwd = MOBILE_DIR
) {
  // Windows commands like npx and gradlew are .cmd/.bat scripts, which
  // spawnSync refuses to execute without a shell (Node >= 18.18), so route
  // them through cmd.
  const useCmdShell = process.platform === 'win32'
  const file = useCmdShell ? 'cmd' : command
  const args = useCmdShell ? ['/c', command, ...commandArgs] : commandArgs

  const result = spawnSync(file, args, {
    cwd,
    env,
    stdio: 'inherit'
  })

  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function androidSdkDir() {
  const fromEnv = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
  if (fromEnv && existsSync(fromEnv)) return fromEnv
  const macSdk = join(homedir(), 'Library', 'Android', 'sdk')
  if (existsSync(macSdk)) return macSdk
  return ''
}

function withAndroidSdk(androidDir: string, env: NodeJS.ProcessEnv) {
  const sdk = androidSdkDir()
  if (!sdk) return env
  writeFileSync(
    join(androidDir, 'local.properties'),
    `sdk.dir=${sdk.replaceAll('\\', '\\\\')}\n`
  )
  return { ...env, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk }
}

function buildApk({
  abi,
  buildType,
  env,
  packageId,
  segment,
  variant
}: {
  abi: string | undefined
  buildType: 'debug' | 'release'
  env: NodeJS.ProcessEnv
  packageId: string
  segment: string
  variant: string
}) {
  const androidDir = join(MOBILE_DIR, 'android')
  const gradleTask =
    buildType === 'release' ? 'assembleRelease' : 'assembleDebug'
  const gradleArgs = abi
    ? [gradleTask, `-PreactNativeArchitectures=${abi}`]
    : [gradleTask]

  const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew'
  const signedEnv = buildType === 'release' ? signingEnv(env) : env
  run(gradlew, gradleArgs, withAndroidSdk(androidDir, signedEnv), androidDir)

  const builtApk = join(
    androidDir,
    'app',
    'build',
    'outputs',
    'apk',
    buildType,
    `app-${buildType}.apk`
  )

  const outDir = join(MOBILE_DIR, 'dist', 'apks')
  mkdirSync(outDir, { recursive: true })

  const variantLabel = variant === APP_VARIANT_PRODUCTION ? 'prod' : 'dev'
  const suffixLabel = segment || 'plain'
  const abiLabel = abi ? `-${ANDROID_ABI_LABELS.get(abi) ?? abi}` : ''
  const outApk = join(
    outDir,
    `satsigner-${variantLabel}-${suffixLabel}-${buildType}${abiLabel}.apk`
  )

  if (buildType === 'release' && applyKeyRotation(builtApk)) {
    console.log('Signed with the rotated key and its lineage.')
  }
  if (buildType === 'release') {
    assertApkPermissions(builtApk)
  }
  copyFileSync(builtApk, outApk)

  console.log('')
  console.log(`APK:     ${outApk}`)
  console.log(`Package: ${packageId}`)
  console.log(`Install: adb install "${outApk}"`)
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const { raw, source } = resolveSuffix(args)
  const isDev = !args.prod
  const segment = sanitizePackageSegment(raw)
  const variant = args.prod ? APP_VARIANT_PRODUCTION : 'development'
  const buildType = args.release ? 'release' : 'debug'
  const packageId = getVariantPackageId(isDev, raw)
  const appName = getVariantAppName(isDev, raw)

  console.log('')
  console.log(`Variant: ${variant}`)
  console.log(`Suffix:  ${segment || '(none)'} (from ${source})`)
  console.log(`Package: ${packageId}`)
  console.log(`Name:    ${appName}`)
  console.log('')

  const env = {
    ...EXPO_PRIVACY_ENV,
    ...process.env,
    APP_VARIANT: variant,
    APP_VARIANT_SUFFIX: raw
  }

  const platform = args.ios ? 'ios' : 'android'

  removeNativeDir(join(MOBILE_DIR, platform))

  run('npx', ['expo', 'prebuild', '--clean', '--platform', platform], env)

  if (args.prebuildOnly) {
    console.log('\nPrebuild complete (--prebuild-only).')
    return
  }

  if (args.apk) {
    if (args.ios) {
      console.error('\n--apk is Android-only.')
      process.exit(1)
    }
    buildApk({ abi: args.abi, buildType, env, packageId, segment, variant })
    return
  }

  const runArgs = ['expo', `run:${platform}`]
  if (args.release) {
    runArgs.push('--variant', 'release')
  }
  runArgs.push(...args.device)

  const signAndroidRelease = args.release && !args.ios
  run('npx', runArgs, signAndroidRelease ? signingEnv(env) : env)
}

main()
