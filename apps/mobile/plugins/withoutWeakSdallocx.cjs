const fs = require('node:fs')
const path = require('node:path')

const { withAppBuildGradle } = require('expo/config-plugins')

// aws-lc (bundled in libpayjoin_ffi.so and libbdk_ffi.so via aws-lc-rs/rustls)
// declares `sdallocx` as a weak undefined function and calls it if non-NULL.
// React Native's libreactnative.so and libjsi.so export Folly's `sdallocx`
// function-pointer stub as a GLOBAL OBJECT in .bss. Android's linker64 binds
// the weak function reference to Folly's .bss data address, causing OPENSSL_free
// to branch into non-executable .bss memory (SIGSEGV / SEGV_ACCERR).
// Renaming the undefined weak symbol in .dynstr forces linker64 to resolve it
// to NULL so aws-lc takes its standard free() fallback.
const MARKER = '// satsigner: without weak sdallocx'

const TARGET_SYMBOL = 'sdallocx'
const REPLACEMENT_SYMBOL = '_no_sdal'

const ELF_MAGIC = Buffer.from([0x7f, 0x45, 0x4c, 0x46])
const ELFCLASS32 = 1
const ELFCLASS64 = 2
const ELFDATA2LSB = 1
const ELF32_HEADER_SIZE = 52
const ELF64_HEADER_SIZE = 64
const SHT_STRTAB = 3
const SHT_DYNSYM = 11
const SHN_UNDEF = 0
const STB_WEAK = 2

const GUARD_BLOCK = `${MARKER}
tasks.configureEach { task ->
  if (task.name ==~ /merge.*NativeLibs/) {
    task.doLast {
      def pluginScript = "\${projectRoot}/plugins/withoutWeakSdallocx.cjs"
      task.outputs.files.files.findAll { it.isDirectory() }.each { outDir ->
        def proc = ["node", pluginScript, outDir.absolutePath].execute()
        def stdout = new StringBuilder()
        def stderr = new StringBuilder()
        proc.waitForProcessOutput(stdout, stderr)
        if (proc.exitValue() != 0) {
          throw new GradleException("withoutWeakSdallocx failed for \${outDir}: \${stderr}")
        }
      }
    }
  }
}
`

function readSectionHeader(buffer, is64, offset) {
  if (is64) {
    return {
      entsize: Number(buffer.readBigUInt64LE(offset + 56)),
      link: buffer.readUInt32LE(offset + 40),
      offset: Number(buffer.readBigUInt64LE(offset + 24)),
      size: Number(buffer.readBigUInt64LE(offset + 32)),
      type: buffer.readUInt32LE(offset + 4)
    }
  }
  return {
    entsize: buffer.readUInt32LE(offset + 36),
    link: buffer.readUInt32LE(offset + 24),
    offset: buffer.readUInt32LE(offset + 16),
    size: buffer.readUInt32LE(offset + 20),
    type: buffer.readUInt32LE(offset + 4)
  }
}

function readSymbolEntry(buffer, is64, offset) {
  if (is64) {
    return {
      bind: buffer[offset + 4] >> 4,
      nameOffset: buffer.readUInt32LE(offset),
      shndx: buffer.readUInt16LE(offset + 6)
    }
  }
  return {
    bind: buffer[offset + 12] >> 4,
    nameOffset: buffer.readUInt32LE(offset),
    shndx: buffer.readUInt16LE(offset + 14)
  }
}

function readCString(buffer, start, end) {
  if (start < 0 || start >= end) {
    return ''
  }
  const nulIndex = buffer.indexOf(0, start)
  const stop = nulIndex === -1 || nulIndex > end ? end : nulIndex
  return buffer.toString('utf8', start, stop)
}

