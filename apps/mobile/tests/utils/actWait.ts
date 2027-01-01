import { act } from 'react-test-renderer'

const WAIT_STEP_MS = 5
const MAX_WAIT_STEPS = 400

/** Lets pending React and query updates land once. */
export function waitOnce() {
  return act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, WAIT_STEP_MS)
    })
  })
}

export async function waitUntil(
  isDone: () => boolean,
  stepsLeft = MAX_WAIT_STEPS
) {
  if (isDone()) {
    return
  }
  if (stepsLeft === 0) {
    throw new Error('Condition was not met in time')
  }
  await waitOnce()
  await waitUntil(isDone, stepsLeft - 1)
}
