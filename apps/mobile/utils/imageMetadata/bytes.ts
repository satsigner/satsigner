type Block = { end: number; isLast: boolean }

function toView(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function toAscii(bytes: Uint8Array, start: number, length: number) {
  return String.fromCodePoint(...bytes.subarray(start, start + length))
}

/** Reads blocks one after the other. Null when they end before the last one. */
function readBlocks<T extends Block>(
  start: number,
  readBlock: (blockStart: number) => T | null
): T[] | null {
  const blocks: T[] = []
  while (!blocks.at(-1)?.isLast) {
    const block = readBlock(blocks.at(-1)?.end ?? start)
    if (!block) {
      return null
    }
    blocks.push(block)
  }
  return blocks
}

export { readBlocks, toAscii, toView }
