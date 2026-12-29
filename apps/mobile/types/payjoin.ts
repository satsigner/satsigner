import type {
  ArkBoardFunding,
  ArkBoardFundingInfo,
  ArkBoardFundingKey,
  ArkServerId
} from '@/types/models/Ark'

type PayjoinProtocolVersion = 'v1' | 'v2'

type PayjoinEndpointKind = 'bip78' | 'bip77'

/**
 * How Payjoin coordination happens.
 * - `directory`: BIP77/BIP78 over a Payjoin directory + OHTTP relays (interop default).
 * - `manual`: fully offline out-of-band PSBT handoff; never touches the network.
 */
type PayjoinCoordinationMode = 'directory' | 'manual'

type PayjoinUriParams = {
  address: string
  amountBtc?: number
  label?: string
  message?: string
  /** Raw pj endpoint URL (not percent-encoded). */
  pj: string
  /** Output substitution allowed: 1 = yes, 0 = no. Default per BIP78 is allowed. */
  pjos?: 0 | 1
}

/** A payjoin invoice parsed from the BIP21 URI the user is paying. */
type PayjoinInvoice = {
  address: string
  amountSats?: number
  endpointKind?: PayjoinEndpointKind
  expiresAt?: number
  label?: string
  pj: string
  pjos?: 0 | 1
  uri: string
}

type PayjoinSessionRole = 'sender' | 'receiver'

/**
 * Marks a receiver session that boards the payment into Ark. The session
 * address belongs to the ark account's boarding wallet; the payjoin proposal
 * moves the payment to the `funding` address instead. `funding` is set once the
 * ark server cosigned, so repeating a failed directory post derives the same
 * proposal.
 */
type PayjoinBoardDestination =
  | { serverId: ArkServerId; funding?: ArkBoardFunding }
  | LegacyPayjoinBoardDestination

/** Saved by 0.3.x, whose session address is the board funding address itself. */
type LegacyPayjoinBoardDestination = { serverId: ArkServerId } & Pick<
  ArkBoardFundingInfo,
  'expiryHeight' | 'session'
> &
  ArkBoardFundingKey

type PayjoinSessionStatus =
  | 'idle'
  | 'initializing'
  | 'ready'
  | 'waiting'
  | 'negotiating'
  | 'proposal_received'
  | 'finalizing'
  | 'completed'
  | 'fallback'
  | 'expired'
  | 'cancelled'
  | 'error'

type PayjoinSession = {
  id: string
  accountId: string
  role: PayjoinSessionRole
  protocol: PayjoinProtocolVersion
  status: PayjoinSessionStatus
  address: string
  /** Full BIP21 URI including pj= (receiver) or scanned URI (sender). */
  uri: string
  pjEndpoint: string
  pjos: 0 | 1
  amountSats?: number
  label?: string
  /** Present on receiver sessions that fund an Ark board via payjoin. */
  board?: PayjoinBoardDestination
  /** Opaque PDK/native session blob for resume. */
  nativeState?: string
  originalPsbtBase64?: string
  proposalPsbtBase64?: string
  payjoinPsbtBase64?: string
  txid?: string
  error?: string
  createdAt: number
  updatedAt: number
  expiresAt: number
}

type PayjoinBip78ErrorCode =
  | 'unavailable'
  | 'not-enough-money'
  | 'version-unsupported'
  | 'original-psbt-rejected'
  | 'unknown'

type PayjoinBip78Error = {
  errorCode: PayjoinBip78ErrorCode
  message: string
}

type PayjoinSendResult =
  | {
      ok: true
      usedPayjoin: true
      psbtBase64: string
      protocol: PayjoinProtocolVersion
    }
  | {
      ok: true
      usedPayjoin: false
      reason: string
      originalPsbtBase64: string
    }
  | {
      ok: false
      error: string
      fallbackAllowed: boolean
      originalPsbtBase64?: string
    }

