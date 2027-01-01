import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import plugin from './withoutWeakSdallocx.cjs'

const {
  addWeakSdallocxPatch,
  patchWeakSdallocxInDirectory,
  patchWeakSdallocxInElfBuffer,
  REPLACEMENT_SYMBOL,
  TARGET_SYMBOL
} = plugin

const BUILD_GRADLE = "apply plugin: 'com.android.application'\n"

const SHT_STRTAB = 3
const SHT_DYNSYM = 11
const STB_GLOBAL = 1
const STB_WEAK = 2
const STT_NOTYPE = 0
const STT_OBJECT = 1
const SHN_UNDEF = 0
const SHN_BSS = 25

function buildSyntheticElf({ is64, strtabBytes, symbols }) {
  const headerSize = is64 ? 64 : 52
  const shdrSize = is64 ? 64 : 40
  const symSize = is64 ? 24 : 16

  const dynstrOffset = headerSize
  const dynstrBuf = Buffer.from(strtabBytes)
  const dynsymOffset = dynstrOffset + dynstrBuf.length
  const dynsymSize = symbols.length * symSize
  const shoff = dynsymOffset + dynsymSize
  const shnum = 3 // null, .dynstr, .dynsym

  const buf = Buffer.alloc(shoff + shnum * shdrSize)

  // ELF header
  buf[0] = 0x7f
  buf[1] = 0x45
  buf[2] = 0x4c
  buf[3] = 0x46
  buf[4] = is64 ? 2 : 1
  buf[5] = 1 // little-endian
  buf[6] = 1 // EV_CURRENT

  if (is64) {
    buf.writeBigUInt64LE(BigInt(shoff), 40)
    buf.writeUInt16LE(shdrSize, 58)
    buf.writeUInt16LE(shnum, 60)
  } else {
    buf.writeUInt32LE(shoff, 32)
    buf.writeUInt16LE(shdrSize, 46)
    buf.writeUInt16LE(shnum, 48)
  }

  // .dynstr
  dynstrBuf.copy(buf, dynstrOffset)

  // .dynsym
  for (const [index, sym] of symbols.entries()) {
    const off = dynsymOffset + index * symSize
    const stInfo = (sym.bind << 4) | (sym.type & 0x0f)
    if (is64) {
      buf.writeUInt32LE(sym.nameOffset, off)
      buf[off + 4] = stInfo
      buf.writeUInt16LE(sym.shndx, off + 6)
    } else {
      buf.writeUInt32LE(sym.nameOffset, off)
      buf[off + 12] = stInfo
      buf.writeUInt16LE(sym.shndx, off + 14)
    }
  }

  // Section 1: .dynstr
  const sh1 = shoff + shdrSize
  buf.writeUInt32LE(SHT_STRTAB, sh1 + 4)
  if (is64) {
    buf.writeBigUInt64LE(BigInt(dynstrOffset), sh1 + 24)
    buf.writeBigUInt64LE(BigInt(dynstrBuf.length), sh1 + 32)
  } else {
    buf.writeUInt32LE(dynstrOffset, sh1 + 16)
    buf.writeUInt32LE(dynstrBuf.length, sh1 + 20)
  }

  // Section 2: .dynsym (sh_link = 1 -> .dynstr)
  const sh2 = shoff + 2 * shdrSize
  buf.writeUInt32LE(SHT_DYNSYM, sh2 + 4)
  if (is64) {
    buf.writeBigUInt64LE(BigInt(dynsymOffset), sh2 + 24)
    buf.writeBigUInt64LE(BigInt(dynsymSize), sh2 + 32)
    buf.writeUInt32LE(1, sh2 + 40)
    buf.writeBigUInt64LE(BigInt(symSize), sh2 + 56)
  } else {
    buf.writeUInt32LE(dynsymOffset, sh2 + 16)
    buf.writeUInt32LE(dynsymSize, sh2 + 20)
    buf.writeUInt32LE(1, sh2 + 24)
    buf.writeUInt32LE(symSize, sh2 + 36)
  }

  return buf
}

test('appends Gradle hook after existing build script and is idempotent', () => {
  const once = addWeakSdallocxPatch(BUILD_GRADLE)
  assert.ok(once.startsWith(BUILD_GRADLE))
  assert.match(once, /satsigner: without weak sdallocx/)
  assert.match(once, /merge\.\*NativeLibs/)
  assert.equal(addWeakSdallocxPatch(once), once)
})

test('patches weak undefined sdallocx in ELF64 and leaves other symbols intact', () => {
  const strtab = `\0free\0${TARGET_SYMBOL}\0malloc\0`
  const sdallocxOffset = strtab.indexOf(TARGET_SYMBOL)
  const elf = buildSyntheticElf({
    is64: true,
    strtabBytes: strtab,
    symbols: [
      { bind: STB_GLOBAL, nameOffset: 1, shndx: SHN_UNDEF, type: STT_NOTYPE },
      {
        bind: STB_WEAK,
        nameOffset: sdallocxOffset,
        shndx: SHN_UNDEF,
        type: STT_NOTYPE
      }
    ]
  })
  const originalLength = elf.length

  const first = patchWeakSdallocxInElfBuffer(elf)
  assert.deepEqual(first, { count: 1, patched: true })
  assert.equal(elf.length, originalLength)
  assert.ok(elf.includes(Buffer.from(`\0${REPLACEMENT_SYMBOL}\0`)))
  assert.ok(elf.includes(Buffer.from('\0free\0')))
  assert.ok(elf.includes(Buffer.from('\0malloc\0')))
  assert.ok(!elf.includes(Buffer.from(`\0${TARGET_SYMBOL}\0`)))

  const second = patchWeakSdallocxInElfBuffer(elf)
  assert.deepEqual(second, { count: 0, patched: false })
})

