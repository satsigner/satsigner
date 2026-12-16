package expo.modules.ssnfchce

import java.util.Arrays
import java.util.concurrent.atomic.AtomicReference

data class HceSessionState(
  val payload: ByteArray,
  val ndefFile: ByteArray?,
  val transferIdHash: Int
)

typealias HceEventListener = (Map<String, Any>) -> Unit

object SatsignerHceRepository {
  private val stateRef = AtomicReference<HceSessionState?>(null)
  private val listenerRef = AtomicReference<HceEventListener?>(null)

  fun setListener(listener: HceEventListener?) {
    listenerRef.set(listener)
  }

  fun start(payload: ByteArray, ndefMessage: ByteArray?, transferIdHash: Int) {
    val previous = stateRef.getAndSet(null)
    wipeState(previous)

    val ndefFile = ndefMessage?.let { ndef ->
      if (ndef.size > 32765) {
        null
      } else {
        ByteArray(ndef.size + 2).apply {
          this[0] = ((ndef.size shr 8) and 0xFF).toByte()
          this[1] = (ndef.size and 0xFF).toByte()
          System.arraycopy(ndef, 0, this, 2, ndef.size)
        }
      }
    }

    stateRef.set(
      HceSessionState(
        payload = payload.copyOf(),
        ndefFile = ndefFile,
        transferIdHash = transferIdHash
      )
    )
  }

  fun stop() {
    val previous = stateRef.getAndSet(null)
    wipeState(previous)
  }

  fun current(): HceSessionState? = stateRef.get()

  fun emit(event: Map<String, Any>) {
    listenerRef.get()?.invoke(event)
  }

  private fun wipeState(state: HceSessionState?) {
    if (state == null) {
      return
    }
    Arrays.fill(state.payload, 0.toByte())
    state.ndefFile?.let { Arrays.fill(it, 0.toByte()) }
  }
}
