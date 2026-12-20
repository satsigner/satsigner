import { open } from 'node:fs/promises'

const GGUF_MAGIC = 'GGUF'
const MAX_ARRAY_KEEP = 64
const DEFAULT_CHUNK_BYTES = 1024 * 1024 // 1 MB

// GGUF metadata value types (from ggml/gguf spec)
const GGUF_TYPE = {
  UINT8: 0,
  INT8: 1,
  UINT16: 2,
  INT16: 3,
  UINT32: 4,
  INT32: 5,
  FLOAT32: 6,
  BOOL: 7,
  STRING: 8,
  ARRAY: 9,
  UINT64: 10,
  INT64: 11,
  FLOAT64: 12
}

// ggml_type -> { name, blockSize, typeSizeBytes }
const GGML_TYPES = {
  0: { blockSize: 1, name: 'F32', typeSize: 4 },
  1: { blockSize: 1, name: 'F16', typeSize: 2 },
  2: { blockSize: 32, name: 'Q4_0', typeSize: 18 },
  3: { blockSize: 32, name: 'Q4_1', typeSize: 20 },
  6: { blockSize: 32, name: 'Q5_0', typeSize: 22 },
  7: { blockSize: 32, name: 'Q5_1', typeSize: 24 },
  8: { blockSize: 32, name: 'Q8_0', typeSize: 34 },
  9: { blockSize: 32, name: 'Q8_1', typeSize: 36 },
  10: { blockSize: 256, name: 'Q2_K', typeSize: 84 },
  11: { blockSize: 256, name: 'Q3_K', typeSize: 110 },
  12: { blockSize: 256, name: 'Q4_K', typeSize: 144 },
  13: { blockSize: 256, name: 'Q5_K', typeSize: 176 },
  14: { blockSize: 256, name: 'Q6_K', typeSize: 210 },
  15: { blockSize: 256, name: 'Q8_K', typeSize: 292 },
  16: { blockSize: 256, name: 'IQ2_XXS', typeSize: 66 },
  17: { blockSize: 256, name: 'IQ2_XS', typeSize: 74 },
  18: { blockSize: 256, name: 'IQ3_XXS', typeSize: 98 },
  19: { blockSize: 256, name: 'IQ1_S', typeSize: 50 },
  20: { blockSize: 32, name: 'IQ4_NL', typeSize: 18 },
  21: { blockSize: 256, name: 'IQ3_S', typeSize: 110 },
  22: { blockSize: 256, name: 'IQ2_S', typeSize: 82 },
  23: { blockSize: 256, name: 'IQ4_XS', typeSize: 136 },
  24: { blockSize: 1, name: 'I8', typeSize: 1 },
  25: { blockSize: 1, name: 'I16', typeSize: 2 },
  26: { blockSize: 1, name: 'I32', typeSize: 4 },
  27: { blockSize: 1, name: 'I64', typeSize: 8 },
  28: { blockSize: 1, name: 'F64', typeSize: 8 },
  29: { blockSize: 256, name: 'IQ1_M', typeSize: 56 },
  30: { blockSize: 1, name: 'BF16', typeSize: 2 }
}

const SCALAR_SIZES = {
  [GGUF_TYPE.UINT8]: 1,
  [GGUF_TYPE.INT8]: 1,
  [GGUF_TYPE.UINT16]: 2,
  [GGUF_TYPE.INT16]: 2,
  [GGUF_TYPE.UINT32]: 4,
  [GGUF_TYPE.INT32]: 4,
  [GGUF_TYPE.FLOAT32]: 4,
  [GGUF_TYPE.BOOL]: 1,
  [GGUF_TYPE.UINT64]: 8,
  [GGUF_TYPE.INT64]: 8,
  [GGUF_TYPE.FLOAT64]: 8
}

// GGUF general.file_type enum (llama.cpp llama_ftype)
const GGUF_FILE_TYPES = {
  0: 'ALL_F32',
  1: 'MOSTLY_F16',
  2: 'MOSTLY_Q4_0',
  3: 'MOSTLY_Q4_1',
  7: 'MOSTLY_Q8_0',
  8: 'MOSTLY_Q5_0',
  9: 'MOSTLY_Q5_1',
  10: 'MOSTLY_Q2_K',
  11: 'MOSTLY_Q3_K_S',
  12: 'MOSTLY_Q3_K_M',
  13: 'MOSTLY_Q3_K_L',
  14: 'MOSTLY_Q4_K_S',
  15: 'MOSTLY_Q4_K_M',
  16: 'MOSTLY_Q5_K_S',
  17: 'MOSTLY_Q5_K_M',
  18: 'MOSTLY_Q6_K',
  19: 'MOSTLY_IQ2_XXS',
  20: 'MOSTLY_IQ2_XS',
  21: 'MOSTLY_Q2_K_S',
  22: 'MOSTLY_IQ3_XS',
  23: 'MOSTLY_IQ3_XXS',
  24: 'MOSTLY_IQ1_S',
  25: 'MOSTLY_IQ4_NL',
  26: 'MOSTLY_IQ3_S',
  27: 'MOSTLY_IQ3_M',
  28: 'MOSTLY_IQ2_S',
  29: 'MOSTLY_IQ2_M',
  30: 'MOSTLY_IQ4_XS',
  31: 'MOSTLY_IQ1_M',
  32: 'MOSTLY_BF16'
}

