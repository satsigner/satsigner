import { jest } from '@jest/globals'

const mockCompletion = jest.fn(async () => ({
  text: '{"tool":"refuse","args":{"reason":"mock"}}',
  timings: { predicted_per_second: 42 },
  tokens_evaluated: 16,
  tokens_predicted: 12
}))

const mockRelease = jest.fn(async () => undefined)
const mockClearCache = jest.fn(async () => undefined)
const mockBench = jest.fn(async () => ({
  modelDesc: 'mock',
  modelNParams: 0,
  modelSize: 0,
  ppAvg: 100,
  ppStd: 1,
  tgAvg: 40,
  tgStd: 1
}))

export const initLlama = jest.fn(async () => ({
  bench: mockBench,
  clearCache: mockClearCache,
  completion: mockCompletion,
  release: mockRelease
}))

export const releaseAllLlama = jest.fn(async () => undefined)