type PayjoinWalletCallbacks = {
  isScriptOwned: (scriptHex: string) => boolean | Promise<boolean>
  /** The payee was verified by its address, so the payment cannot move. */
  payeeVerified?: boolean
  /** Read only by the BIP78 manual receive path; BIP77 uses PayjoinDeps. */
  hasSeenInput: (outpoint: string) => boolean | Promise<boolean>
  /** Read only by the BIP78 manual receive path; BIP77 uses PayjoinDeps. */
  markInputSeen: (outpoint: string) => void | Promise<void>
  listCandidateOutpoints: () =>
    | { txid: string; vout: number; value: number; scriptHex: string }[]
    | Promise<
        { txid: string; vout: number; value: number; scriptHex: string }[]
      >
  signPsbt: (psbtBase64: string) => string | Promise<string>
  testMempoolAccept?: (txHex: string) => boolean | Promise<boolean>
}

type PayjoinNativeRequest = {
  url: string
  body: Uint8Array
  contentType: string
}

type HttpResponse = {
  status: number
  body: Uint8Array
}

type ReceiverSessionInit = {
  address: string
  /**
   * scriptPubKey of `address`, hex encoded. PDK asks the receiver to identify
   * which outputs of the sender's original PSBT pay it; without this the
   * receiver claims none of them and PDK rejects the proposal outright
   * ("Missing payment."). Derived by the caller so this module stays free of
   * network/address parsing.
   */
  receiveScriptHex: string
  directoryUrl: string
  ohttpRelayUrl: string
  expireSeconds: number
}

type ReceiverSessionHandle = {
  id: string
  pjUri: string
  state: string
}

type SenderSessionInit = {
  pjUri: string
  originalPsbtBase64: string
  disableOutputSubstitution: boolean
}

type SenderSessionHandle = {
  id: string
  protocol: PayjoinProtocolVersion
  state: string
  request?: PayjoinNativeRequest
}

/**
 * Outcome of advancing a native session one step. `state` carries the updated
 * resumable blob, so callers persist it after every transition.
 */
type ProcessResult =
  | { kind: 'pending'; nextRequest?: PayjoinNativeRequest; state: string }
  | { kind: 'proposal'; psbtBase64: string; state: string }
  | { kind: 'completed'; state: string }
  | { kind: 'error'; message: string }

/** Session persistence the payjoin API writes through. */
type PayjoinSessionStore = {
  getSession: (id: string) => PayjoinSession | undefined
  getSessions: () => PayjoinSession[]
  upsertSession: (session: PayjoinSession) => void
  updateSessionStatus: (
    id: string,
    status: PayjoinSessionStatus,
    patch?: Partial<PayjoinSession>
  ) => void
  removeSession: (id: string) => void
  markInputSeen: (outpoint: string) => void
  hasSeenInput: (outpoint: string) => boolean
}

/** User settings the payjoin API needs, read by the caller. */
type PayjoinSettings = {
  sessionTtlMs: number
  directoryUrl: string
  hasCustomDirectory: boolean
}

/** Everything the payjoin API reads or writes outside its own arguments. */
type PayjoinDeps = {
  sessions: PayjoinSessionStore
  settings: PayjoinSettings
}

export type {
  HttpResponse,
  LegacyPayjoinBoardDestination,
  PayjoinBip78Error,
  PayjoinBip78ErrorCode,
  PayjoinBoardDestination,
  PayjoinCoordinationMode,
  PayjoinDeps,
  PayjoinEndpointKind,
  PayjoinInvoice,
  PayjoinNativeRequest,
  PayjoinSendResult,
  PayjoinSession,
  PayjoinSessionStatus,
  PayjoinSessionStore,
  PayjoinSettings,
  PayjoinUriParams,
  PayjoinWalletCallbacks,
  ProcessResult,
  ReceiverSessionHandle,
  ReceiverSessionInit,
  SenderSessionHandle,
  SenderSessionInit
}