class FileCursor {
  constructor(fh, fileSize, chunkBytes = DEFAULT_CHUNK_BYTES) {
    this.fh = fh
    this.fileSize = fileSize
    this.chunkBytes = chunkBytes
    this.buf = Buffer.allocUnsafe(0)
    this.bufFileOffset = 0
    this.pos = 0
  }

  async ensure(n) {
    if (this.pos + n > this.fileSize) {
      throw new Error('unexpected EOF while reading GGUF header')
    }
    const localStart = this.pos - this.bufFileOffset
    if (localStart >= 0 && localStart + n <= this.buf.length) {
      return localStart
    }
    const readLen = Math.min(
      Math.max(this.chunkBytes, n),
      this.fileSize - this.pos
    )
    const nextBuf = Buffer.allocUnsafe(readLen)
    let filled = 0
    while (filled < readLen) {
      const { bytesRead } = await this.fh.read(
        nextBuf,
        filled,
        readLen - filled,
        this.pos + filled
      )
      if (bytesRead === 0) {
        throw new Error('unexpected EOF while reading GGUF header')
      }
      filled += bytesRead
    }
    this.buf = nextBuf
    this.bufFileOffset = this.pos
    return 0
  }

  skip(n) {
    if (this.pos + n > this.fileSize) {
      throw new Error('unexpected EOF while skipping GGUF bytes')
    }
    this.pos += n
  }

  async readU8() {
    const off = await this.ensure(1)
    const v = this.buf.readUInt8(off)
    this.pos += 1
    return v
  }

  async readI8() {
    const off = await this.ensure(1)
    const v = this.buf.readInt8(off)
    this.pos += 1
    return v
  }

  async readU16() {
    const off = await this.ensure(2)
    const v = this.buf.readUInt16LE(off)
    this.pos += 2
    return v
  }

  async readI16() {
    const off = await this.ensure(2)
    const v = this.buf.readInt16LE(off)
    this.pos += 2
    return v
  }

  async readU32() {
    const off = await this.ensure(4)
    const v = this.buf.readUInt32LE(off)
    this.pos += 4
    return v
  }

  async readI32() {
    const off = await this.ensure(4)
    const v = this.buf.readInt32LE(off)
    this.pos += 4
    return v
  }

  async readF32() {
    const off = await this.ensure(4)
    const v = this.buf.readFloatLE(off)
    this.pos += 4
    return v
  }

  async readU64() {
    const off = await this.ensure(8)
    const v = Number(this.buf.readBigUInt64LE(off))
    this.pos += 8
    return v
  }

  async readI64() {
    const off = await this.ensure(8)
    const v = Number(this.buf.readBigInt64LE(off))
    this.pos += 8
    return v
  }

  async readF64() {
    const off = await this.ensure(8)
    const v = this.buf.readDoubleLE(off)
    this.pos += 8
    return v
  }

  async readString(keep = true) {
    const len = await this.readU64()
    if (!keep || len > 16384) {
      this.skip(len)
      return keep ? `<string ${len} bytes>` : null
    }
    const off = await this.ensure(len)
    const str = this.buf.subarray(off, off + len).toString('utf8')
    this.pos += len
    return str
  }

  async readScalar(type) {
    switch (type) {
      case GGUF_TYPE.UINT8:
        return this.readU8()
      case GGUF_TYPE.INT8:
        return this.readI8()
      case GGUF_TYPE.UINT16:
        return this.readU16()
      case GGUF_TYPE.INT16:
        return this.readI16()
      case GGUF_TYPE.UINT32:
        return this.readU32()
      case GGUF_TYPE.INT32:
        return this.readI32()
      case GGUF_TYPE.FLOAT32:
        return this.readF32()
      case GGUF_TYPE.BOOL:
        return (await this.readU8()) !== 0
      case GGUF_TYPE.STRING:
        return this.readString(true)
      case GGUF_TYPE.UINT64:
        return this.readU64()
      case GGUF_TYPE.INT64:
        return this.readI64()
      case GGUF_TYPE.FLOAT64:
        return this.readF64()
      default:
        throw new Error(`unsupported GGUF value type: ${type}`)
    }
  }