test('patches weak undefined sdallocx in ELF32', () => {
  const strtab = `\0${TARGET_SYMBOL}\0`
  const elf = buildSyntheticElf({
    is64: false,
    strtabBytes: strtab,
    symbols: [
      { bind: STB_WEAK, nameOffset: 1, shndx: SHN_UNDEF, type: STT_NOTYPE }
    ]
  })

  const result = patchWeakSdallocxInElfBuffer(elf)
  assert.deepEqual(result, { count: 1, patched: true })
  assert.ok(elf.includes(Buffer.from(`\0${REPLACEMENT_SYMBOL}\0`)))
})

test('does not patch defined GLOBAL OBJECT sdallocx (libreactnative.so / libjsi.so)', () => {
  const strtab = `\0${TARGET_SYMBOL}\0`
  const elf = buildSyntheticElf({
    is64: true,
    strtabBytes: strtab,
    symbols: [
      { bind: STB_GLOBAL, nameOffset: 1, shndx: SHN_BSS, type: STT_OBJECT }
    ]
  })
  const snapshot = Buffer.from(elf)

  const result = patchWeakSdallocxInElfBuffer(elf)
  assert.deepEqual(result, { count: 0, patched: false })
  assert.ok(elf.equals(snapshot))
})

test('refuses to patch tail-merged .dynstr entries', () => {
  const strtab = `\0custom_${TARGET_SYMBOL}\0`
  const tailOffset = strtab.indexOf(TARGET_SYMBOL)
  const elf = buildSyntheticElf({
    is64: true,
    strtabBytes: strtab,
    symbols: [
      {
        bind: STB_WEAK,
        nameOffset: tailOffset,
        shndx: SHN_UNDEF,
        type: STT_NOTYPE
      }
    ]
  })

  assert.throws(
    () => patchWeakSdallocxInElfBuffer(elf),
    /tail-merged \.dynstr entry/
  )
})

test('refuses to patch when a shorter name shares the end of the string', () => {
  const sdallocxOffset = 1
  const elf = buildSyntheticElf({
    is64: true,
    strtabBytes: `\0${TARGET_SYMBOL}\0`,
    symbols: [
      {
        bind: STB_WEAK,
        nameOffset: sdallocxOffset,
        shndx: SHN_UNDEF,
        type: STT_NOTYPE
      },
      {
        bind: STB_GLOBAL,
        nameOffset: sdallocxOffset + TARGET_SYMBOL.indexOf('dallocx'),
        shndx: SHN_BSS,
        type: STT_OBJECT
      }
    ]
  })
  const snapshot = Buffer.from(elf)

  assert.throws(() => patchWeakSdallocxInElfBuffer(elf), /shared \.dynstr/)
  assert.ok(elf.equals(snapshot))
})

test('ignores non-ELF buffers cleanly', () => {
  const result = patchWeakSdallocxInElfBuffer(Buffer.from('not an elf file'))
  assert.deepEqual(result, { count: 0, patched: false })
})

test('patches only matching .so files recursively in a directory', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdallocx-test-'))
  try {
    const abiDir = path.join(tmpDir, 'lib', 'arm64-v8a')
    fs.mkdirSync(abiDir, { recursive: true })

    const payjoinPath = path.join(abiDir, 'libpayjoin_ffi.so')
    const rnPath = path.join(abiDir, 'libreactnative.so')
    const notePath = path.join(abiDir, 'readme.txt')

    fs.writeFileSync(
      payjoinPath,
      buildSyntheticElf({
        is64: true,
        strtabBytes: `\0${TARGET_SYMBOL}\0`,
        symbols: [
          { bind: STB_WEAK, nameOffset: 1, shndx: SHN_UNDEF, type: STT_NOTYPE }
        ]
      })
    )
    fs.writeFileSync(
      rnPath,
      buildSyntheticElf({
        is64: true,
        strtabBytes: `\0${TARGET_SYMBOL}\0`,
        symbols: [
          { bind: STB_GLOBAL, nameOffset: 1, shndx: SHN_BSS, type: STT_OBJECT }
        ]
      })
    )
    fs.writeFileSync(notePath, 'hello')

    const patched = patchWeakSdallocxInDirectory(tmpDir)
    assert.deepEqual(patched, [payjoinPath])
    assert.ok(
      fs.readFileSync(payjoinPath).includes(Buffer.from(REPLACEMENT_SYMBOL))
    )
    assert.ok(fs.readFileSync(rnPath).includes(Buffer.from(TARGET_SYMBOL)))
  } finally {
    fs.rmSync(tmpDir, { force: true, recursive: true })
  }
})