function patchWeakSdallocxInElfBuffer(buffer) {
  if (buffer.length < ELF32_HEADER_SIZE) {
    return { count: 0, patched: false }
  }
  if (!buffer.subarray(0, 4).equals(ELF_MAGIC)) {
    return { count: 0, patched: false }
  }

  const elfClass = buffer.readUInt8(4)
  const elfData = buffer.readUInt8(5)
  if (
    (elfClass !== ELFCLASS32 && elfClass !== ELFCLASS64) ||
    elfData !== ELFDATA2LSB
  ) {
    return { count: 0, patched: false }
  }

  const is64 = elfClass === ELFCLASS64
  if (is64 && buffer.length < ELF64_HEADER_SIZE) {
    return { count: 0, patched: false }
  }

  const shoff = is64
    ? Number(buffer.readBigUInt64LE(40))
    : buffer.readUInt32LE(32)
  const shentsize = is64 ? buffer.readUInt16LE(58) : buffer.readUInt16LE(46)
  const shnum = is64 ? buffer.readUInt16LE(60) : buffer.readUInt16LE(48)

  if (
    shoff === 0 ||
    shentsize === 0 ||
    shnum === 0 ||
    shoff + shentsize * shnum > buffer.length
  ) {
    return { count: 0, patched: false }
  }

  const sections = Array.from({ length: shnum }, (_, index) =>
    readSectionHeader(buffer, is64, shoff + index * shentsize)
  )

  const dynsym = sections.find((section) => section.type === SHT_DYNSYM)
  if (!dynsym || dynsym.entsize === 0 || dynsym.link >= sections.length) {
    return { count: 0, patched: false }
  }

  const dynstr = sections[dynsym.link]
  if (
    !dynstr ||
    dynstr.type !== SHT_STRTAB ||
    dynstr.offset + dynstr.size > buffer.length
  ) {
    return { count: 0, patched: false }
  }

  const symbolCount = Math.floor(dynsym.size / dynsym.entsize)
  const dynstrEnd = dynstr.offset + dynstr.size
  const weakUndefOffsets = new Set()
  const otherOffsets = new Set()

  for (const index of Array.from({ length: symbolCount }, (_, i) => i)) {
    const symOffset = dynsym.offset + index * dynsym.entsize
    if (symOffset + dynsym.entsize > buffer.length) {
      break
    }
    const sym = readSymbolEntry(buffer, is64, symOffset)
    const name = readCString(buffer, dynstr.offset + sym.nameOffset, dynstrEnd)
    if (
      name === TARGET_SYMBOL &&
      sym.shndx === SHN_UNDEF &&
      sym.bind === STB_WEAK
    ) {
      weakUndefOffsets.add(sym.nameOffset)
    } else {
      otherOffsets.add(sym.nameOffset)
    }
  }

  if (weakUndefOffsets.size === 0) {
    return { count: 0, patched: false }
  }

  const replacement = Buffer.from(REPLACEMENT_SYMBOL, 'ascii')
  for (const nameOffset of weakUndefOffsets) {
    const nameEnd = nameOffset + TARGET_SYMBOL.length
    if (
      [...otherOffsets].some(
        (offset) => offset >= nameOffset && offset < nameEnd
      )
    ) {
      throw new Error(
        `Refusing to patch shared .dynstr offset ${nameOffset} for ${TARGET_SYMBOL}`
      )
    }
    const absOffset = dynstr.offset + nameOffset
    if (nameOffset > 0 && buffer[absOffset - 1] !== 0) {
      throw new Error(
        `Refusing to patch tail-merged .dynstr entry at offset ${nameOffset} for ${TARGET_SYMBOL}`
      )
    }
    replacement.copy(buffer, absOffset)
  }

  return { count: weakUndefOffsets.size, patched: true }
}

function collectSharedObjects(dirPath) {
  const results = []
  const stack = [dirPath]

  while (stack.length > 0) {
    const current = stack.pop()
    const entries = fs.readdirSync(current, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(fullPath)
      } else if (entry.isFile() && entry.name.endsWith('.so')) {
        results.push(fullPath)
      }
    }
  }

  return results
}

function patchWeakSdallocxInDirectory(dirPath) {
  const patchedFiles = []
  for (const filePath of collectSharedObjects(dirPath)) {
    const buffer = fs.readFileSync(filePath)
    const { patched } = patchWeakSdallocxInElfBuffer(buffer)
    if (patched) {
      fs.writeFileSync(filePath, buffer)
      patchedFiles.push(filePath)
    }
  }
  return patchedFiles
}

function addWeakSdallocxPatch(buildGradle) {
  if (buildGradle.includes(MARKER)) {
    return buildGradle
  }
  return `${buildGradle}\n${GUARD_BLOCK}`
}

function withoutWeakSdallocx(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    gradleConfig.modResults.contents = addWeakSdallocxPatch(
      gradleConfig.modResults.contents
    )
    return gradleConfig
  })
}

if (require.main === module) {
  const targetDir = process.argv.at(2)
  if (!targetDir) {
    process.stderr.write(
      'Usage: node withoutWeakSdallocx.cjs <native-libs-dir>\n'
    )
    process.exit(1)
  }
  patchWeakSdallocxInDirectory(targetDir)
}

module.exports = withoutWeakSdallocx
module.exports.addWeakSdallocxPatch = addWeakSdallocxPatch
module.exports.patchWeakSdallocxInElfBuffer = patchWeakSdallocxInElfBuffer
module.exports.patchWeakSdallocxInDirectory = patchWeakSdallocxInDirectory
module.exports.TARGET_SYMBOL = TARGET_SYMBOL
module.exports.REPLACEMENT_SYMBOL = REPLACEMENT_SYMBOL