  async readValue(type) {
    if (type !== GGUF_TYPE.ARRAY) {
      return this.readScalar(type)
    }
    const elemType = await this.readU32()
    const count = await this.readU64()

    // Large arrays (e.g. 151k tokenizer.ggml.tokens) are skipped in O(1) for scalars
    // or streamed past without retaining them in memory.
    if (count > MAX_ARRAY_KEEP) {
      const scalarSize = SCALAR_SIZES[elemType]
      if (scalarSize) {
        this.skip(count * scalarSize)
      } else if (elemType === GGUF_TYPE.STRING) {
        for (let i = 0; i < count; i += 1) {
          await this.readString(false)
        }
      } else {
        for (let i = 0; i < count; i += 1) {
          await this.readValue(elemType)
        }
      }
      return { count, elemType, skipped: true }
    }

    const items = []
    for (let i = 0; i < count; i += 1) {
      items.push(await this.readValue(elemType))
    }
    return items
  }
}

export function classifyTensorRole(name) {
  const lower = String(name || '').toLowerCase()
  if (lower.includes('norm')) {
    return 'norm'
  }
  if (lower.includes('token_embd') || lower.includes('embd')) {
    return 'embedding'
  }
  if (lower === 'output.weight' || lower === 'output.bias') {
    return 'lm_head'
  }
  if (lower.includes('attn_')) {
    return 'attention'
  }
  if (lower.includes('ffn_')) {
    return 'ffn'
  }
  return 'other'
}

function estimateTensorBytes(elemCount, ggmlTypeId) {
  const info = GGML_TYPES[ggmlTypeId]
  if (!info || elemCount <= 0) {
    return 0
  }
  return Math.ceil(elemCount / info.blockSize) * info.typeSize
}

export function formatParamCount(params) {
  if (!Number.isFinite(params) || params <= 0) {
    return '—'
  }
  if (params >= 1e9) {
    return `${(params / 1e9).toFixed(2)}B`
  }
  if (params >= 1e6) {
    return `${(params / 1e6).toFixed(1)}M`
  }
  if (params >= 1e3) {
    return `${(params / 1e3).toFixed(1)}K`
  }
  return String(params)
}

export function estimateKvCacheBytes({
  contextLength,
  headDim,
  kvHeads,
  layers,
  bytesPerElem = 2 // FP16 KV cache default in llama.cpp
}) {
  if (!contextLength || !headDim || !kvHeads || !layers) {
    return 0
  }
  // 2 for K and V
  return 2 * layers * kvHeads * headDim * contextLength * bytesPerElem
}

