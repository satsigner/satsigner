package expo.modules.ssnfchce

import android.nfc.cardemulation.HostApduService
import android.os.Bundle

class SatsignerHceService : HostApduService() {
  private enum class SelectedProtocol {
    NONE,
    SATSIGNER,
    NDEF_T4T
  }

  private enum class SelectedNdefFile {
    NONE,
    CC,
    NDEF
  }

  private var selectedProtocol = SelectedProtocol.NONE
  private var selectedNdefFile = SelectedNdefFile.NONE
  private var chunkCounter = 0

  override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
    if (commandApdu == null || commandApdu.size < 4) {
      return SW_WRONG_LENGTH
    }

    val cla = commandApdu[0].toInt() and 0xFF
    val ins = commandApdu[1].toInt() and 0xFF
    val p1 = commandApdu[2].toInt() and 0xFF
    val p2 = commandApdu[3].toInt() and 0xFF

    if (cla == 0x00 && ins == 0xA4 && p1 == 0x04 && p2 == 0x00) {
      return handleSelectAid(commandApdu)
    }

    return when (selectedProtocol) {
      SelectedProtocol.SATSIGNER -> handleSatsignerCommand(cla, ins, commandApdu)
      SelectedProtocol.NDEF_T4T -> handleNdefCommand(cla, ins, p1, p2, commandApdu)
      SelectedProtocol.NONE -> SW_FILE_NOT_FOUND
    }
  }

  override fun onDeactivated(reason: Int) {
    val reasonLabel = when (reason) {
      DEACTIVATION_LINK_LOSS -> "link_loss"
      DEACTIVATION_DESELECTED -> "deselected"
      else -> "unknown"
    }
    selectedProtocol = SelectedProtocol.NONE
    selectedNdefFile = SelectedNdefFile.NONE
    chunkCounter = 0
    SatsignerHceRepository.emit(
      mapOf(
        "type" to "deactivated",
        "reason" to reasonLabel
      )
    )
  }

  private fun handleSelectAid(apdu: ByteArray): ByteArray {
    if (apdu.size < 5) {
      return SW_WRONG_LENGTH
    }
    val lc = apdu[4].toInt() and 0xFF
    if (apdu.size < 5 + lc) {
      return SW_WRONG_LENGTH
    }
    val aid = apdu.copyOfRange(5, 5 + lc)
    val session = SatsignerHceRepository.current() ?: return SW_FILE_NOT_FOUND

    if (aid.contentEquals(SATSIGNER_AID)) {
      selectedProtocol = SelectedProtocol.SATSIGNER
      selectedNdefFile = SelectedNdefFile.NONE
      chunkCounter = 0

      val totalLen = session.payload.size
      val hash = session.transferIdHash
      val response = ByteArray(14)
      response[0] = PROTOCOL_VERSION
      response[1] = 0x00
      response[2] = ((totalLen ushr 24) and 0xFF).toByte()
      response[3] = ((totalLen ushr 16) and 0xFF).toByte()
      response[4] = ((totalLen ushr 8) and 0xFF).toByte()
      response[5] = (totalLen and 0xFF).toByte()
      response[6] = ((DEFAULT_CHUNK_HINT ushr 8) and 0xFF).toByte()
      response[7] = (DEFAULT_CHUNK_HINT and 0xFF).toByte()
      response[8] = ((hash ushr 24) and 0xFF).toByte()
      response[9] = ((hash ushr 16) and 0xFF).toByte()
      response[10] = ((hash ushr 8) and 0xFF).toByte()
      response[11] = (hash and 0xFF).toByte()
      response[12] = 0x90.toByte()
      response[13] = 0x00.toByte()

      SatsignerHceRepository.emit(
        mapOf(
          "type" to "reader_selected",
          "protocol" to "satsigner",
          "totalBytes" to totalLen
        )
      )
      return response
    }

    if (aid.contentEquals(NDEF_T4T_AID)) {
      val ndefFile = session.ndefFile ?: return SW_FILE_NOT_FOUND
      selectedProtocol = SelectedProtocol.NDEF_T4T
      selectedNdefFile = SelectedNdefFile.NONE
      chunkCounter = 0
      SatsignerHceRepository.emit(
        mapOf(
          "type" to "reader_selected",
          "protocol" to "ndef",
          "totalBytes" to (ndefFile.size - 2)
        )
      )
      return SW_OK
    }

    return SW_FILE_NOT_FOUND
  }

  private fun handleSatsignerCommand(cla: Int, ins: Int, apdu: ByteArray): ByteArray {
    val session = SatsignerHceRepository.current() ?: return SW_FILE_NOT_FOUND
    if (cla != CLA_PROPRIETARY) {
      return SW_CLA_NOT_SUPPORTED
    }

    return when (ins) {
      INS_READ_CHUNK -> handleReadChunk(session, apdu)
      INS_ACK_COMPLETE -> {
        SatsignerHceRepository.emit(
          mapOf(
            "type" to "transfer_complete",
            "protocol" to "satsigner",
            "bytesTransferred" to session.payload.size,
            "totalBytes" to session.payload.size
          )
        )
        SW_OK
      }
      else -> SW_INS_NOT_SUPPORTED
    }
  }

  private fun handleReadChunk(session: HceSessionState, apdu: ByteArray): ByteArray {
    if (apdu.size < 11) {
      return SW_WRONG_LENGTH
    }
    val lc = apdu[4].toInt() and 0xFF
    if (lc < 6 || apdu.size < 5 + lc) {
      return SW_WRONG_LENGTH
    }

    val offset = ((apdu[5].toInt() and 0xFF) shl 24) or
      ((apdu[6].toInt() and 0xFF) shl 16) or
      ((apdu[7].toInt() and 0xFF) shl 8) or
      (apdu[8].toInt() and 0xFF)
    val requestedLen = ((apdu[9].toInt() and 0xFF) shl 8) or
      (apdu[10].toInt() and 0xFF)

    val payload = session.payload
    if (offset < 0 || offset >= payload.size || requestedLen <= 0) {
      return SW_WRONG_P1_P2
    }

    val clampedLen = minOf(requestedLen, MAX_CHUNK_BYTES, payload.size - offset)
    val response = ByteArray(clampedLen + 2)
    System.arraycopy(payload, offset, response, 0, clampedLen)
    response[clampedLen] = 0x90.toByte()
    response[clampedLen + 1] = 0x00.toByte()

    chunkCounter += 1
    val endOffset = offset + clampedLen
    if (chunkCounter == 1 || chunkCounter % PROGRESS_EMIT_INTERVAL == 0 || endOffset >= payload.size) {
      SatsignerHceRepository.emit(
        mapOf(
          "type" to "chunk_sent",
          "protocol" to "satsigner",
          "bytesTransferred" to endOffset,
          "totalBytes" to payload.size,
          "chunkSize" to clampedLen,
          "chunkIndex" to chunkCounter
        )
      )
    }
    return response
  }

  private fun handleNdefCommand(
    cla: Int,
    ins: Int,
    p1: Int,
    p2: Int,
    apdu: ByteArray
  ): ByteArray {
    val session = SatsignerHceRepository.current() ?: return SW_FILE_NOT_FOUND
    val ndefFile = session.ndefFile ?: return SW_FILE_NOT_FOUND
    if (cla != 0x00) {
      return SW_CLA_NOT_SUPPORTED
    }

    if (ins == 0xA4 && p1 == 0x00 && (p2 == 0x0C || p2 == 0x00)) {
      if (apdu.size < 7) {
        return SW_WRONG_LENGTH
      }
      val fileId = ((apdu[5].toInt() and 0xFF) shl 8) or (apdu[6].toInt() and 0xFF)
      return when (fileId) {
        0xE103 -> {
          selectedNdefFile = SelectedNdefFile.CC
          SW_OK
        }
        0xE104 -> {
          selectedNdefFile = SelectedNdefFile.NDEF
          SW_OK
        }
        else -> SW_FILE_NOT_FOUND
      }
    }

    if (ins == 0xB0) {
      val file = when (selectedNdefFile) {
        SelectedNdefFile.CC -> CC_FILE
        SelectedNdefFile.NDEF -> ndefFile
        SelectedNdefFile.NONE -> return SW_FILE_NOT_FOUND
      }
      val offset = (p1 shl 8) or p2
      val le = parseReadBinaryLe(apdu)
      if (offset < 0 || offset >= file.size) {
        return SW_WRONG_P1_P2
      }
      val length = minOf(le, file.size - offset)
      val response = ByteArray(length + 2)
      System.arraycopy(file, offset, response, 0, length)
      response[length] = 0x90.toByte()
      response[length + 1] = 0x00.toByte()

      if (selectedNdefFile == SelectedNdefFile.NDEF && offset + length >= file.size && file.size > 2) {
        SatsignerHceRepository.emit(
          mapOf(
            "type" to "transfer_complete",
            "protocol" to "ndef",
            "bytesTransferred" to (file.size - 2),
            "totalBytes" to (file.size - 2)
          )
        )
      }
      return response
    }

    return SW_INS_NOT_SUPPORTED
  }

  private fun parseReadBinaryLe(apdu: ByteArray): Int {
    if (apdu.size == 5) {
      val shortLe = apdu[4].toInt() and 0xFF
      return if (shortLe == 0) 256 else shortLe
    }
    if (apdu.size >= 7 && apdu[4] == 0x00.toByte()) {
      val extLe = ((apdu[5].toInt() and 0xFF) shl 8) or (apdu[6].toInt() and 0xFF)
      return if (extLe == 0) 65536 else extLe
    }
    return 255
  }

  companion object {
    private const val PROTOCOL_VERSION: Byte = 0x01
    private const val CLA_PROPRIETARY = 0x80
    private const val INS_READ_CHUNK = 0xB1
    private const val INS_ACK_COMPLETE = 0xB2
    private const val DEFAULT_CHUNK_HINT = 240
    private const val MAX_CHUNK_BYTES = 4096
    private const val PROGRESS_EMIT_INTERVAL = 4

    // "F0" + ASCII("SATSIGN")
    private val SATSIGNER_AID = byteArrayOf(
      0xF0.toByte(), 0x53, 0x41, 0x54, 0x53, 0x49, 0x47, 0x4E
    )

    // NFC Forum Type 4 Tag v2.0 AID
    private val NDEF_T4T_AID = byteArrayOf(
      0xD2.toByte(), 0x76, 0x00, 0x00, 0x85.toByte(), 0x01, 0x01
    )

    // Capability Container (CC) for Type 4 Tag v2.0, read-only NDEF up to 32767 bytes
    private val CC_FILE = byteArrayOf(
      0x00, 0x0F,
      0x20,
      0x00, 0xFF.toByte(),
      0x00, 0xFF.toByte(),
      0x04, 0x06,
      0xE1.toByte(), 0x04,
      0x7F, 0xFF.toByte(),
      0x00,
      0xFF.toByte()
    )

    private val SW_OK = byteArrayOf(0x90.toByte(), 0x00)
    private val SW_WRONG_LENGTH = byteArrayOf(0x67, 0x00)
    private val SW_FILE_NOT_FOUND = byteArrayOf(0x6A, 0x82.toByte())
    private val SW_WRONG_P1_P2 = byteArrayOf(0x6B, 0x00)
    private val SW_INS_NOT_SUPPORTED = byteArrayOf(0x6D, 0x00)
    private val SW_CLA_NOT_SUPPORTED = byteArrayOf(0x6E, 0x00)
  }
}
