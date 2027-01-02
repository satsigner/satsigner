// Spawned commands run as their own process group (detached: true) so Cancel
// stops the whole pipeline tree — python, mlx, llama-cli, huggingface-cli —
// rather than leaving orphan workers behind.

const KILL_AFTER_MS = 5000

export function signalProcessGroup(pid, signal, kill = process.kill) {
  try {
    kill(-pid, signal)
    return true
  } catch (error) {
    if (error?.code === 'ESRCH') {
      return false
    }
    throw error
  }
}

export function stopProcessGroup(proc, options = {}) {
  const {
    clearTimer = clearTimeout,
    kill = process.kill,
    killAfterMs = KILL_AFTER_MS,
    setTimer = setTimeout
  } = options

  if (!proc?.pid) {
    return null
  }

  signalProcessGroup(proc.pid, 'SIGTERM', kill)

  const timer = setTimer(() => {
    signalProcessGroup(proc.pid, 'SIGKILL', kill)
  }, killAfterMs)
  timer?.unref?.()

  const disarm = () => clearTimer(timer)
  proc.once?.('close', disarm)
  return disarm
}