export async function inspectGgufHeader(filePath) {
  const fh = await open(filePath, 'r')
  try {
    const info = await fh.stat()
    const cursor = new FileCursor(fh, info.size)

    const magicOff = await cursor.ensure(4)
    const magic = cursor.buf.subarray(magicOff, magicOff + 4).toString('ascii')
    cursor.pos += 4
    if (magic !== GGUF_MAGIC) {
      throw new Error(`not a GGUF file (magic: ${magic})`)
    }

    const version = await cursor.readU32()
    if (version < 2 || version > 3) {
      throw new Error(`unsupported GGUF version: ${version}`)
    }

    const tensorCount = await cursor.readU64()
    const kvCount = await cursor.readU64()

    const kv = {}
    for (let i = 0; i < kvCount; i += 1) {
      const key = await cursor.readString(true)
      const valType = await cursor.readU32()
      const value = await cursor.readValue(valType)
      kv[key] = value
    }

    let totalParams = 0
    let totalTensorBytes = 0
    let hasOutputWeight = false
    const byQuant = new Map()
    const byRole = new Map()
    const layerIndices = new Set()

    for (let i = 0; i < tensorCount; i += 1) {
      const name = await cursor.readString(true)
      const nDims = await cursor.readU32()
      let elems = 1
      for (let d = 0; d < nDims; d += 1) {
        elems *= await cursor.readU64()
      }
      const typeId = await cursor.readU32()
      await cursor.readU64() // tensor data offset

      const typeInfo = GGML_TYPES[typeId] || {
        blockSize: 1,
        name: `TYPE_${typeId}`,
        typeSize: 2
      }
      const bytes = estimateTensorBytes(elems, typeId)
      const role = classifyTensorRole(name)

      if (name === 'output.weight') {
        hasOutputWeight = true
      }
      const blkMatch = /^blk\.(\d+)\./.exec(name)
      if (blkMatch) {
        layerIndices.add(Number(blkMatch[1]))
      }

      totalParams += elems
      totalTensorBytes += bytes

      const qEntry = byQuant.get(typeInfo.name) || {
        bytes: 0,
        params: 0,
        tensors: 0,
        type: typeInfo.name
      }
      qEntry.bytes += bytes
      qEntry.params += elems
      qEntry.tensors += 1
      byQuant.set(typeInfo.name, qEntry)

      const rEntry = byRole.get(role) || {
        bytes: 0,
        params: 0,
        role,
        tensors: 0
      }
      rEntry.bytes += bytes
      rEntry.params += elems
      rEntry.tensors += 1
      byRole.set(role, rEntry)
    }

    const arch = String(kv['general.architecture'] || 'unknown')
    const layers =
      Number(kv[`${arch}.block_count`]) || layerIndices.size || null
    const hiddenSize = Number(kv[`${arch}.embedding_length`]) || null
    const ffnSize = Number(kv[`${arch}.feed_forward_length`]) || null
    const attentionHeads = Number(kv[`${arch}.attention.head_count`]) || null
    const kvHeads =
      Number(kv[`${arch}.attention.head_count_kv`]) || attentionHeads || null
    const headDim =
      hiddenSize && attentionHeads
        ? Math.round(hiddenSize / attentionHeads)
        : null
    const contextLength = Number(kv[`${arch}.context_length`]) || null
    const ropeTheta = Number(kv[`${arch}.rope.freq_base`]) || null
    const rmsNormEps =
      Number(kv[`${arch}.attention.layer_norm_rms_epsilon`]) || null

    const tokensMeta = kv['tokenizer.ggml.tokens']
    const vocabSize =
      Number(kv[`${arch}.vocab_size`]) ||
      (tokensMeta && typeof tokensMeta === 'object' && tokensMeta.count) ||
      (Array.isArray(tokensMeta) ? tokensMeta.length : null)

    const fileTypeId = kv['general.file_type']
    const fileType =
      typeof fileTypeId === 'number'
        ? GGUF_FILE_TYPES[fileTypeId] || `FTYPE_${fileTypeId}`
        : null

    const quantBreakdown = [...byQuant.values()]
      .map((item) => ({
        ...item,
        pctBytes:
          totalTensorBytes > 0
            ? Number(((item.bytes / totalTensorBytes) * 100).toFixed(1))
            : 0,
        pctParams:
          totalParams > 0
            ? Number(((item.params / totalParams) * 100).toFixed(1))
            : 0
      }))
      .toSorted((a, b) => b.bytes - a.bytes)

    const roleBreakdown = [...byRole.values()]
      .map((item) => ({
        ...item,
        pctBytes:
          totalTensorBytes > 0
            ? Number(((item.bytes / totalTensorBytes) * 100).toFixed(1))
            : 0
      }))
      .toSorted((a, b) => b.bytes - a.bytes)

    const bitsPerWeight =
      totalParams > 0
        ? Number(((totalTensorBytes * 8) / totalParams).toFixed(2))
        : null

    const kvCacheAt4kBytes = estimateKvCacheBytes({
      contextLength: 4096,
      headDim,
      kvHeads,
      layers
    })
    const kvCacheAt8kBytes = estimateKvCacheBytes({
      contextLength: 8192,
      headDim,
      kvHeads,
      layers
    })

    // Compact printable KV subset (exclude giant skipped arrays & raw jinja templates)
    const metadata = {}
    for (const [key, value] of Object.entries(kv)) {
      if (value && typeof value === 'object' && value.skipped) {
        metadata[key] = `[array × ${value.count}]`
      } else if (key === 'tokenizer.chat_template') {
        metadata[key] =
          typeof value === 'string'
            ? `<chat_template ${value.length} chars>`
            : String(value)
      } else {
        metadata[key] = value
      }
    }

    return {
      architecture: {
        attentionHeads,
        contextLength,
        ffnSize,
        gqaRatio:
          attentionHeads && kvHeads
            ? Number((attentionHeads / kvHeads).toFixed(1))
            : null,
        headDim,
        hiddenSize,
        kvHeads,
        layers,
        name: arch,
        rmsNormEps,
        ropeTheta,
        tiedEmbeddings: !hasOutputWeight,
        vocabSize
      },
      bitsPerWeight,
      fileType,
      general: {
        basename: kv['general.basename'] || null,
        finetune: kv['general.finetune'] || null,
        name: kv['general.name'] || null,
        quantizationVersion: kv['general.quantization_version'] || null,
        sizeLabel: kv['general.size_label'] || null
      },
      ggufVersion: version,
      kvCacheAt4kBytes,
      kvCacheAt8kBytes,
      kvCount,
      metadata,
      paramsHuman: formatParamCount(totalParams),
      quantBreakdown,
      roleBreakdown,
      tensorCount,
      totalParams,
      totalTensorBytes
    }
  } finally {
    await fh.close()
  }
}
