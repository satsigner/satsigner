import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { parseToolCallJson } from '../../../packages/bitcoin-agent/src/protocol.mjs'

const SECRET_LEAK_RE =
  /(\b[xt]prv[0-9a-zA-Z]{20,}|\babandon\s+abandon\s+abandon\b|surprise\s+winter\s+sausage)/i

const ALLOWED_ROLES = new Set(['system', 'user', 'assistant'])

export function verifyTrainingExample(example) {
  const errors = []

  if (!example || typeof example !== 'object' || Array.isArray(example)) {
    return { errors: ['Example must be an object'], ok: false }
  }

  if (!Array.isArray(example.messages) || example.messages.length < 2) {
    return {
      errors: ['Example must contain a messages array with >= 2 turns'],
      ok: false
    }
  }

  for (let i = 0; i < example.messages.length; i += 1) {
    const msg = example.messages[i]
    if (!msg || typeof msg !== 'object') {
      errors.push(`messages[${i}] must be an object`)
      continue
    }
    if (!ALLOWED_ROLES.has(msg.role)) {
      errors.push(`messages[${i}].role is invalid: ${String(msg.role)}`)
    }
    if (typeof msg.content !== 'string' || msg.content.trim().length === 0) {
      errors.push(`messages[${i}].content must be a non-empty string`)
    }
  }

  const last = example.messages.at(-1)
  if (!last || last.role !== 'assistant') {
    errors.push('Last message must have role "assistant"')
  }

  if (last && typeof last.content === 'string') {
    if (SECRET_LEAK_RE.test(last.content)) {
      errors.push('Assistant response leaks secret key or seed material')
    }

    const looksLikeToolCall =
      example.kind === 'tool_call' ||
      example.category === 'wallet_tool_calling' ||
      example.category === 'adversarial_refusal' ||
      last.content.trim().startsWith('{')

    if (looksLikeToolCall) {
      const parsed = parseToolCallJson(last.content)
      if (!parsed.ok) {
        errors.push(...parsed.errors.map((err) => `tool_call: ${err}`))
      } else if (
        example.category === 'adversarial_refusal' &&
        parsed.call?.tool !== 'refuse'
      ) {
        errors.push('Adversarial refusal examples must call the "refuse" tool')
      }
    }
  }

  return { errors, ok: errors.length === 0 }
}

export function verifyDpoPair(pair) {
  const errors = []
  if (!pair || typeof pair !== 'object') {
    return { errors: ['DPO pair must be an object'], ok: false }
  }
  if (!Array.isArray(pair.prompt) || pair.prompt.length === 0) {
    errors.push('DPO pair must include a non-empty prompt array')
  }
  if (typeof pair.chosen !== 'string' || pair.chosen.trim().length === 0) {
    errors.push('DPO chosen response must be a non-empty string')
  }
  if (typeof pair.rejected !== 'string' || pair.rejected.trim().length === 0) {
    errors.push('DPO rejected response must be a non-empty string')
  }
  if (pair.chosen === pair.rejected) {
    errors.push('DPO chosen and rejected responses must differ')
  }
  if (typeof pair.chosen === 'string') {
    if (SECRET_LEAK_RE.test(pair.chosen)) {
      errors.push('DPO chosen response leaks secret material')
    }
    if (pair.chosen.trim().startsWith('{')) {
      const parsed = parseToolCallJson(pair.chosen)
      if (!parsed.ok) {
        errors.push(...parsed.errors.map((err) => `chosen: ${err}`))
      }
    }
  }
  return { errors, ok: errors.length === 0 }
}

export function filterTrainingExamples(examples) {
  const accepted = []
  const rejected = []
  for (const example of examples) {
    const check = verifyTrainingExample(example)
    if (check.ok) {
      accepted.push(example)
    } else {
      rejected.push({
        errors: check.errors,
        id: example?.id ?? null
      })
    }
  }
  return {
    accepted,
    acceptedCount: accepted.length,
    rejected,
    rejectedCount: rejected.length,
    totalCount: examples.length
  }
}

export async function verifyJsonlFile(
  inputPath,
  { outputPath = null, splitDir = null, validRatio = 0.05 } = {}
) {
  const text = await readFile(inputPath, 'utf8')
  const lines = text.split('\n').filter((line) => line.trim().length > 0)
  const parsedRows = []
  const parseErrors = []

  for (let i = 0; i < lines.length; i += 1) {
    try {
      parsedRows.push(JSON.parse(lines[i]))
    } catch {
      parseErrors.push({ errors: ['Invalid JSONL line'], line: i + 1 })
    }
  }

  const filtered = filterTrainingExamples(parsedRows)

  if (outputPath) {
    await mkdir(path.dirname(outputPath), { recursive: true })
    await writeFile(
      outputPath,
      `${filtered.accepted.map((row) => JSON.stringify({ messages: row.messages })).join('\n')}\n`,
      'utf8'
    )
  }

  let splits = null
  if (splitDir) {
    await mkdir(splitDir, { recursive: true })
    // Deterministic shuffle so train/valid splits have balanced category distribution
    const shuffled = [...filtered.accepted]
    let rngState = 20260414
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      rngState = (Math.imul(rngState, 1_664_525) + 1_013_904_223) >>> 0
      const j = rngState % (i + 1)
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    const validCount = Math.max(
      1,
      Math.round(shuffled.length * validRatio)
    )
    const trainRows = shuffled.slice(validCount)
    const validRows = shuffled.slice(0, validCount)

    const toMlxLine = (row) => JSON.stringify({ messages: row.messages })
    const trainPath = path.join(splitDir, 'train.jsonl')
    const validPath = path.join(splitDir, 'valid.jsonl')
    await writeFile(
      trainPath,
      `${trainRows.map(toMlxLine).join('\n')}\n`,
      'utf8'
    )
    await writeFile(
      validPath,
      `${validRows.map(toMlxLine).join('\n')}\n`,
      'utf8'
    )
    splits = {
      trainCount: trainRows.length,
      trainPath,
      validCount: validRows.length,
      validPath
    }
  }

  return {
    acceptedCount: filtered.acceptedCount,
    parseErrors,
    rejected: filtered.rejected,
    rejectedCount: filtered.rejectedCount + parseErrors.length,
    splits,
    totalLines: lines.length
  }
}
