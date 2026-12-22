/* Nostr — app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/nostr/*
   Ports every Nostr route not hand-ported in screen.js ('nostr', 'nostr-account',
   'nostr-relays', 'nostr-add'). Registered with registerScreen() from screens.js.
   Fixture data only: demo npubs, profiles, notes, zaps, chats and files. */

document.head.insertAdjacentHTML(
  'beforeend',
  `<style>
  /* Avatars: SSNostrAccountCard / SSNostrHeroCard / feed rows (fallback letter discs) */
  .no-avatar { display: inline-flex; flex: none; align-items: center; justify-content: center; box-sizing: border-box; border-radius: 50%; border: 1px solid rgba(255,255,255,0.18); background: var(--gray-800); color: var(--white); font-weight: var(--sizes-text-font-weight-bold); object-fit: cover; }
  .no-dot { display: inline-block; flex: none; width: 8px; height: 8px; border-radius: 4px; }
  .no-mono { font-family: ui-monospace, "SF Mono", Menlo, monospace; }
  .no-list { display: flex; flex-direction: column; gap: 8px; }
  .no-card[hidden], .no-relay[hidden], .no-row[hidden] { display: none; }
  /* Equal-width action rows; SSClipboardCopy wraps its button in a span that must stretch too */
  .no-eq > * { flex: 1; min-width: 0; }
  .no-eq > .ss-copy > .ss-button { width: 100%; }
  .no-break .ss-text { word-break: break-all; }
  .no-empty { padding: 40px 0; text-align: center; }

  /* SSNostrAccountCard (contact rows) */
  .no-card { display: flex; align-items: center; gap: 16px; width: 100%; box-sizing: border-box; padding: 14px; border: 0; border-top: 1px solid var(--gray-800); border-radius: var(--sizes-button-border-radius); background: var(--gray-925); color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-card:active { opacity: 0.8; }
  .no-card-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .no-card-text .ss-text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

  /* Underlined tab bar (chat/index.tsx, import/index.tsx, SSNostrFeedTabs) */
  .no-tabs { display: flex; border-bottom: 1px solid var(--gray-800); }
  .no-tab { position: relative; flex: 1; height: 48px; border: 0; padding: 0; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-sm); text-transform: uppercase; cursor: pointer; }
  .no-tab.is-on { color: var(--white); }
  .no-tab.is-on::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--white); }

  /* settings.tsx chiclets */
  .no-chiclets { display: flex; gap: 8px; }
  .no-chiclet { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  .no-chiclet:active { opacity: 0.7; }
  .no-chiclet-tile { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; aspect-ratio: 1; border-radius: var(--sizes-button-border-radius); overflow: hidden; background: linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0)), var(--gray-950); color: var(--white); }

  /* SSNostrHeroCard */
  .no-hero { position: relative; display: flex; flex-direction: column; align-items: center; padding-bottom: 12px; }
  .no-hero-banner { position: absolute; top: 0; left: 0; right: 0; height: 160px; overflow: hidden; background: var(--gray-850); }
  .no-hero-banner::before { content: ""; position: absolute; inset: 0; background: radial-gradient(120% 90% at 30% 20%, rgba(167,255,175,0.10), transparent 60%), radial-gradient(90% 80% at 80% 40%, rgba(255,113,113,0.08), transparent 60%); }
  .no-hero-banner::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 60px; background: linear-gradient(180deg, rgba(10,10,10,0), rgba(10,10,10,0.6), rgba(10,10,10,0.9), #0a0a0a); }
  .no-hero .no-avatar { position: relative; margin-top: 20px; border-width: 1.5px; border-color: rgba(255,255,255,0.15); }
  .no-hero-meta { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; margin-top: 12px; padding: 0 var(--layout-main-container-padding-horizontal); text-align: center; }
  .no-hero-about { max-width: 300px; margin-top: 6px; }

  /* Feed rows (SSNostrFeedNoteRow, zap rows) */
  .no-feed-row { display: flex; flex-direction: column; gap: 8px; width: 100%; box-sizing: border-box; padding: 12px 0; border: 0; border-bottom: 1px solid var(--gray-875); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-feed-row:active { opacity: 0.7; }
  .no-author { display: flex; align-items: center; gap: 16px; }
  .no-zap-row { display: flex; align-items: center; gap: 8px; }
  .no-zap-row .no-grow { flex: 1; min-width: 0; }
  .no-zap-amount { text-align: right; }
  .no-zap-amount.is-in { color: var(--main-green); }
  .no-zap-amount.is-out { color: var(--main-red); }

  /* Chat (SSNostrConversationList, SSChatThread, SSNostrMessage, Agent Mode) */
  #view-kit[data-screen="nostr-chat-peer"] .stack-header,
  #view-kit[data-screen="nostr-chat-agent"] .stack-header { height: auto; min-height: 48px; padding-top: 6px; padding-bottom: 6px; }
  #view-kit[data-screen="nostr-chat-peer"] #kit-title,
  #view-kit[data-screen="nostr-chat-agent"] #kit-title { display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 0; line-height: 1.25; text-transform: none; letter-spacing: 0; }
  .no-hdr-peer { font-size: var(--sizes-text-font-size-sm); letter-spacing: 1px; text-transform: uppercase; color: var(--white); }
  .no-hdr-session { font-size: var(--sizes-text-font-size-xs); color: var(--gray-300); max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .no-hdr-agent { display: inline-flex; align-items: center; justify-content: center; gap: 5px; max-width: 100%; padding: 2px 4px; border: 0; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-xxs); line-height: 1.3; text-align: center; cursor: pointer; }
  .no-hdr-agent:active { opacity: 0.6; }
  .no-hdr-agent.is-stale { opacity: 0.5; }
  .no-hdr-agent.is-warning { color: var(--warning); }
  .no-hdr-agent.is-error { color: var(--error); }
  .no-hdr-spin { display: inline-block; width: 10px; height: 10px; flex: none; border: 1.5px solid currentColor; border-top-color: transparent; border-radius: 50%; animation: no-spin 0.8s linear infinite; }
  @keyframes no-spin { to { transform: rotate(360deg); } }

  /* SSPairedTabs (Following / Others) */
  .no-paired { display: flex; gap: 4px; padding: 3px; border-radius: 8px; background: var(--gray-925); border: 1px solid var(--gray-850); }
  .no-paired-btn { flex: 1; height: 32px; border: 0; border-radius: 6px; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-xs); font-weight: var(--sizes-text-font-weight-medium); cursor: pointer; }
  .no-paired-btn.is-on { background: var(--gray-800); color: var(--white); }

  /* SSNostrConversationList */
  .no-peer-card { margin-top: 8px; border-radius: 12px; background: var(--gray-900); overflow: hidden; }
  .no-peer-head { display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; padding: 12px; border: 0; background: var(--gray-850); color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-peer-head:active, .no-sess-row:active { opacity: 0.7; }
  .no-peer-content { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .no-peer-content .ss-text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .no-peer-aside { display: flex; align-items: center; gap: 10px; flex: none; }
  .no-peer-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; flex: none; }
  .no-peer-sessions { padding: 4px 0; }
  .no-sess-row { display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; padding: 10px 16px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-sess-bullet { width: 4px; height: 4px; flex: none; border-radius: 2px; background: var(--gray-400); }
  .no-agent-pill { display: inline-block; margin-left: 6px; padding: 1px 5px; border: 1px solid var(--gray-700); border-radius: 4px; font-size: 9px; letter-spacing: 0.5px; text-transform: uppercase; color: var(--gray-200); vertical-align: middle; }
  .no-unread { min-width: 20px; height: 18px; box-sizing: border-box; padding: 0 5px; border-radius: 10px; background: var(--white); color: var(--black); font-size: var(--sizes-text-font-size-xs); font-weight: 600; line-height: 18px; text-align: center; }

  /* SSChatThread + SSNostrMessage */
  #kit-body:has(.no-thread) { display: flex; flex-direction: column; overflow: hidden; padding-top: 0; padding-bottom: 0; }
  .no-thread { display: flex; flex-direction: column; flex: 1; min-height: 0; }
  .no-messages { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 0 10px; }
  .no-day-sep { display: flex; align-items: center; justify-content: center; margin: 12px 0 4px; }
  .no-day-sep span { padding: 2px 10px; border-radius: 10px; background: var(--gray-925); color: var(--gray-300); font-size: var(--sizes-text-font-size-xxs); }
  .no-msg { position: relative; margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--gray-900); }
  .no-msg.is-cont { margin-top: 2px; }
  .no-msg.is-own { background: var(--gray-800); }
  .no-msg.is-highlight { outline: 1px solid var(--white); }
  .no-msg-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
  .no-msg-author { display: flex; align-items: center; gap: 8px; min-width: 0; border: 0; padding: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-msg-author-info { display: flex; flex-direction: column; min-width: 0; }
  .no-msg-author-row { display: flex; align-items: center; gap: 4px; min-width: 0; }
  .no-msg-status { display: flex; align-items: center; gap: 4px; flex: none; }
  .no-msg-menu-btn { border: 0; padding: 2px 4px; background: none; color: var(--gray-400); font: inherit; font-size: var(--sizes-text-font-size-xs); line-height: 1; cursor: pointer; }
  .no-msg-menu-btn:hover { color: var(--white); }
  .no-msg-body { display: flex; flex-direction: column; gap: 4px; padding-left: 32px; }
  .no-reply-quote { display: flex; flex-direction: column; gap: 1px; width: 100%; box-sizing: border-box; padding: 4px 8px; margin-bottom: 2px; border: 0; border-left: 2px solid var(--gray-500); border-radius: 4px; background: var(--gray-850); color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-reply-quote:active { opacity: 0.7; }
  .no-reply-quote-text { color: var(--gray-300); font-size: var(--sizes-text-font-size-sm); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .no-collapse-line { font-size: var(--sizes-text-font-size-sm); color: var(--gray-300); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .no-show-more { align-self: flex-start; border: 0; padding: 0; background: none; color: var(--gray-75); font: inherit; font-size: var(--sizes-text-font-size-xs); text-decoration: underline; cursor: pointer; }

  /* SSMarkdown inside chat messages */
  .no-md { font-size: var(--sizes-text-font-size-sm); line-height: 1.5; color: var(--white); word-break: break-word; }
  .no-md > :first-child { margin-top: 0; }
  .no-md > :last-child { margin-bottom: 0; }
  .no-md p { margin: 0 0 8px; }
  .no-md h1, .no-md h2, .no-md h3, .no-md h4 { margin: 12px 0 4px; font-weight: var(--sizes-text-font-weight-medium); color: var(--white); line-height: 1.3; }
  .no-md h1 { font-size: 17px; }
  .no-md h2 { font-size: 15px; }
  .no-md h3, .no-md h4 { font-size: 14px; }
  .no-md strong { font-weight: 600; color: var(--white); }
  .no-md em { font-style: italic; }
  .no-md code { padding: 1px 4px; border-radius: 3px; background: var(--gray-950); color: var(--gray-75); font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12px; }
  .no-md pre { margin: 6px 0 8px; padding: 8px 10px; border: 1px solid var(--gray-800); border-radius: 6px; background: var(--gray-950); overflow-x: auto; }
  .no-md pre code { padding: 0; background: none; font-size: 11px; line-height: 1.45; white-space: pre; }
  .no-md ul, .no-md ol { margin: 4px 0 8px; padding-left: 18px; }
  .no-md li { margin: 2px 0; }
  .no-md blockquote { margin: 6px 0 8px; padding: 2px 0 2px 10px; border-left: 2px solid var(--gray-500); color: var(--gray-200); }
  .no-md a { color: var(--gray-75); text-decoration: underline; }
  .no-md hr { margin: 8px 0; border: 0; border-top: 1px solid var(--gray-800); }

  /* SSChatPaymentRequestCard, PSBT & SSChatSignRequestCard */
  .no-pay-card, .no-sign-card { margin-top: 4px; padding: 12px; border: 1px solid var(--gray-700); border-radius: 8px; background: var(--gray-925); display: flex; flex-direction: column; gap: 8px; }
  .no-pay-card.is-expired { opacity: 0.6; }
  .no-sign-card { background: var(--gray-900); }
  .no-sign-card.is-high-risk { border-color: var(--error); }
  .no-pay-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .no-pay-title { display: flex; align-items: center; gap: 6px; }
  .no-btc-badge { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; background: var(--white); color: var(--black); font-size: 10px; font-weight: 700; }
  .no-net-badge { padding: 1px 6px; border: 1px solid var(--warning); border-radius: 4px; color: var(--warning); font-size: var(--sizes-text-font-size-xxs); text-transform: uppercase; }
  .no-pay-amt { display: flex; align-items: baseline; gap: 5px; }
  .no-pay-amt-num { font-size: 24px; font-weight: 300; letter-spacing: 0.5px; color: var(--white); }
  .no-pay-btns { display: flex; gap: 8px; }
  .no-pay-btns > * { flex: 1; min-width: 0; }
  .no-pay-btns .ss-copy { display: flex; }
  .no-pay-btns .ss-copy > .ss-button { width: 100%; }
  .no-pay-btns .ss-button { height: 42px; }
  .no-sign-item { display: flex; flex-direction: column; gap: 3px; padding-top: 6px; border-top: 1px solid var(--gray-800); }
  .no-sign-raw { padding: 8px; border-radius: 4px; background: var(--gray-950); font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 10px; color: var(--gray-200); word-break: break-all; white-space: pre-wrap; }
  .no-sign-card .ss-button { height: 42px; }
  .no-sign-toggle { align-self: flex-start; border: 0; padding: 2px 0; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-xs); text-decoration: underline; cursor: pointer; }

  /* SSChatAgentReply + SSChatReactions */
  .no-agent-reply { margin-top: 2px; font-size: var(--sizes-text-font-size-xxs); color: var(--gray-300); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .no-reactions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
  .no-agent-status { font-size: var(--sizes-text-font-size-xs); color: var(--gray-300); }
  .no-agent-status.is-error { color: var(--warning); }
  .no-react-chip { display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border: 1px solid var(--gray-700); border-radius: 10px; background: var(--gray-850); color: var(--white); font: inherit; font-size: var(--sizes-text-font-size-xs); cursor: pointer; }
  .no-react-chip.is-own { border-color: var(--gray-300); }

  /* SSChatComposer */
  .no-composer-wrap { display: flex; flex-direction: column; gap: 6px; padding: 8px 0 24px; }
  .no-reply-bar { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-left: 2px solid var(--gray-500); border-radius: 4px; background: var(--gray-900); }
  .no-reply-bar-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .no-reply-bar-text .ss-text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .no-composer { display: flex; align-items: flex-end; gap: 8px; }
  .no-add-btn { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 44px; height: 52px; border: 1px solid var(--gray-700); border-radius: 8px; background: var(--gray-900); color: var(--white); cursor: pointer; }
  .no-add-btn:active { opacity: 0.6; }
  .no-composer textarea { flex: 1; min-width: 0; height: 52px; min-height: 52px; max-height: 112px; box-sizing: border-box; padding: 10px; border: 0; border-radius: 8px; background: var(--gray-900); color: var(--white); font: inherit; font-size: var(--sizes-text-font-size-sm); resize: none; outline: none; }
  .no-composer textarea::placeholder { color: var(--gray-500); }
  .no-composer .ss-button { flex: none; width: auto; min-width: 76px; height: 52px; padding: 0 14px; }

  /* SSChatRequestSheet + SSChatSessionStateSheet + SSMessageActionsModal */
  .no-sheet-scroll { max-height: 62vh; overflow-y: auto; width: 100%; }
  .no-opt-row { display: flex; flex-direction: column; gap: 2px; width: 100%; box-sizing: border-box; padding: 11px 14px; border: 1px solid var(--gray-800); border-radius: 6px; background: var(--gray-925); color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-opt-row:active { opacity: 0.65; }
  .no-opt-row.is-sel { border-color: var(--white); background: var(--gray-900); }
  .no-opt-row[disabled] { opacity: 0.45; cursor: default; }
  .no-detail-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--gray-875); }
  .no-detail-row > :first-child { flex: none; }
  .no-detail-row > :last-child { text-align: right; min-width: 0; word-break: break-word; }
  .no-emoji-bar { display: flex; justify-content: space-between; gap: 4px; }
  .no-emoji-btn { flex: 1; height: 40px; border: 1px solid var(--gray-800); border-radius: 8px; background: var(--gray-900); font-size: 18px; cursor: pointer; }
  .no-emoji-btn:active { background: var(--gray-800); }
  .no-msg-detail-card { padding: 12px; border-radius: 8px; background: var(--gray-900); display: flex; flex-direction: column; gap: 6px; }
  .no-msg-preview-box { width: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--gray-800); border-radius: 8px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-warn-text { color: var(--warning); }

  /* calendar.tsx, files list, cache rows */
  .no-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--gray-875); }
  .no-row .no-grow { flex: 1; min-width: 0; }
  button.no-row { width: 100%; border-left: 0; border-right: 0; border-top: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-file-badge { display: flex; align-items: center; justify-content: center; flex: none; width: 44px; height: 44px; border-radius: 6px; background: var(--gray-850); }
  .no-chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .no-chip { height: 30px; padding: 0 12px; border: 1px solid var(--gray-700); border-radius: 15px; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-xs); text-transform: uppercase; cursor: pointer; }
  .no-chip.is-on { border-color: var(--white); color: var(--white); }
  .no-preview { display: flex; align-items: center; justify-content: center; height: 220px; border-radius: 6px; background: linear-gradient(135deg, var(--gray-800), var(--gray-900)); color: var(--gray-400); }

  /* keys.tsx shaded key text */
  .no-key { margin: 0; font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 15px; line-height: 1.5; letter-spacing: 0.4px; text-align: center; word-break: break-all; }
  .no-key span:nth-child(odd) { color: var(--white); }
  .no-key span:nth-child(even) { color: var(--gray-200); }
  .no-mask { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; padding: 12px 0; border: 0; background: none; color: var(--white); font: inherit; cursor: pointer; }
  .no-words { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .no-word { display: flex; align-items: baseline; gap: 6px; padding: 8px; border-radius: 3px; background: var(--gray-900); }
  .no-word input { width: 100%; min-width: 0; border: 0; background: none; color: var(--white); font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: var(--sizes-text-font-size-sm); outline: none; }

  /* note.tsx */
  .no-note-card { position: relative; padding: 14px; border-radius: 6px; background: var(--gray-900); }
  .no-note-card .ss-text { white-space: pre-wrap; line-height: 1.45; }
  .no-reply-tag { display: inline-block; margin-bottom: 6px; padding: 1px 6px; border: 1px solid var(--gray-700); border-radius: 4px; }
  .no-actions { display: flex; justify-content: space-around; padding: 4px 0; }
  .no-actions .ss-icon-button { width: 44px; height: 44px; color: var(--gray-300); }
  .no-actions .ss-icon-button.is-on { color: var(--white); }
  .no-meta-toggle { display: flex; align-items: center; gap: 6px; border: 0; padding: 4px 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  .no-meta-row { display: flex; gap: 8px; align-items: baseline; }
  .no-meta-row > :first-child { flex: none; width: 52px; }
  .no-meta-row > :last-child { min-width: 0; word-break: break-all; }
  .no-badge { display: inline-block; padding: 1px 6px; border-radius: 4px; background: var(--gray-800); }
  .no-json { padding: 10px; border-radius: 6px; background: var(--gray-925); white-space: pre-wrap; word-break: break-all; }
  .no-toggle-row { display: flex; gap: 8px; }
  .no-toggle-row button { height: 28px; padding: 0 10px; border: 1px solid var(--gray-700); border-radius: 4px; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-xs); cursor: pointer; }
  .no-toggle-row button.is-on { border-color: var(--white); color: var(--white); }

  /* profile.tsx banner + avatar preview */
  .no-profile-head { position: relative; height: 170px; }
  .no-profile-banner { height: 120px; border-radius: 6px; background: linear-gradient(135deg, var(--gray-800), var(--gray-900)); background-size: cover; background-position: center; }
  .no-profile-head .no-avatar { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); border: 2px solid #0a0a0a; }

  /* blossom.tsx, zapSettings.tsx, bunker.tsx */
  .no-server { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 6px; background: var(--gray-900); }
  .no-server .no-grow { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; }
  .no-server .no-grow .ss-text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .no-primary { padding: 1px 6px; border: 1px solid var(--gray-700); border-radius: 4px; }
  .no-x { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border: 0; padding: 0; background: none; color: var(--gray-300); cursor: pointer; }
  .no-popular { display: flex; align-items: center; gap: 8px; }
  .no-popular .no-grow { flex: 1; }
  .no-popular .ss-button { width: auto; height: 40px; padding: 0 16px; }
  .no-preset { display: inline-flex; align-items: baseline; gap: 6px; height: 34px; padding: 0 12px; border: 1px solid var(--gray-700); border-radius: 17px; background: none; color: var(--white); font: inherit; line-height: 34px; cursor: pointer; }
  .no-box { padding: 16px; border: 1px solid var(--gray-800); border-radius: 6px; }
  .no-wallet { width: 100%; padding: 12px; border: 1px solid var(--gray-800); border-radius: 6px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .no-wallet.is-on { border-color: var(--white); background: var(--gray-900); }
  .no-session { padding: 14px; border-radius: 6px; background: var(--gray-900); }
  .no-err { color: var(--error); }
  .no-clear { border: 0; padding: 6px 0 6px 12px; background: none; color: var(--white); font: inherit; font-size: var(--sizes-text-font-size-xs); text-transform: uppercase; cursor: pointer; }
  .no-clear[disabled] { color: var(--gray-300); cursor: default; }

  /* compose.tsx */
  .no-compose-input { box-sizing: border-box; width: 100%; min-height: 160px; padding: 12px; border: 0; border-radius: 6px; background: var(--gray-900); color: var(--white); font: inherit; font-size: var(--sizes-text-font-size-md); resize: none; outline: none; }
  .no-compose-input::placeholder, .no-plain-input::placeholder { color: var(--gray-500); }
  .no-plain-input { box-sizing: border-box; width: 100%; height: 44px; padding: 0 12px; border: 0; border-radius: 6px; background: var(--gray-900); color: var(--white); font: inherit; outline: none; }
  .no-mode { flex: 1; height: 36px; border: 1px solid var(--gray-700); border-radius: 4px; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-xs); text-transform: uppercase; cursor: pointer; }
  .no-mode.is-on { border-color: var(--white); color: var(--white); background: var(--gray-900); }
  .no-link { border: 0; padding: 0; background: none; color: var(--gray-300); font: inherit; font-size: var(--sizes-text-font-size-xs); text-decoration: underline; cursor: pointer; }

  /* relays.tsx */
  .no-relay { display: flex; align-items: center; gap: 12px; }
  .no-relay .ss-checkbox { width: auto; }
  .no-relay-add { display: flex; align-items: center; gap: 4px; }
  .no-relay-add .ss-input { flex: 1; }

  /* Edge-to-edge screens (account index style: paddingHorizontal 0) */
  #kit-body:has(.no-flush) { padding-left: 0; padding-right: 0; }
  .no-pad { padding: 0 var(--layout-main-container-padding-horizontal); }
  </style>`
)

// --- fixtures -----------------------------------------------------------------------

const NO_BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'

// Deterministic, valid-looking bech32 key: prefix + 58 chars.
function noBech(prefix, seed) {
  const hex = demoTxid(prefix + seed) + demoTxid(seed + prefix)
  let out = ''
  for (let i = 0; i < 58; i++) out += NO_BECH32[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % 32]
  return prefix + '1' + out
}

const noShort = (npub, size) => (size === 'xs' ? npub.slice(0, 10) + '…' + npub.slice(-4) : npub.slice(0, 12) + '…' + npub.slice(-8))
const noColorOf = (npub) => ['#A7FFAF', '#FF7171', '#DCBB13', '#7FB4FF', '#C79BFF', '#FFB36B'][parseInt(demoTxid(npub).slice(0, 2), 16) % 6]

function noPerson(name, extra = {}) {
  return { name, npub: noBech('npub', name), nip05: extra.nip05 ?? name.toLowerCase().replace(/\s+/g, '') + '@nostr.example', lud16: extra.lud16 ?? name.toLowerCase().replace(/\s+/g, '') + '@getalby.com', about: extra.about || '', isAgent: Boolean(extra.isAgent) }
}

const noMe = {
  ...noPerson('satoshi', { nip05: 'satoshi@example.com', lud16: 'satoshi@getalby.com', about: 'Studio demo identity. Nothing here is real.' }),
  nsec: noBech('nsec', 'satoshi'),
  mnemonic: 'abandon ability able about above absent absorb abstract absurd abuse access accident'
}

const noContacts = [
  noPerson('pi', { nip05: 'pi@agent.example', lud16: 'pi@getalby.com', about: 'Autonomous coding & bitcoin signing agent over NIP-17.', isAgent: true }),
  noPerson('Hal', { about: 'Running bitcoin.' }),
  noPerson('Adam Back', { nip05: 'adam@blockstream.example' }),
  noPerson('Lyn', { about: 'Macro and money.' }),
  noPerson('Odell', { nip05: 'odell@citadel.example' }),
  noPerson('Jack', { nip05: 'jack@primal.example' }),
  noPerson('Gigi', { about: 'Bitcoin is time.' }),
  noPerson('Fiatjaf', { nip05: '_@fiatjaf.example', lud16: '' }),
  noPerson('Will', { nip05: 'will@damus.example' })
]
const noByNpub = (npub) => (npub === noMe.npub ? noMe : noContacts.find((c) => c.npub === npub) || noPerson('Unknown'))

const noNow = Date.UTC(2026, 9, 20, 15, 0)

function noBuildAgentThreads(me, contacts) {
  const agent = contacts.find((c) => c.isAgent) || contacts[0]
  const peer1 = contacts.find((c) => c !== agent) || agent
  const peer2 = contacts.find((c) => c !== agent && c !== peer1) || peer1
  const peer3 = contacts.find((c) => c !== agent && c !== peer1 && c !== peer2) || peer2
  const threads = []
  if (agent) {
    threads.push(
      {
        peer: agent.npub,
        protocol: 'nip17',
        sessionId: 'sess-release',
        title: 'Zapstore release',
        archived: false,
        following: true,
        unread: 1,
        agentState: {
          model: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic' },
          thinkingLevel: 'high',
          context: { tokens: 84200, window: 200000, autoCompact: true },
          tokens: { input: 84200, output: 6200, cacheRead: 61000, cacheWrite: 4800 },
          cacheHitRate: 0.726,
          spent: { amount: 1240, partial: false },
          balance: { wallet: 32500, apiKeys: 16000, low: false },
          busy: false,
          sharedModel: true,
          updatedAt: noNow - 12e4
        },
        messages: [
          {
            id: 'ag-r1',
            from: me.npub,
            text: 'Build the Android arm64 release APK for `v0.9.4` and send the Blossom upload auth + release event for signing.',
            at: noNow - 864e5 + 36e5,
            agentStatus: 'answered',
            reactions: [{ emoji: '👍', count: 1, own: false }]
          },
          {
            id: 'ag-r2',
            from: agent.npub,
            replyToId: 'ag-r1',
            text:
              '## Release build ready\n\nBuilt `satsigner-0.9.4-arm64-v8a.apk` cleanly.\n\n- **SHA-256:** `9b4e1a8f…7c2d08`\n- **Size:** 41.8 MB\n- **Target:** `cdn.zapstore.dev`\n\n```sh\nshasum -a 256 android/app/build/outputs/apk/release/app-arm64-v8a-release.apk\n```\n\n> Check the event hashes below before signing.',
            at: noNow - 864e5 + 36e5 + 18e4,
            agent: {
              agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'high', used: ['claude-sonnet-4'] },
              agentCost: { amount: 42, partial: false, requests: 2, durationMs: 4200, tokens: { input: 12400, output: 840, cacheRead: 9200, cacheWrite: 1100 } }
            },
            reactions: [{ emoji: '⚡', count: 2, own: true }]
          },
          {
            id: 'ag-r3',
            from: agent.npub,
            text: 'Please sign the Blossom upload auth and Zapstore release event to publish **v0.9.4**.',
            at: noNow - 6e5,
            agent: {
              agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'medium', used: ['claude-sonnet-4'] },
              agentCost: { amount: 18, partial: false, requests: 1, durationMs: 1900, tokens: { input: 6100, output: 310, cacheRead: 4800, cacheWrite: 400 } }
            },
            signRequests: {
              label: 'Publish Zapstore release v0.9.4',
              highRisk: false,
              state: 'pending',
              items: [
                {
                  id: 'sr-blossom',
                  method: 'sign_event',
                  title: 'Blossom upload auth (kind 24242)',
                  lines: [
                    { label: 'Server', value: 'https://cdn.zapstore.dev' },
                    { label: 'SHA-256', value: '9b4e1a8f…7c2d08' }
                  ],
                  params: ['{"kind":24242,"created_at":1792508400,"tags":[["t","upload"],["x","9b4e1a8f2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7c2d08"]],"content":"Upload satsigner-0.9.4-arm64-v8a.apk"}']
                },
                {
                  id: 'sr-release',
                  method: 'sign_event',
                  title: 'App release event (kind 30063)',
                  lines: [
                    { label: 'App', value: 'com.satsigner.app' },
                    { label: 'Version', value: '0.9.4' }
                  ],
                  params: ['{"kind":30063,"created_at":1792508401,"tags":[["d","com.satsigner.app@0.9.4"],["version","0.9.4"]],"content":"SatSigner v0.9.4 — NIP-17 agent mode, chat payment requests, and storage hardening."}']
                }
              ]
            }
          },
          {
            id: 'ag-r4',
            from: agent.npub,
            text: 'lnbc250u1pj9demo0agent0topup0satsigner0nip170q8w4e6r8t0y2u4i6o8p0a2s4d6f8g0h2j4k6l8',
            at: noNow - 24e4,
            collapseText: true,
            agent: {
              agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'low', used: ['claude-sonnet-4'] },
              agentCost: { amount: 9, partial: false, requests: 1, durationMs: 1100, tokens: { input: 3400, output: 190, cacheRead: 2900, cacheWrite: 0 } }
            },
            paymentRequest: {
              kind: 'lightning',
              amountSats: 25000,
              description: 'Agent API balance top-up',
              invoice: 'lnbc250u1pj9demo0agent0topup0satsigner0nip170q8w4e6r8t0y2u4i6o8p0a2s4d6f8g0h2j4k6l8',
              network: 'bitcoin',
              expiresAt: noNow + 27e5
            }
          }
        ]
      },
      {
        peer: agent.npub,
        protocol: 'nip17',
        sessionId: 'default',
        title: 'Main',
        archived: false,
        following: true,
        unread: 0,
        agentState: {
          model: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic' },
          thinkingLevel: 'medium',
          context: { tokens: 28400, window: 200000, autoCompact: true },
          tokens: { input: 28400, output: 2900, cacheRead: 19000, cacheWrite: 2200 },
          cacheHitRate: 0.669,
          spent: { amount: 310, partial: false },
          balance: { wallet: 32500, apiKeys: 16000, low: false },
          busy: false,
          sharedModel: true,
          updatedAt: noNow - 36e5
        },
        messages: [
          {
            id: 'ag-m1',
            from: me.npub,
            text: 'Check fee rates and summarize my UTXO consolidation options.',
            at: noNow - 36e5 * 4,
            agentStatus: 'answered'
          },
          {
            id: 'ag-m2',
            from: agent.npub,
            text:
              '### Mempool snapshot\n\n1. Next block: **4 sat/vB**\n2. 1-hour target: **2 sat/vB**\n3. Economy: **1 sat/vB**\n\nConsolidating 5 small UTXOs now saves ~`1,840 sats` vs a 15 sat/vB spike.',
            at: noNow - 36e5 * 3.9,
            agent: {
              agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'medium', used: ['claude-sonnet-4'] },
              agentCost: { amount: 24, partial: false, requests: 1, durationMs: 2600, tokens: { input: 8200, output: 520, cacheRead: 5400, cacheWrite: 600 } }
            }
          }
        ]
      },
      {
        peer: agent.npub,
        protocol: 'nip17',
        sessionId: 'sess-utxo',
        title: 'UTXO audit',
        archived: false,
        following: true,
        unread: 0,
        agentState: {
          model: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic' },
          thinkingLevel: 'high',
          context: { tokens: 168000, window: 200000, autoCompact: true },
          tokens: { input: 168000, output: 11400, cacheRead: 120000, cacheWrite: 9600 },
          cacheHitRate: 0.714,
          spent: { amount: 2890, partial: false },
          balance: { wallet: 32500, apiKeys: 16000, low: false },
          busy: false,
          sharedModel: true,
          updatedAt: noNow - 72e5
        },
        messages: [
          {
            id: 'ag-u1',
            from: agent.npub,
            text: 'Here is the cold-storage consolidation address with the **BIP-329** label attached.',
            at: noNow - 72e5,
            agent: {
              agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'high', used: ['claude-sonnet-4'] },
              agentCost: { amount: 31, partial: false, requests: 1, durationMs: 3100, tokens: { input: 14100, output: 640, cacheRead: 11000, cacheWrite: 300 } }
            },
            paymentRequest: {
              kind: 'bitcoin',
              amountSats: 250000,
              label: 'Cold vault consolidation · 2026-10',
              message: 'Single output sweep from 4 labeled coins',
              address: 'bc1q9v8x2m4k7p5r3t6w8y0z2a4c6e8g0j2l4n6q8s',
              network: 'bitcoin',
              hasLightningFallback: true
            }
          }
        ]
      },
      {
        peer: agent.npub,
        protocol: 'nip17',
        sessionId: 'sess-archived',
        title: 'Signet test run',
        archived: true,
        following: true,
        unread: 0,
        messages: [
          { id: 'ag-a1', from: agent.npub, text: 'Signet roundtrip passed (3/3 relays).', at: noNow - 864e5 * 5 }
        ]
      }
    )
  }
  if (peer1 && peer1 !== agent) {
    threads.push({
      peer: peer1.npub,
      protocol: 'nip17',
      sessionId: 'default',
      title: 'Council multisig',
      archived: false,
      following: true,
      unread: 1,
      messages: [
        {
          id: 'p1-1',
          from: peer1.npub,
          text: 'Shared the **2-of-3** vault rebalance PSBT. Key 1 is signed, ready for your signature.',
          at: noNow - 36e5 * 2,
          psbt: {
            accountName: 'Council 2-of-3',
            txid: 'a4f8c2d9e1b074c3f58291b3e0',
            collected: 1,
            required: 2,
            total: 3,
            amountSats: 450000,
            feeSats: 640,
            label: 'Vault rebalance'
          }
        },
        {
          id: 'p1-2',
          from: me.npub,
          replyToId: 'p1-1',
          text: 'Reviewing the change output on hardware now.',
          at: noNow - 36e5 * 1.8,
          reactions: [{ emoji: '👌', count: 1, own: false }]
        }
      ]
    })
  }
  if (peer2 && peer2 !== agent) {
    threads.push({
      peer: peer2.npub,
      protocol: 'nip04',
      sessionId: 'default',
      title: '',
      archived: false,
      following: true,
      unread: 0,
      messages: [
        { id: 'p2-1', from: peer2.npub, text: 'Did the payjoin go through?', at: noNow - 36e5 * 6 },
        { id: 'p2-2', from: me.npub, text: 'Yes, receiver contributed an input cleanly.', at: noNow - 36e5 * 5.8 }
      ]
    })
  }
  if (peer3 && peer3 !== agent) {
    threads.push({
      peer: peer3.npub,
      protocol: 'nip17',
      sessionId: 'default',
      title: '',
      archived: false,
      following: false,
      unread: 1,
      messages: [
        { id: 'p3-1', from: peer3.npub, text: 'Hey, are you joining the Payjoin workshop on Friday?', at: noNow - 36e5 * 12 }
      ]
    })
  }
  return threads
}
const noNotes = [
  { id: 'n1', author: noContacts[0], kind: 1, at: noNow - 36e5 * 2, content: 'Running bitcoin. Studio prototype notes are fixtures, so zap away.' },
  { id: 'n2', author: noMe, kind: 1, at: noNow - 36e5 * 5, content: 'Testing payjoin in the SatSigner Studio prototype. Every send here is fake.' },
  { id: 'n3', author: noContacts[2], kind: 1, at: noNow - 36e5 * 9, reply: true, content: 'Self-custody gets easier every release. Multisig with Nostr device sync is a nice touch.' },
  { id: 'n4', author: noContacts[5], kind: 30023, at: noNow - 36e5 * 26, content: '# Bitcoin is time\n\nA long-form note rendered as markdown in the app.' },
  { id: 'n5', author: noMe, kind: 1, at: noNow - 36e5 * 50, content: 'gm. Coins have no value on signet.' }
]
const noZaps = [
  { id: 'z1', from: noContacts[0], to: noMe, sats: 2100, at: noNow - 36e5 * 1, comment: 'Great note!', note: 'n2', incoming: true },
  { id: 'z2', from: noMe, to: noContacts[2], sats: 21, at: noNow - 36e5 * 4, comment: '', note: 'n3', incoming: false },
  { id: 'z3', from: noContacts[4], to: noMe, sats: 10000, at: noNow - 36e5 * 20, comment: 'For the studio work', note: 'n5', incoming: true },
  { id: 'z4', from: noContacts[3], to: noMe, sats: 500, at: noNow - 36e5 * 70, comment: '', note: 'n2', incoming: true }
]
const noCalendar = [
  { title: 'Bitcoin meetup', start: noNow + 864e5 * 3, end: noNow + 864e5 * 3 + 36e5 * 3, location: 'Zurich' },
  { title: 'Payjoin workshop', start: noNow + 864e5 * 9, location: 'Online' },
  { title: 'Halving watch party', start: Date.UTC(2028, 3, 17, 18), location: 'Everywhere' },
  { title: 'Nostr hack day', start: noNow + 864e5 * 21, end: noNow + 864e5 * 22 }
]
const noFiles = [
  { name: 'avatar.png', ext: 'png', mime: 'image/png', category: 'image', size: 182344, at: noNow - 864e5 * 2 },
  { name: 'banner.jpg', ext: 'jpg', mime: 'image/jpeg', category: 'image', size: 912004, at: noNow - 864e5 * 2 },
  { name: 'whitepaper.pdf', ext: 'pdf', mime: 'application/pdf', category: 'document', size: 184292, at: noNow - 864e5 * 40 },
  { name: 'labels-bip329.jsonl', ext: 'jsonl', mime: 'application/jsonl', category: 'document', size: 4211, at: noNow - 864e5 * 6 },
  { name: 'meetup-clip.mp4', ext: 'mp4', mime: 'video/mp4', category: 'video', size: 14822991, at: noNow - 864e5 * 12 },
  { name: 'podcast-ep21.mp3', ext: 'mp3', mime: 'audio/mpeg', category: 'audio', size: 31233920, at: noNow - 864e5 * 30 },
  { name: 'backup.bin', ext: 'bin', mime: 'application/octet-stream', category: 'other', size: 2048, at: noNow - 864e5 * 90 }
].map((f) => ({ ...f, sha256: demoTxid('blossom' + f.name) }))

const NO_BLOSSOM_POPULAR = [
  { name: 'Primal', url: 'https://blossom.primal.net' },
  { name: 'Satellite', url: 'https://cdn.satellite.earth' },
  { name: 'Blossom Band', url: 'https://blossom.band' },
  { name: 'nostr.download', url: 'https://nostr.download' },
  { name: 'Media Nostr Band', url: 'https://media.nostr.band' },
  { name: 'Nostr Build', url: 'https://blossom.nostr.build' }
]
const NO_RELAYS = [
  ['0xchat', 'wss://relay.0xchat.com'], ['Agora', 'wss://relay.agora.social'], ['Azzamo', 'wss://relay.azzamo.net'],
  ['Bitcoiner Social', 'wss://nostr.bitcoiner.social'], ['Coracle', 'wss://bucket.coracle.social'], ['Damus', 'wss://relay.damus.io'],
  ['Einundzwanzig Space', 'wss://nostr.einundzwanzig.space'], ['Hodlbod', 'wss://relay.hodlbod.com'], ['Mostro', 'wss://relay.mostro.network'],
  ['Nos lol (POW 28 bits required)', 'wss://nos.lol'], ['Nostr Band', 'wss://relay.nostr.band'], ['Nostr Land', 'wss://relay.nostr.land'],
  ['Primal', 'wss://relay.primal.net'], ['Snort', 'wss://relay.snort.social']
].map(([name, url]) => ({ name, url }))

const NO_CHAT_TAB_NIP17 = 1

// Screen state. Survives navigation so edits show when you come back.
const noState = {
  peer: noContacts[0].npub,
  contact: noContacts[0].npub,
  note: 'n2',
  zap: 'z1',
  file: noFiles[0].sha256,
  fileFilter: 'all',
  chatTab: NO_CHAT_TAB_NIP17,
  chatThreads: noBuildAgentThreads(noMe, noContacts),
  chatMeta: {},
  feedTab: 'notes',
  importTab: 0,
  chats: {
    [noContacts[1].npub]: [
      { from: noContacts[1].npub, text: 'Did the payjoin go through?', at: noNow - 36e5 * 3 },
      { from: noMe.npub, text: 'Yes, receiver added a coin. Fixture data though.', at: noNow - 36e5 * 2.9 },
      { from: noContacts[1].npub, text: 'Nice. Running studio now.', at: noNow - 36e5 * 2.5 }
    ],
    [noContacts[3].npub]: [{ from: noContacts[3].npub, text: 'Can you cosign the vault spend?', at: noNow - 864e5 }],
    [noContacts[6].npub]: [
      { from: noMe.npub, text: 'Sent the PSBT over the device group.', at: noNow - 864e5 * 3 },
      { from: noContacts[6].npub, text: 'Signed 👍', at: noNow - 864e5 * 3 + 6e5 }
    ]
  },
  unread: { [noContacts[1].npub]: 1, [noContacts[3].npub]: 1 },
  profile: { displayName: noMe.name, picture: '', banner: '', nip05: noMe.nip05, lud16: noMe.lud16 },
  blossom: ['https://blossom.primal.net', 'https://cdn.satellite.earth'],
  presets: [21, 100, 500, 1000, 5000],
  oneTap: '21',
  autoApprove: false,
  walletId: 'ln',
  cache: { ownNotes: 128, ownZaps: 37, feedNotes: 2140, zapReceipts: 412, profiles: 96 },
  sessions: [
    { name: 'Coracle', relay: 'wss://relay.nsec.app', status: 'connected', lastActive: noNow - 6e5 },
    { name: 'Habla', relay: 'wss://relay.damus.io', status: 'disconnected', lastActive: noNow - 864e5 * 4 }
  ],
  relays: ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net'],
  customRelays: ['wss://relay.studio.example'],
  liked: {},
  reposted: {},
  bookmarked: {}
}

// --- helpers ------------------------------------------------------------------------

// t() plus the {{x}} placeholders some nostr strings use.
function noT(key, vars = {}) {
  return t(key, vars).replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '')
}
const nt = (key, vars) => noT('nostrIdentity.' + key, vars)

// Screens remember who opened them, so Back returns there (router.back()).
const noReturn = {}
function noRemember(id) {
  if (typeof routeId === 'undefined' || !routeId || routeId === id) return
  // Coming back from a screen this one opened is Back navigation, not a new opener.
  if (noReturn[routeId] === id) return
  noReturn[id] = routeId
}
const noBack = (id, fallback) => () => noReturn[id] || fallback
// Every server can be removed; file URLs then fall back to the first popular one.
const noPrimaryBlossom = () => noState.blossom[0] || NO_BLOSSOM_POPULAR[0].url
const noPersonaGeneration = () => (typeof personaGeneration === 'number' ? personaGeneration : 0)

function noAvatar(person, size = 36) {
  if (person.picture) {
    return `<img class="no-avatar" src="${ss.esc(person.picture)}" alt="${ss.esc(person.pictureAlt || person.name || '')}" style="width:${size}px;height:${size}px">`
  }
  const letter = (person.name || person.npub || 'N').replace(/^npub1/, '')[0].toUpperCase()
  return `<span class="no-avatar" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${ss.esc(letter)}</span>`
}

const noDate = (ms) => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const noDay = (ms) => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
function noAgo(ms) {
  const m = Math.round((noNow - ms) / 6e4)
  if (m < 60) return m + 'm'
  if (m < 1440) return Math.round(m / 60) + 'h'
  return Math.round(m / 1440) + 'd'
}
const noSize = (b) => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : b > 1e3 ? (b / 1e3).toFixed(1) + ' KB' : b + ' B')

// SSNostrAccountCard (used by SSNostrContactList)
function noCard(person, attrs) {
  return `<button type="button" class="no-card" ${attrs}>${noAvatar(person)}<span class="no-card-text">${ss.text({ weight: 'medium', as: 'span' }, ss.esc(person.name))}${ss.text(
    { size: 'xs', color: 'muted', type: 'mono', as: 'span' },
    noShort(person.npub)
  )}${person.nip05 ? ss.text({ size: 'xs', color: 'muted', as: 'span' }, ss.esc(person.nip05)) : ''}</span>${ss.icon('chevronRight', { width: 6, height: 11.6 })}</button>`
}

function noTabs(labels, active, attr) {
  return `<div class="no-tabs">${labels.map((l, i) => `<button type="button" class="no-tab${i === active ? ' is-on' : ''}" data-${attr}="${i}">${ss.esc(l)}</button>`).join('')}</div>`
}

// SSNostrHeroCard
function noHero(person) {
  return `<div class="no-hero"><div class="no-hero-banner"></div>${noAvatar(person, 80)}<div class="no-hero-meta">${ss.text({ size: 'xl', weight: 'medium' }, ss.esc(person.name || 'Unnamed'))}${ss.clipboardCopy(
    { text: person.npub },
    ss.hstack({ gap: 'xs', style: 'justify-content:center' }, `<i class="no-dot" style="background:${noColorOf(person.npub)}"></i>`, ss.text({ size: 'xs', type: 'mono', color: 'muted' }, noShort(person.npub)))
  )}${
    person.nip05
      ? ss.clipboardCopy({ text: person.nip05 }, ss.hstack({ gap: 'xs', style: 'justify-content:center' }, ss.icon('checkCircleThin', { size: 12 }), ss.text({ color: 'muted' }, ss.esc(person.nip05))))
      : ''
  }${person.about ? ss.text({ color: 'muted', center: true, className: 'no-hero-about' }, ss.esc(person.about)) : ''}</div></div>`
}

// SSNostrFeedTabs: Zaps / Notes / Feed for one npub.
function noFeed(npub) {
  const tab = noState.feedTab
  const tabs = ['zaps', 'notes', 'feed']
  const bar = noTabs(tabs.map((k) => nt('feed.' + k)), tabs.indexOf(tab), 'feed-tab')
  let body = ''
  if (tab === 'zaps') {
    const zaps = noZaps.filter((z) => z.to.npub === npub || z.from.npub === npub)
    body = zaps.length
      ? zaps
          .map((z) => {
            const out = z.from.npub === npub
            const who = out ? z.to : z.from
            return `<button type="button" class="no-feed-row" data-zap="${z.id}"><div class="no-zap-row">${noAvatar(who, 32)}<div class="no-grow">${
              out ? ss.text({ size: 'xxs', color: 'muted', uppercase: true }, nt('feed.outgoingZap')) : ''
            }${ss.text({ weight: 'medium' }, ss.esc(who.name))}${z.comment ? ss.text({ size: 'xs', color: 'muted' }, ss.esc(z.comment)) : ''}</div><div class="no-zap-amount ${out ? 'is-out' : 'is-in'}">${ss.text(
              { size: 'xxs', color: 'muted' },
              noAgo(z.at)
            )}${ss.text({ weight: 'medium', as: 'span', style: 'color:inherit' }, (out ? '-' : '+') + z.sats.toLocaleString('en-US'))}${ss.text({ size: 'xxs', color: 'muted', as: 'span' }, ' sats')}</div></div></button>`
          })
          .join('')
      : `<p class="no-empty">${ss.text({ color: 'muted', as: 'span' }, nt('feed.noZaps'))}</p>`
  } else {
    const notes = tab === 'notes' ? noNotes.filter((n) => n.author.npub === npub) : noNotes.filter((n) => n.author.npub !== npub)
    body = notes.length
      ? notes.map((n) => noNoteRow(n)).join('') + ss.button({ label: nt('feed.loadMore'), variant: 'ghost' })
      : `<p class="no-empty">${ss.text({ color: 'muted', as: 'span' }, tab === 'notes' ? nt('feed.noNotes') : nt('feed.noFeed'))}</p>`
  }
  return bar + `<div class="no-list" style="gap:0">${body}</div>`
}

// SSNostrFeedNoteRow + content preview
function noNoteRow(n) {
  return `<button type="button" class="no-feed-row" data-note="${n.id}"><span class="no-author">${noAvatar(n.author, 32)}<span style="display:flex;flex-direction:column;min-width:0">${ss.text(
    { weight: 'medium', as: 'span' },
    ss.esc(n.author.name)
  )}${ss.text({ size: 'xxs', color: 'muted', type: 'mono', as: 'span' }, noShort(n.author.npub))}</span><span style="margin-left:auto">${ss.text(
    { size: 'xxs', color: 'muted', as: 'span' },
    noAgo(n.at)
  )}</span></span>${n.reply ? `<span>${ss.text({ size: 'xxs', color: 'muted', uppercase: true, as: 'span', className: 'no-reply-tag' }, nt('feed.replyTag'))}</span>` : ''}${ss.text(
    { size: 'md', style: 'white-space:pre-wrap' },
    ss.esc(n.content.replace(/^# /, ''))
  )}</button>`
}

// keys.tsx ShadedNostrKeyText: 4-char chunks alternate shade, 28 chars per line.
function noKey(value) {
  const lines = value.match(/.{1,28}/g) || []
  return `<p class="no-key">${lines.map((line) => (line.match(/.{1,4}/g) || []).map((c) => `<span>${c}</span>`).join('')).join('<br>')}</p>`
}

function noWords(words, editable) {
  return `<div class="no-words">${words
    .map((w, i) =>
      editable
        ? `<label class="no-word">${ss.text({ size: 'xs', color: 'muted', as: 'span' }, String(i + 1))}<input data-word="${i}" value="${ss.esc(w)}" autocomplete="off" autocapitalize="off"></label>`
        : `<span class="no-word">${ss.text({ size: 'xs', color: 'muted', as: 'span' }, String(i + 1))}${ss.text({ type: 'mono', as: 'span' }, w)}</span>`
    )
    .join('')}</div>`
}

function noQrModal(id, title, value) {
  return ss.modal(
    { id, fullOpacity: true, label: t('common.cancel') },
    ss.vstack({ itemsCenter: true, gap: 'lg', style: 'margin:auto 0' }, ss.text({ uppercase: true, center: true }, ss.esc(title)), ss.qr({ value, size: 240 }), ss.text({ size: 'xs', type: 'mono', center: true, color: 'muted', style: 'word-break:break-all' }, ss.esc(value)))
  )
}

function noConfirmModal(id, title, copy, action, actionId) {
  return ss.modal(
    { id, fullOpacity: true, label: t('common.cancel') },
    ss.vstack(
      { gap: 'md', itemsCenter: true, widthFull: true, style: 'margin:auto 0' },
      ss.vstack({ gap: 'sm', itemsCenter: true }, ss.text({ center: true, color: 'muted', uppercase: true }, ss.esc(title)), ss.text({ center: true, color: 'muted' }, ss.esc(copy))),
      ss.button({ label: action, variant: 'danger', id: actionId })
    )
  )
}

// One click handler for both the body and the overlay layer of a screen.
function noOn(body, handler) {
  const guarded = (e) => {
    // The overlay layer is shared by every kit screen; ignore clicks once we've left Nostr.
    if (!String(kitCurrent).startsWith('nostr-')) return
    handler(e)
  }
  body.onclick = guarded
  document.getElementById('kit-overlays').onclick = guarded
}

const noTitle = () => noState.profile.displayName || noMe.name
const NO_SRC = 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/nostr/'

// --- account/[npub]/settings.tsx -----------------------------------------------------

registerScreen('nostr-settings', {
  source: NO_SRC + 'account/[npub]/settings.tsx',
  title: noTitle,
  back: 'nostr-account',
  gear: false,
  render: () => {
    const chiclet = (label, icon, go) =>
      `<button type="button" class="no-chiclet" data-go="${go}"><span class="no-chiclet-tile"><span class="ss-glass is-outline"><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i></span>${ss.icon(icon, {
        size: 24
      })}</span>${ss.text({ size: 'xs', color: 'muted', uppercase: true, center: true, as: 'span' }, label)}</button>`
    return ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      `<div class="no-chiclets">${chiclet(nt('chat.title'), 'chatBubble', 'nostr-chat')}${chiclet(nt('contacts.title'), 'contacts', 'nostr-contacts')}${chiclet(nt('calendar.title'), 'calendar', 'nostr-calendar')}${chiclet(
        nt('files.title'),
        'files',
        'nostr-files'
      )}</div>`,
      ss.vstack(
        { gap: 'md', widthFull: true },
        ss.button({ label: nt('settings.profile'), variant: 'outline', go: 'nostr-profile' }),
        ss.button({ label: nt('settings.keys'), variant: 'outline', go: 'nostr-keys' }),
        ss.button({ label: nt('settings.relays'), variant: 'outline', go: 'nostr-relays' }),
        ss.button({ label: nt('settings.blossom'), variant: 'outline', go: 'nostr-blossom' }),
        ss.button({ label: nt('settings.zaps'), variant: 'outline', go: 'nostr-zap-settings' }),
        ss.button({ label: nt('settings.signer'), variant: 'outline', go: 'nostr-bunker' }),
        ss.button({ label: nt('settings.cache.title'), variant: 'outline', go: 'nostr-cache' }),
        ss.button({ label: nt('settings.deleteIdentity'), variant: 'danger', id: 'no-delete' })
      )
    )
  },
  overlays: () => noConfirmModal('no-delete-modal', nt('settings.deleteModalTitle'), nt('settings.deleteConfirm'), t('common.delete'), 'no-delete-confirm'),
  bind: (body) =>
    noOn(body, (e) => {
      if (e.target.closest('#no-delete')) ss.open('no-delete-modal')
      if (e.target.closest('#no-delete-confirm')) {
        ss.toast('Demo: identity kept', document.getElementById('view-kit'))
        go('nostr')
      }
    })
})

// --- chat/index.tsx ---------------------------------------------------------------

function noConversations() {
  return Object.entries(noState.chats)
    .map(([peer, msgs]) => ({ peer, last: msgs[msgs.length - 1] }))
    .sort((a, b) => b.last.at - a.last.at)
}

registerScreen('nostr-chat', {
  source: NO_SRC + 'account/[npub]/chat/index.tsx',
  title: () => noTitle(),
  back: noBack('nostr-chat', 'nostr-account'),
  render: () => {
    noRemember('nostr-chat')
    const tab = noState.chatTab
    const labels = [nt('chat.tabNip4'), nt('chat.tabNip17'), nt('chat.tabMarmot'), nt('chat.tabMesh')]
    let scene
    if (tab >= 2) {
      scene = `<div class="no-empty">${ss.text({ color: 'muted', as: 'span' }, nt('chat.comingSoon'))}</div>`
    } else {
      // NIP-04 holds the fixture threads; NIP-17 shows one so both tabs have content.
      const convos = noConversations().filter((c, i) => (tab === 0 ? true : i === 0))
      scene = ss.vstack(
        { gap: 'sm', style: 'padding-top:12px' },
        convos.length
          ? `<div>${convos
              .map(({ peer, last }) => {
                const p = noByNpub(peer)
                const unread = noState.unread[peer] || 0
                const meta = noPeerChatMeta(peer)
                const sessionTitle = meta && meta.sessionTitle ? meta.sessionTitle : ''
                return `<div class="no-peer-card"><button type="button" class="no-peer-head" data-peer="${peer}">${noAvatar(p, 44)}<span class="no-peer-content"><span class="ss-text s-sm w-medium">${ss.esc(noMask(p.name))}${
                  p.isAgent ? '<span class="no-agent-pill">Agent</span>' : ''
                }</span>${ss.text({ size: 'xs', color: 'muted', as: 'span' }, noMask(noShort(p.npub)))}${
                  sessionTitle ? ss.text({ size: 'xs', as: 'span' }, ss.esc(noMask(sessionTitle))) : ''
                }${ss.text({ size: 'sm', color: 'muted', as: 'span' }, ss.esc(noMask(last.text)))}</span><span class="no-peer-meta">${ss.text(
                  { size: 'xs', color: 'muted', as: 'span' },
                  noAgo(last.at)
                )}${unread ? `<span class="no-unread">${unread}</span>` : ''}</span></button></div>`
              })
              .join('')}</div>`
          : `<div class="no-empty">${ss.text({ color: 'muted', as: 'span' }, nt('chat.noConversations'))}</div>`,
        ss.button({ label: nt('chat.newMessage'), variant: 'secondary', go: 'nostr-chat-new' })
      )
    }
    return noTabs(labels, tab, 'chat-tab') + scene
  },
  bind: (body) =>
    noOn(body, (e) => {
      const tab = e.target.closest('[data-chat-tab]')
      if (tab) {
        noState.chatTab = +tab.dataset.chatTab
        openKitScreen('nostr-chat')
      }
      const peer = e.target.closest('[data-peer]')
      if (peer) {
        noState.peer = peer.dataset.peer
        go('nostr-chat-peer')
      }
    })
})

// --- chat/[peer].tsx (SSChatThread, SSChatSessionState, SSChatAgentReply) ----------

const noPrivacyOn = ss.isPrivacyOn
const noMask = ss.maskIfPrivate

function noTrimDecimal(value) {
  const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value)
  return String(rounded)
}

function noFormatAgentTokens(count) {
  if (count < 1000) return String(count)
  if (count < 1e6) return `${noTrimDecimal(count / 1000)}k`
  return `${noTrimDecimal(count / 1e6)}M`
}

function noFormatAgentPercent(ratio) {
  return `${Math.round(ratio * 1000) / 10}%`
}

function noFormatShortSats(amount, lowerBound = false) {
  if (noPrivacyOn()) return ss.PRIVACY_MASK
  const round = lowerBound ? Math.floor : Math.round
  const sats = Math.max(0, round(amount))
  const plus = lowerBound ? '+' : ''
  const unit = t('bitcoin.sats')
  if (sats < 1000) return `${sats}${plus} ${unit}`
  if (sats < 10000) {
    const scaled = round(sats / 100) / 10
    return `${Number.isInteger(scaled) ? scaled : scaled.toFixed(1)}k${plus} ${unit}`
  }
  const thousands = round(sats / 1000)
  if (thousands < 1000) return `${thousands}k${plus} ${unit}`
  const m = round(sats / 1e5) / 10
  return `${Number.isInteger(m) ? m : m.toFixed(1)}m${plus} ${unit}`
}

function noFormatAgentTokenUsage(tokens) {
  if (!tokens) return ''
  return [
    ['↑', tokens.input],
    ['↓', tokens.output],
    ['R', tokens.cacheRead],
    ['W', tokens.cacheWrite]
  ]
    .filter(([, count]) => count !== undefined)
    .map(([prefix, count]) => `${prefix}${noFormatAgentTokens(count)}`)
    .join(' ')
}

function noAgentReplyLabel(agent) {
  if (!agent) return ''
  const { agentModel, agentCost } = agent
  return [
    agentModel?.id,
    agentModel?.thinkingLevel,
    agentCost ? noFormatShortSats(agentCost.amount, agentCost.partial) : ''
  ]
    .filter(Boolean)
    .join(' · ')
}

function noPeerChatMeta(peer) {
  if (noState.chatMeta && noState.chatMeta[peer]) return noState.chatMeta[peer]
  const tMatch = (noState.chatThreads || []).find((th) => th.peer === peer && (th.title || th.agentState))
  if (tMatch) return { sessionTitle: tMatch.title || '', agentState: tMatch.agentState || null }
  return null
}

function noSessionStateSummary(state) {
  if (!state) return null
  const ratio = state.context && state.context.tokens !== undefined && state.context.window ? state.context.tokens / state.context.window : undefined
  const contextShare =
    ratio !== undefined
      ? nt('chat.agent.contextShare', { percent: noFormatAgentPercent(ratio), window: noFormatAgentTokens(state.context.window) })
      : ''
  const balance =
    state.balance && (state.balance.wallet !== undefined || state.balance.apiKeys !== undefined)
      ? (state.balance.wallet || 0) + (state.balance.apiKeys || 0)
      : undefined
  const line = [
    state.model?.id,
    state.thinkingLevel,
    contextShare,
    state.spent ? nt('chat.agent.spentShort', { amount: noFormatShortSats(state.spent.amount, state.spent.partial) }) : '',
    balance !== undefined ? nt('chat.agent.balanceShort', { amount: noFormatShortSats(balance) }) : ''
  ]
    .filter(Boolean)
    .join(' · ')
  const tone = ratio === undefined || ratio < 0.7 ? 'normal' : ratio < 0.9 ? 'warning' : 'error'
  const updated = state.updatedAt ? noAgo(state.updatedAt) + ' ago' : ''
  return {
    busy: state.busy === true,
    tone,
    line: line || nt('chat.agent.title'),
    lowBalance: state.balance?.low === true,
    stale: Boolean(state.updatedAt && noNow - state.updatedAt > 36e5),
    sharedModel: Boolean(state.sharedModel),
    updated
  }
}

function noSessionStateRows(state) {
  if (!state) return []
  const rows = []
  const add = (key, value) => {
    if (value) rows.push({ key, label: nt('chat.agent.rows.' + key), value })
  }
  if (state.model) add('model', `${state.model.name || state.model.id} (${state.model.provider})`)
  add('thinking', state.thinkingLevel)
  if (state.context && state.context.tokens !== undefined) {
    const used = noFormatAgentTokens(state.context.tokens)
    const ratio = state.context.window ? state.context.tokens / state.context.window : undefined
    const share = ratio !== undefined ? nt('chat.agent.contextShare', { percent: noFormatAgentPercent(ratio), window: noFormatAgentTokens(state.context.window) }) : ''
    let val = share ? `${used} (${share})` : used
    if (state.context.autoCompact) val += ' · ' + nt('chat.agent.autoCompact')
    add('context', val)
  }
  add('tokens', noFormatAgentTokenUsage(state.tokens))
  if (state.cacheHitRate !== undefined) add('cacheHit', noFormatAgentPercent(state.cacheHitRate))
  if (state.spent) {
    const amt = noPrivacyOn() ? ss.PRIVACY_MASK : `${state.spent.partial ? '≥ ' : ''}${Math.round(state.spent.amount).toLocaleString('en-US')} ${t('bitcoin.sats')}`
    add('spent', amt)
  }
  if (state.balance && (state.balance.wallet !== undefined || state.balance.apiKeys !== undefined)) {
    const total = (state.balance.wallet || 0) + (state.balance.apiKeys || 0)
    add('balance', noPrivacyOn() ? ss.PRIVACY_MASK : `${Math.round(total).toLocaleString('en-US')} ${t('bitcoin.sats')}`)
  }
  if (state.busy !== undefined) add('status', state.busy ? nt('chat.agent.working') : nt('chat.agent.idle'))
  if (state.updatedAt) add('updated', noAgo(state.updatedAt) + ' ago')
  return rows
}

function noSessionHeaderHtml(peer) {
  const peerName = noMask(noByNpub(peer).name)
  const meta = noPeerChatMeta(peer)
  const sessionTitle = meta && meta.sessionTitle ? noMask(meta.sessionTitle) : ''
  const summary = meta && meta.agentState ? noSessionStateSummary(meta.agentState) : null
  const cls = summary
    ? ['no-hdr-agent', summary.stale ? 'is-stale' : '', summary.tone === 'warning' ? 'is-warning' : summary.tone === 'error' ? 'is-error' : '']
        .filter(Boolean)
        .join(' ')
    : ''
  return (
    `<span class="no-hdr-peer">${ss.esc(peerName)}</span>` +
    (sessionTitle ? `<span class="no-hdr-session">${ss.esc(sessionTitle)}</span>` : '') +
    (summary
      ? `<button type="button" class="${cls}" id="no-agent-state-btn" aria-label="${ss.esc(nt('chat.agent.open'))}">${
          summary.busy ? '<span class="no-hdr-spin" aria-hidden="true"></span>' : ''
        }<span>${ss.esc(summary.line)}</span></button>`
      : '')
  )
}

function noShortInvoice(str) {
  if (!str || str.length <= 28) return str || ''
  return str.slice(0, 14) + '…' + str.slice(-14)
}

function noPaymentRequestCard(m, idx) {
  const req = m.paymentRequest
  if (!req) return ''
  const isLn = req.kind === 'lightning'
  const title = isLn ? nt('chat.invoice.title') : nt('chat.payment.bitcoinRequest')
  const badge = isLn ? ss.icon('lightning', { size: 14 }) : '<span class="no-btc-badge">₿</span>'
  const netBadge = req.network && req.network !== 'bitcoin' ? `<span class="no-net-badge">${ss.esc(req.network)}</span>` : ''
  const amtText = noPrivacyOn()
    ? ss.PRIVACY_MASK
    : req.amountSats > 0
      ? `${req.amountSats.toLocaleString('en-US')}`
      : nt('chat.invoice.anyAmount')
  const copyValue = req.invoice || req.address || ''
  const preview = noShortInvoice(copyValue)
  const statusNote = req.paid
    ? ss.text({ size: 'xs', style: 'color:var(--main-green)' }, 'Paid')
    : req.expiresInMinutes
      ? ss.text({ size: 'xxs', color: 'muted' }, nt('chat.payment.expires', { relative: `in ${req.expiresInMinutes}m` }))
      : ''
  return `<div class="no-pay-card">
    <div class="no-pay-head">
      <div class="no-pay-title">${badge}${ss.text({ size: 'xs', color: 'muted', uppercase: true, as: 'span' }, ss.esc(title))}</div>
      ${netBadge}
    </div>
    <div class="no-pay-amt"><span class="no-pay-amt-num">${ss.esc(amtText)}</span>${req.amountSats > 0 && !noPrivacyOn() ? ss.text({ size: 'xs', color: 'muted', as: 'span' }, t('bitcoin.sats')) : ''}</div>
    ${req.description || req.label ? ss.text({ size: 'xs' }, ss.esc(noMask(req.description || req.label))) : ''}
    ${preview ? ss.text({ size: 'xxs', color: 'muted', type: 'mono' }, ss.esc(noMask(preview))) : ''}
    ${statusNote}
    <div class="no-pay-btns">
      ${ss.button({
        label: req.paid ? 'Paid' : nt('chat.invoice.pay'),
        variant: req.paid ? 'outline' : 'secondary',
        disabled: Boolean(req.paid),
        data: { 'pay-msg': String(idx) }
      })}
      ${ss.clipboardCopy({ text: copyValue }, ss.button({ label: t('common.copy'), variant: 'outline' }))}
    </div>
  </div>`
}

function noSignRequestCard(m, idx) {
  const sr = m.signRequests
  if (!sr || !sr.items || !sr.items.length) return ''
  const count = sr.items.length
  const title = count === 1 ? noT('nip46.chat.title.one') : noT('nip46.chat.title.other', { count })
  const stateMap = {
    pending: noT('nip46.chat.statePending'),
    answered: noT('nip46.chat.signed'),
    rejected: noT('nip46.chat.rejected'),
    expired: noT('nip46.chat.stateExpired')
  }
  const stateText = stateMap[sr.state] || noT('nip46.chat.statePending')
  const stateColor = sr.state === 'answered' ? 'color:var(--main-green)' : sr.state === 'rejected' ? 'color:var(--error)' : ''
  const itemsHtml = sr.items
    .map((item, itemIdx) => {
      const key = `${idx}:${itemIdx}`
      const open = Boolean(noState.chatExpandedSign && noState.chatExpandedSign[key])
      const lines = (item.lines || [])
        .map((l) => ss.text({ size: 'xs', color: 'muted' }, ss.esc(`${l.label}: ${noMask(l.value)}`)))
        .join('')
      const raw = open
        ? `<div class="no-sign-raw">${ss.esc(item.method)}\n${(item.params || []).map((p) => ss.esc(p)).join('\n')}</div>`
        : ''
      return `<div class="no-sign-item">
        ${ss.text({ size: 'sm', weight: 'medium' }, ss.esc(item.title))}
        ${lines}
        <button type="button" class="no-sign-toggle" data-sign-toggle="${key}">${ss.esc(open ? noT('nip46.chat.hideDetails') : noT('nip46.chat.showDetails'))}</button>
        ${raw}
      </div>`
    })
    .join('')
  const approveLabel = count === 1 ? noT('nip46.chat.approve.one') : noT('nip46.chat.approve.other', { count })
  const actionsHtml =
    sr.state === 'pending'
      ? `<div class="no-pay-btns">
          ${ss.button({ label: approveLabel, variant: 'secondary', data: { 'sign-approve': String(idx) } })}
          ${ss.button({ label: noT('nip46.approval.reject'), variant: 'outline', data: { 'sign-reject': String(idx) } })}
        </div>`
      : ''
  return `<div class="no-sign-card${sr.highRisk ? ' is-high-risk' : ''}">
    <div class="no-pay-head">
      ${ss.text({ size: 'xs', color: 'muted', uppercase: true, as: 'span' }, ss.esc(title))}
      ${ss.text({ size: 'xxs', color: 'muted', as: 'span', style: stateColor }, ss.esc(stateText))}
    </div>
    ${ss.text({ size: 'xs', color: 'muted' }, ss.esc(noT('nip46.chat.signer', { name: noMask(noTitle()) })))}
    ${itemsHtml}
    ${actionsHtml}
  </div>`
}

function noMessage(m, idx) {
  const author = noByNpub(m.from)
  const own = m.from === noMe.npub
  const agentLabel = !own && m.agent ? noAgentReplyLabel(m.agent) : ''
  return `<div class="no-msg${own ? ' is-own' : ''}"><button type="button" class="no-msg-author no-link" style="text-decoration:none" data-author="${m.from}">${noAvatar(author, 24)}${ss.text(
    { weight: 'medium', as: 'span' },
    ss.esc(noMask(own ? noTitle() : author.name))
  )}${ss.text({ size: 'xxs', color: 'muted', type: 'mono', as: 'span' }, noMask(noShort(author.npub, 'xs')))}</button><div class="no-msg-body">${ss.text({ style: 'white-space:pre-wrap' }, ss.esc(noMask(m.text)))}${noSignRequestCard(m, idx)}${noPaymentRequestCard(m, idx)}${ss.text(
    { size: 'xxs', color: 'muted' },
    noDate(m.at) + (m.failed ? ' · ' + nt('chat.status.failed') : '')
  )}${agentLabel ? `<div class="no-agent-reply">${ss.esc(agentLabel)}</div>` : ''}</div></div>`
}

function noActiveAgentPeer() {
  return noContacts.find(({ npub, isAgent }) =>
    isAgent && noState.chatMeta[npub]?.agentState && noState.chats[npub]?.length
  )?.npub
}

function noEnsureAgentSession() {
  const peer = noActiveAgentPeer()
  if (peer) {
    noState.peer = peer
    return
  }
  let thread = (noState.chatThreads || []).find((th) => th.agentState && th.messages && th.messages.length)
  if (!thread) {
    let agent = noContacts.find((c) => c.isAgent)
    if (!agent) {
      agent = noPerson('pi', {
        nip05: 'pi@agent.example',
        lud16: 'pi@getalby.com',
        about: 'Autonomous coding & bitcoin signing agent over NIP-17.',
        isAgent: true
      })
      noContacts.push(agent)
    }
    const built = noBuildAgentThreads(noMe, [agent])
    thread = built.find((th) => th.agentState && th.messages && th.messages.length) || built[0]
    if (thread) {
      noState.chatThreads = [thread, ...(noState.chatThreads || [])]
    }
  }
  if (!thread) return
  noState.peer = thread.peer
  if (!noState.chats[thread.peer] || !noState.chats[thread.peer].length) {
    noState.chats[thread.peer] = thread.messages
  }
  noState.chatMeta[thread.peer] = {
    sessionTitle: thread.title || '',
    agentState: thread.agentState || null
  }
}

const NO_CHAT_SCREENS = ['nostr-chat-peer', 'nostr-chat-agent']

registerScreen('nostr-chat-agent', {
  source: NO_SRC + 'account/[npub]/chat/[peer].tsx',
  title: () => {
    noEnsureAgentSession()
    return noByNpub(noState.peer).name
  },
  back: noBack('nostr-chat-agent', 'nostr-chat'),
  render: () => {
    noRemember('nostr-chat-agent')
    noEnsureAgentSession()
    return kitScreens['nostr-chat-peer'].render()
  },
  overlays: () => {
    noEnsureAgentSession()
    return kitScreens['nostr-chat-peer'].overlays()
  },
  bind: (body) => {
    noEnsureAgentSession()
    kitScreens['nostr-chat-peer'].bind(body)
  }
})

registerScreen('nostr-chat-peer', {
  source: NO_SRC + 'account/[npub]/chat/[peer].tsx',
  title: () => noByNpub(noState.peer).name,
  back: noBack('nostr-chat-peer', 'nostr-chat'),
  render: () => {
    noRemember('nostr-chat-peer')
    noState.unread[noState.peer] = 0
    const msgs = noState.chats[noState.peer] || []
    return `<div class="no-thread"><div class="no-messages" id="no-messages">${
      msgs.length ? msgs.map((m, idx) => noMessage(m, idx)).join('') : `<div class="no-empty">${ss.text({ color: 'muted', as: 'span' }, nt('chat.noMessages'))}</div>`
    }</div><div class="no-composer-wrap"><div class="no-composer"><button type="button" class="no-add-btn" id="no-chat-add" aria-label="${ss.esc(nt('chat.request.openMenu'))}">${ss.icon('plus', { size: 16 })}</button><textarea id="no-chat-input" maxlength="500" placeholder="${ss.esc(nt('chat.messagePlaceholder'))}"></textarea>${ss.button({
      label: nt('chat.send'),
      id: 'no-chat-send',
      disabled: true
    })}</div></div></div>`
  },
  overlays: () => {
    const meta = noPeerChatMeta(noState.peer)
    let html = ''
    if (meta && meta.agentState) {
      const summary = noSessionStateSummary(meta.agentState)
      const rows = noSessionStateRows(meta.agentState)
      html += ss.modal(
        { id: 'no-agent-state-modal', title: nt('chat.agent.title'), label: t('common.close') },
        `<div class="no-sheet-scroll">${ss.vstack(
          { gap: 'sm', widthFull: true },
          `<div>${rows
            .map(
              (r) =>
                `<div class="no-detail-row">${ss.text({ size: 'xs', color: 'muted', as: 'span' }, ss.esc(r.label))}${ss.text(
                  { size: 'xs', as: 'span' },
                  ss.esc(r.value)
                )}</div>`
            )
            .join('')}</div>`,
          summary.stale ? ss.text({ size: 'xs', color: 'muted' }, ss.esc(nt('chat.agent.stale', { updated: summary.updated }))) : '',
          summary.sharedModel ? ss.text({ size: 'xs', color: 'muted' }, ss.esc(nt('chat.agent.sharedModel'))) : '',
          summary.lowBalance ? ss.text({ size: 'xs', className: 'no-warn-text' }, ss.esc(nt('chat.agent.lowBalance'))) : '',
          ss.text({ size: 'xs', color: 'muted' }, ss.esc(nt('chat.agent.reportedByAgent')))
        )}</div>`
      )
    }
    const optRow = (type, label, subtitle) =>
      `<button type="button" class="no-opt-row" data-req-type="${type}">${ss.text({ weight: 'medium', as: 'span' }, ss.esc(label))}${
        subtitle ? ss.text({ size: 'xs', color: 'muted', as: 'span' }, ss.esc(subtitle)) : ''
      }</button>`
    html += ss.bottomSheet(
      { id: 'no-chat-request-sheet', title: nt('chat.request.title'), height: '65%' },
      `<div class="no-sheet-scroll">${ss.vstack(
        { gap: 'md', widthFull: true },
        ss.vstack(
          { gap: 'xs', widthFull: true },
          ss.text({ size: 'xs', color: 'muted', uppercase: true }, ss.esc(nt('chat.request.sectionPayments'))),
          optRow('lightning', nt('chat.request.lightning'), 'Request a Lightning invoice payment'),
          optRow('bitcoin', nt('chat.request.bitcoin'), 'Share an on-chain payment request'),
          optRow('ark', nt('chat.request.ark'), 'Request an Ark VTXO payment'),
          optRow('ecash', nt('chat.request.ecash'), 'Request Cashu ecash tokens')
        ),
        ss.vstack(
          { gap: 'xs', widthFull: true },
          ss.text({ size: 'xs', color: 'muted', uppercase: true }, ss.esc(nt('chat.request.sectionSigning'))),
          optRow('psbt', nt('chat.request.psbt'), nt('chat.request.psbtSubtitle')),
          optRow('nostr-sign', nt('chat.request.nostrSignature'), nt('chat.request.nostrSignatureSubtitle'))
        )
      )}</div>`
    )
    return html
  },
  bind: (body) => {
    const titleEl = document.getElementById('kit-title')
    if (titleEl) {
      titleEl.innerHTML = noSessionHeaderHtml(noState.peer)
      const stateBtn = titleEl.querySelector('#no-agent-state-btn')
      if (stateBtn) stateBtn.onclick = () => ss.open('no-agent-state-modal')
    }
    const list = body.querySelector('#no-messages')
    list.scrollTop = list.scrollHeight
    const input = body.querySelector('#no-chat-input')
    const send = body.querySelector('#no-chat-send')
    input.addEventListener('input', () => (send.disabled = !input.value.trim()))
    noOn(body, (e) => {
      const author = e.target.closest('[data-author]')
      if (author && author.dataset.author !== noMe.npub) {
        noState.contact = author.dataset.author
        go('nostr-contact')
      }
      if (e.target.closest('#no-chat-add')) {
        return ss.open('no-chat-request-sheet')
      }
      const reqBtn = e.target.closest('[data-req-type]')
      if (reqBtn) {
        const type = reqBtn.dataset.reqType
        const peer = noState.peer
        const listArr = (noState.chats[peer] = noState.chats[peer] || [])
        if (type === 'lightning' || type === 'ark' || type === 'ecash') {
          listArr.push({
            from: noMe.npub,
            text: `Sent a ${type} payment request.`,
            at: Date.now(),
            paymentRequest: {
              kind: 'lightning',
              amountSats: 21000,
              description: type === 'lightning' ? 'Lightning payment request' : `${type.toUpperCase()} payment request`,
              invoice: 'lnbc210u1pj9demo0studio0request0satsigner0nip170q8w4e6r8t0y2u4i6o8p0a2s4d6f8g0h2j4k6l8',
              network: 'bitcoin',
              expiresInMinutes: 60
            }
          })
        } else if (type === 'bitcoin') {
          listArr.push({
            from: noMe.npub,
            text: 'Sent a Bitcoin payment request.',
            at: Date.now(),
            paymentRequest: {
              kind: 'bitcoin',
              amountSats: 100000,
              label: 'Settlement address',
              address: 'bc1q9v8x2m4k7p5r3t6w8y0z2a4c6e8g0j2l4n6q8s',
              network: 'bitcoin'
            }
          })
        } else if (type === 'nostr-sign') {
          listArr.push({
            from: noMe.npub,
            text: 'Sent a Nostr signature request.',
            at: Date.now(),
            signRequests: {
              label: 'Sign Nostr event',
              highRisk: false,
              state: 'pending',
              items: [
                {
                  id: 'sr-custom-' + Date.now(),
                  method: 'sign_event',
                  title: 'Public note (kind 1)',
                  lines: [{ label: 'Content', value: 'Signed from SatSigner Studio chat.' }],
                  params: ['{"kind":1,"tags":[],"content":"Signed from SatSigner Studio chat."}']
                }
              ]
            }
          })
        } else {
          listArr.push({
            from: noMe.npub,
            text: 'Shared draft PSBT (1 input, 2 outputs, 2 sat/vB).',
            at: Date.now()
          })
        }
        return openKitScreen(kitCurrent)
      }
      const payBtn = e.target.closest('[data-pay-msg]')
      if (payBtn && !payBtn.disabled) {
        const msg = (noState.chats[noState.peer] || [])[+payBtn.dataset.payMsg]
        if (msg && msg.paymentRequest && !msg.paymentRequest.paid) {
          msg.paymentRequest.paid = true
          const meta = noPeerChatMeta(noState.peer)
          if (meta && meta.agentState && meta.agentState.balance && msg.paymentRequest.amountSats) {
            meta.agentState.balance = {
              ...meta.agentState.balance,
              apiKeys: (meta.agentState.balance.apiKeys || 0) + msg.paymentRequest.amountSats
            }
          }
          ss.toast(`⚡ Paid ${(msg.paymentRequest.amountSats || 0).toLocaleString('en-US')} sats (demo)`, document.getElementById('view-kit'))
          return openKitScreen(kitCurrent)
        }
      }
      const signToggle = e.target.closest('[data-sign-toggle]')
      if (signToggle) {
        noState.chatExpandedSign = noState.chatExpandedSign || {}
        const k = signToggle.dataset.signToggle
        noState.chatExpandedSign[k] = !noState.chatExpandedSign[k]
        return openKitScreen(kitCurrent)
      }
      const signApprove = e.target.closest('[data-sign-approve]')
      if (signApprove) {
        const msg = (noState.chats[noState.peer] || [])[+signApprove.dataset.signApprove]
        if (msg && msg.signRequests) {
          msg.signRequests.state = 'answered'
          ss.toast(noT('nip46.chat.signed'), document.getElementById('view-kit'))
          return openKitScreen(kitCurrent)
        }
      }
      const signReject = e.target.closest('[data-sign-reject]')
      if (signReject) {
        const msg = (noState.chats[noState.peer] || [])[+signReject.dataset.signReject]
        if (msg && msg.signRequests) {
          msg.signRequests.state = 'rejected'
          ss.toast(noT('nip46.chat.rejected'), document.getElementById('view-kit'))
          return openKitScreen(kitCurrent)
        }
      }
      if (e.target.closest('#no-chat-send') && input.value.trim()) {
        const peer = noState.peer
        ;(noState.chats[peer] = noState.chats[peer] || []).push({ from: noMe.npub, text: input.value.trim(), at: Date.now() })
        openKitScreen(kitCurrent)
        // A fixture reply so the thread feels alive.
        const generation = noPersonaGeneration()
        setTimeout(() => {
          if (generation !== noPersonaGeneration() || !noState.chats[peer]) return
          const meta = noPeerChatMeta(peer)
          const agent =
            meta && meta.agentState && meta.agentState.model
              ? {
                  agentModel: { ...meta.agentState.model, thinkingLevel: meta.agentState.thinkingLevel || 'medium' },
                  agentCost: { amount: 12, partial: false, requests: 1, durationMs: 1400 }
                }
              : undefined
          if (meta && meta.agentState && meta.agentState.spent) {
            meta.agentState.spent = { ...meta.agentState.spent, amount: meta.agentState.spent.amount + 12 }
          }
          noState.chats[peer].push({ from: peer, text: 'Got it (demo reply).', at: Date.now(), ...(agent ? { agent } : {}) })
          if (NO_CHAT_SCREENS.includes(kitCurrent) && noState.peer === peer) openKitScreen(kitCurrent)
        }, 1400)
      }
    })
  }
})

// --- chat/new.tsx and send.tsx share a "pick someone" layout ----------------------

function noPicker(id, placeholder, buttonLabel, list) {
  return ss.vstack(
    { gap: 'md' },
    ss.vstack(
      { gap: 'sm' },
      ss.textInput({ placeholder, align: 'left', name: 'no-npub', className: 'no-picker-input' }),
      `<p class="ss-input-note is-error" id="${id}-error" hidden></p>`,
      ss.button({ label: buttonLabel, id: id + '-go', disabled: true })
    ),
    `<div class="no-list" id="${id}-list">${list.map((c) => noCard(c, `data-pick="${c.npub}"`)).join('')}</div>`
  )
}

function noBindPicker(body, id, errorKey, onPick) {
  const input = body.querySelector('[name="no-npub"]')
  const go = body.querySelector('#' + id + '-go')
  const error = body.querySelector('#' + id + '-error')
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase()
    go.disabled = !q
    error.hidden = true
    body.querySelectorAll('[data-pick]').forEach((row) => {
      const c = noByNpub(row.dataset.pick)
      row.hidden = q && !(c.name.toLowerCase().includes(q) || c.npub.includes(q))
    })
  })
  noOn(body, (e) => {
    const pick = e.target.closest('[data-pick]')
    if (pick) onPick(pick.dataset.pick)
    if (e.target.closest('#' + id + '-go')) {
      const v = input.value.trim()
      const byName = noContacts.find((c) => c.name.toLowerCase() === v.toLowerCase())
      if (byName) return onPick(byName.npub)
      if (/^npub1[0-9a-z]{50,}$/.test(v)) return onPick(v)
      error.textContent = noT(errorKey)
      error.hidden = false
    }
  })
}

registerScreen('nostr-chat-new', {
  source: NO_SRC + 'account/[npub]/chat/new.tsx',
  title: () => nt('chat.newMessage'),
  back: 'nostr-chat',
  render: () => noPicker('no-new', nt('chat.npubPlaceholder'), nt('chat.startChat'), noContacts),
  bind: (body) =>
    noBindPicker(body, 'no-new', 'nostrIdentity.chat.invalidNpub', (npub) => {
      if (!noContacts.some((c) => c.npub === npub)) noContacts.push({ ...noPerson('npub ' + npub.slice(5, 9)), npub })
      noState.peer = npub
      go('nostr-chat-peer')
    })
})

registerScreen('nostr-send', {
  source: NO_SRC + 'account/[npub]/send.tsx',
  title: () => nt('account.followingTitle'),
  back: 'nostr-account',
  render: () => noPicker('no-send', nt('send.npubPlaceholder'), nt('send.send'), noContacts),
  bind: (body) =>
    noBindPicker(body, 'no-send', 'nostrIdentity.send.invalidNpub', (npub) => {
      noState.contact = npub
      go('nostr-contact')
    })
})

// --- contacts.tsx --------------------------------------------------------------------

registerScreen('nostr-contacts', {
  source: NO_SRC + 'account/[npub]/contacts.tsx',
  title: () => nt('contacts.title'),
  back: noBack('nostr-contacts', 'nostr-settings'),
  render: () => {
    noRemember('nostr-contacts')
    return ss.vstack(
      { gap: 'md' },
      ss.textInput({ placeholder: nt('contacts.searchPlaceholder'), align: 'left', name: 'no-search' }),
      `<div class="no-list">${noContacts.map((c) => noCard(c, `data-contact="${c.npub}"`)).join('')}</div>`,
      `<p class="no-empty" id="no-contacts-none" hidden>${ss.text({ color: 'muted', as: 'span' }, nt('chat.noMatchingContacts'))}</p>`,
      ss.button({ label: nt('contacts.publishToOtherRelays'), variant: 'outline', id: 'no-publish' })
    )
  },
  bind: (body) => {
    const input = body.querySelector('[name="no-search"]')
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase()
      let shown = 0
      body.querySelectorAll('[data-contact]').forEach((row) => {
        const c = noByNpub(row.dataset.contact)
        row.hidden = q && !(c.name.toLowerCase().includes(q) || c.npub.includes(q))
        if (!row.hidden) shown++
      })
      body.querySelector('#no-contacts-none').hidden = shown > 0
    })
    noOn(body, (e) => {
      const row = e.target.closest('[data-contact]')
      if (row) {
        noState.contact = row.dataset.contact
        go('nostr-contact')
      }
      const pub = e.target.closest('#no-publish')
      if (pub && !pub.disabled) {
        pub.disabled = true
        pub.innerHTML = '<span class="ss-spinner"></span>'
        setTimeout(() => {
          ss.toast(nt('contacts.publishSuccess', { count: noContacts.length, relays: 4 }), document.getElementById('view-kit'))
          openKitScreen('nostr-contacts')
        }, 900)
      }
    })
  }
})

// --- contact/[targetNpub].tsx ----------------------------------------------------------

registerScreen('nostr-contact', {
  source: NO_SRC + 'account/[npub]/contact/[targetNpub].tsx',
  title: () => nt('contact.title'),
  back: noBack('nostr-contact', 'nostr-contacts'),
  render: () => {
    noRemember('nostr-contact')
    const c = noByNpub(noState.contact)
    return `<div class="no-flush">${noHero(c)}<div class="no-pad">${ss.vstack(
      { gap: 'md' },
      ss.hstack(
        { gap: 'sm' },
        c.lud16 ? ss.button({ label: `${nt('note.zap')} 21 sats`, variant: 'elevated', id: 'no-zap', style: 'flex:1' }) : '',
        ss.button({ label: nt('contact.more'), variant: 'elevated', id: 'no-more', style: 'flex:1' })
      ),
      c.lud16 ? '' : ss.text({ size: 'xs', color: 'muted', center: true }, nt('note.zapEndpointNotFound')),
      `<div>${noFeed(c.npub)}</div>`
    )}</div></div>`
  },
  overlays: () => {
    const c = noByNpub(noState.contact)
    const opts = [
      ['npub', nt('contact.qrNpub'), c.npub],
      ['nprofile', nt('contact.qrNprofile'), noBech('nprofile', c.name).slice(0, 70)],
      c.lud16 ? ['lud16', nt('contact.qrLightningAddress'), c.lud16] : null
    ].filter(Boolean)
    return ss.modal(
      { id: 'no-profile-qr', fullOpacity: true, label: t('common.close') },
      ss.vstack(
        { itemsCenter: true, gap: 'lg', widthFull: true, style: 'margin:auto 0' },
        ss.text({ uppercase: true, center: true }, ss.esc(nt('contact.qrTitleNamed', { name: c.name }))),
        noTabs(opts.map((o) => o[1]), 0, 'qr-tab').replace('class="no-tabs"', 'class="no-tabs" style="width:100%"'),
        `<div id="no-qr-slot">${ss.qr({ value: opts[0][2], size: 220 })}</div>`,
        ss.text({ size: 'xs', type: 'mono', color: 'muted', center: true, id: 'no-qr-value', style: 'word-break:break-all' }, ss.esc(opts[0][2]))
      )
    )
  },
  bind: (body) => {
    const c = noByNpub(noState.contact)
    const opts = [c.npub, noBech('nprofile', c.name).slice(0, 70), c.lud16].filter(Boolean)
    noOn(body, (e) => {
      if (e.target.closest('#no-more')) ss.open('no-profile-qr')
      const qt = e.target.closest('[data-qr-tab]')
      if (qt) {
        document.querySelectorAll('[data-qr-tab]').forEach((b) => b.classList.toggle('is-on', b === qt))
        document.getElementById('no-qr-slot').innerHTML = ss.qr({ value: opts[+qt.dataset.qrTab], size: 220 })
        document.getElementById('no-qr-value').textContent = opts[+qt.dataset.qrTab]
      }
      const zap = e.target.closest('#no-zap')
      if (zap && !zap.disabled) {
        zap.disabled = true
        zap.querySelector('.ss-button-label').textContent = nt('note.zapSending')
        setTimeout(() => {
          noZaps.unshift({ id: 'z' + Date.now(), from: noMe, to: c, sats: 21, at: noNow, comment: '', incoming: false })
          ss.toast('⚡ 21 sats (demo)', document.getElementById('view-kit'))
          openKitScreen('nostr-contact')
        }, 900)
      }
      noFeedClicks(e, 'nostr-contact')
    })
  }
})

// Shared feed interactions (tabs, notes, zaps, authors).
function noFeedClicks(e, screen) {
  const tab = e.target.closest('[data-feed-tab]')
  if (tab) {
    noState.feedTab = ['zaps', 'notes', 'feed'][+tab.dataset.feedTab]
    openKitScreen(screen)
  }
  const note = e.target.closest('[data-note]')
  if (note) {
    noState.note = note.dataset.note
    go('nostr-note')
  }
  const zap = e.target.closest('[data-zap]')
  if (zap) {
    noState.zap = zap.dataset.zap
    go('nostr-zap')
  }
}

// --- calendar.tsx ---------------------------------------------------------------------

registerScreen('nostr-calendar', {
  source: NO_SRC + 'account/[npub]/calendar.tsx',
  title: () => nt('calendar.title'),
  back: 'nostr-settings',
  render: () =>
    `<div>${noCalendar
      .sort((a, b) => a.start - b.start)
      .map(
        (ev) =>
          `<div class="no-row"><div class="no-grow">${ss.text({}, ss.esc(ev.title))}${ss.text({ size: 'xs', color: 'muted' }, noDay(ev.start) + (ev.end ? ' → ' + noDay(ev.end) : ''))}${
            ev.location ? ss.text({ size: 'xs', color: 'muted' }, ss.esc(ev.location)) : ''
          }</div></div>`
      )
      .join('')}</div>`
})

// --- files.tsx + files/[sha256].tsx -----------------------------------------------------

registerScreen('nostr-files', {
  source: NO_SRC + 'account/[npub]/files.tsx',
  title: () => nt('files.title'),
  back: 'nostr-settings',
  render: () => {
    const cats = ['all', ...['image', 'document', 'video', 'audio', 'other'].filter((c) => noFiles.some((f) => f.category === c))]
    const f = noState.fileFilter
    const files = noFiles.filter((x) => f === 'all' || x.category === f)
    return ss.vstack(
      { gap: 'md' },
      `<div class="no-chips">${cats.map((c) => `<button type="button" class="no-chip${c === f ? ' is-on' : ''}" data-filter="${c}">${c === 'all' ? nt('files.filter.all') : nt('files.category.' + c)}</button>`).join('')}</div>`,
      `<div>${files
        .map(
          (x) =>
            `<button type="button" class="no-row" data-file="${x.sha256}"><span class="no-file-badge">${ss.text({ size: 'xs', color: 'muted', as: 'span' }, x.ext)}</span><span class="no-grow" style="display:flex;flex-direction:column">${ss.text(
              { as: 'span' },
              ss.esc(x.name)
            )}${ss.text({ size: 'xs', color: 'muted', as: 'span' }, noSize(x.size) + '  ·  ' + noDay(x.at))}</span></button>`
        )
        .join('')}</div>`,
      ss.text({ size: 'xs', color: 'muted', center: true }, noState.blossom[0] ? noState.blossom[0].replace(/^https?:\/\//, '') : nt('blossom.noServersFound'))
    )
  },
  bind: (body) =>
    noOn(body, (e) => {
      const chip = e.target.closest('[data-filter]')
      if (chip) {
        noState.fileFilter = chip.dataset.filter
        openKitScreen('nostr-files')
      }
      const file = e.target.closest('[data-file]')
      if (file) {
        noState.file = file.dataset.file
        go('nostr-file')
      }
    })
})

registerScreen('nostr-file', {
  source: NO_SRC + 'account/[npub]/files/[sha256].tsx',
  title: () => nt('files.detail.title'),
  back: 'nostr-files',
  render: () => {
    const f = noFiles.find((x) => x.sha256 === noState.file) || noFiles[0]
    const url = noPrimaryBlossom() + '/' + f.sha256 + '.' + f.ext
    return ss.vstack(
      { gap: 'lg' },
      f.category === 'image' ? `<div class="no-preview">${ss.icon('files', { size: 40 })}</div>` : '',
      ss.vstack(
        { gap: 'sm', className: 'no-break' },
        ss.text({ size: 'lg', type: 'mono' }, ss.esc(f.name)),
        ss.detailsList({
          columns: 1,
          copyToClipboard: true,
          gap: 16,
          uppercase: true,
          variant: 'mono',
          items: [
            [nt('files.detail.name'), f.name],
            [nt('files.detail.extension'), f.ext],
            [nt('files.detail.mime'), f.mime],
            [nt('files.detail.category'), nt('files.category.' + f.category)],
            [nt('files.detail.size'), noSize(f.size)],
            [nt('files.detail.uploaded'), noDay(f.at)],
            [nt('files.detail.sha256'), f.sha256],
            [nt('files.detail.url'), url]
          ]
        })
      )
    )
  }
})

// --- keys.tsx --------------------------------------------------------------------------

const noReveal = { nsec: false, seed: false }

registerScreen('nostr-keys', {
  source: NO_SRC + 'account/[npub]/keys.tsx',
  title: () => nt('keys.title'),
  back: 'nostr-settings',
  render: () => {
    const mask = (what) =>
      `<button type="button" class="no-mask" data-reveal="${what}">${ss.text({ size: 'xl', type: 'mono', center: true, as: 'span' }, '••••••••••••••••')}${ss.icon('eyeOff', { size: 18 })}</button>`
    return ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      ss.vstack(
        { gap: 'sm' },
        ss.hstack({ gap: 'xs', style: 'justify-content:center' }, `<i class="no-dot" style="background:${noColorOf(noMe.npub)}"></i>`, ss.text({ center: true }, nt('keys.npub'))),
        noKey(noMe.npub),
        ss.hstack({ gap: 'sm', className: 'no-eq' }, ss.clipboardCopy({ text: noMe.npub }, ss.button({ label: t('common.copy'), variant: 'outline' })), ss.button({ label: t('common.showQR'), variant: 'outline', data: { qr: 'npub' } }))
      ),
      ss.vstack(
        { gap: 'sm' },
        ss.text({ center: true }, nt('keys.nsec')),
        noReveal.nsec
          ? noKey(noMe.nsec) +
              ss.hstack(
                { gap: 'sm', className: 'no-eq' },
                ss.clipboardCopy({ text: noMe.nsec }, ss.button({ label: t('common.copy'), variant: 'outline' })),
                ss.button({ label: t('common.showQR'), variant: 'outline', data: { qr: 'nsec' } }),
                ss.button({ label: t('common.hide'), variant: 'outline', data: { hide: 'nsec' } })
              )
          : mask('nsec')
      ),
      ss.vstack(
        { gap: 'sm' },
        ss.text({ center: true }, nt('keys.seedWords')),
        noReveal.seed
          ? noWords(noMe.mnemonic.split(' ')) +
              ss.hstack(
                { gap: 'sm', className: 'no-eq' },
                ss.clipboardCopy({ text: noMe.mnemonic }, ss.button({ label: t('common.copy'), variant: 'outline' })),
                ss.button({ label: t('account.seed.seedqr.title'), variant: 'outline', data: { qr: 'seed' } }),
                ss.button({ label: t('common.hide'), variant: 'outline', data: { hide: 'seed' } })
              )
          : mask('seed')
      ),
      ss.button({ label: t('common.back'), variant: 'ghost', go: 'nostr-settings' })
    )
  },
  overlays: () =>
    noQrModal('no-qr-npub', nt('keys.npub'), noMe.npub) +
    noQrModal('no-qr-nsec', nt('keys.nsec'), noMe.nsec) +
    noQrModal('no-qr-seed', t('account.seed.seedqr.title'), noMe.mnemonic.split(' ').map((w, i) => String(i * 83 + 17).padStart(4, '0')).join('')),
  bind: (body) =>
    noOn(body, (e) => {
      const r = e.target.closest('[data-reveal]')
      if (r) {
        noReveal[r.dataset.reveal] = true
        openKitScreen('nostr-keys')
      }
      const h = e.target.closest('[data-hide]')
      if (h) {
        noReveal[h.dataset.hide] = false
        openKitScreen('nostr-keys')
      }
      const q = e.target.closest('[data-qr]')
      if (q) ss.open('no-qr-' + q.dataset.qr)
    })
})

// --- note.tsx --------------------------------------------------------------------------

const noNoteUi = { formatted: true, meta: false, json: false, sort: 'date' }

registerScreen('nostr-note', {
  source: NO_SRC + 'account/[npub]/note.tsx',
  title: () => nt('note.title'),
  back: noBack('nostr-note', 'nostr-account'),
  render: () => {
    noRemember('nostr-note')
    const n = noNotes.find((x) => x.id === noState.note) || noNotes[0]
    const nevent = noBech('nevent', n.id).slice(0, 68)
    const noteId = noBech('note', n.id)
    const hex = demoTxid('note' + n.id)
    const markdown = n.kind === 30023
    const zaps = noZaps.filter((z) => z.note === n.id).sort((a, b) => (noNoteUi.sort === 'date' ? b.at - a.at : b.sats - a.sats))
    const json = JSON.stringify({ id: hex, pubkey: demoTxid('pk' + n.author.name), created_at: Math.round(n.at / 1000), kind: n.kind, tags: n.reply ? [['e', demoTxid('parent')], ['p', demoTxid('pk' + noMe.name)]] : [], content: n.content, sig: demoTxid('sig' + n.id) + demoTxid('sig2' + n.id) }, null, 2)
    const icon = (name, key, map) => ss.iconButton({ label: name, className: map && map[n.id] ? 'is-on' : '', data: { act: key } }, ss.icon(name, { width: 18, height: 17 }))
    const content = markdown && noNoteUi.formatted ? n.content.replace(/^# (.*)$/m, '<strong style="font-size:20px">$1</strong>') : ss.esc(n.content)
    return ss.vstack(
      { gap: 'md', style: 'padding-bottom:24px' },
      `<button type="button" class="no-author no-link" style="text-decoration:none" data-author="${n.author.npub}">${noAvatar(n.author, 44)}<span style="display:flex;flex-direction:column;align-items:flex-start">${ss.text(
        { size: 'md', weight: 'medium', as: 'span' },
        ss.esc(n.author.name)
      )}${ss.text({ size: 'xs', type: 'mono', color: 'muted', as: 'span' }, noShort(n.author.npub))}${
        n.author.nip05 ? `<span style="display:flex;align-items:center;gap:4px">${ss.text({ size: 'xs', color: 'muted', as: 'span' }, ss.esc(n.author.nip05))}${ss.icon('checkCircleThin', { size: 12 })}</span>` : ''
      }</span></button>`,
      markdown
        ? `<div class="no-toggle-row"><button type="button" class="${noNoteUi.formatted ? '' : 'is-on'}" data-fmt="0">${nt('note.plainText')}</button><button type="button" class="${noNoteUi.formatted ? 'is-on' : ''}" data-fmt="1">${nt(
            'note.formattedMarkdown'
          )}</button></div>`
        : '',
      `<div class="no-note-card">${n.reply ? ss.text({ size: 'xxs', color: 'muted', uppercase: true, as: 'span', className: 'no-reply-tag' }, nt('feed.replyTag')) : ''}${ss.text({ size: 'md' }, content)}${ss.text(
        { size: 'xxs', color: 'muted', style: 'margin-top:8px' },
        noDay(n.at)
      )}</div>`,
      `<div class="no-actions">${icon('qR', 'qr')}${icon('repost', 'repost', noState.reposted)}${icon('heart', 'like', noState.liked)}${icon('bookmark', 'bookmark', noState.bookmarked)}</div>`,
      ss.vstack(
        { gap: 'xxs' },
        `<button type="button" class="no-meta-toggle" data-toggle="meta">${ss.text({ size: 'xs', color: 'muted', uppercase: true, as: 'span' }, nt('note.metadata'))}${ss.icon(noNoteUi.meta ? 'chevronUp' : 'chevronDown', { size: 10 })}</button>`,
        noNoteUi.meta
          ? ss.vstack(
              { gap: 'xs' },
              `<div class="no-meta-row">${ss.text({ size: 'xxs', color: 'muted', as: 'span' }, nt('note.metaKind'))}<span class="no-badge">${ss.text({ size: 'xxs', as: 'span' }, String(n.kind))}</span></div>`,
              ...[
                [nt('note.metaNevent'), nevent],
                [nt('note.metaNote'), noteId],
                [nt('note.metaHex'), hex]
              ].map(([k, v]) => `<div class="no-meta-row">${ss.text({ size: 'xxs', color: 'muted', as: 'span' }, k)}${ss.clipboardCopy({ text: v }, ss.text({ size: 'xxs', type: 'mono', as: 'span' }, v))}</div>`),
              `<button type="button" class="no-meta-toggle" data-toggle="json">${ss.text({ size: 'xxs', color: 'muted', uppercase: true, as: 'span' }, nt('note.showJson'))}${ss.icon(noNoteUi.json ? 'chevronUp' : 'chevronDown', { size: 10 })}</button>`,
              noNoteUi.json ? ss.clipboardCopy({ text: json }, ss.text({ size: 'xxs', type: 'mono', className: 'no-json' }, ss.esc(json))) : ''
            )
          : ''
      ),
      n.author.lud16
        ? ss.hstack({ gap: 'sm' }, ss.button({ label: nt('note.zapOneTap', { amount: noState.oneTap }), variant: 'outline', id: 'no-note-zap', style: 'flex:1' }), ss.button({ label: nt('note.more'), variant: 'outline', id: 'no-note-more', style: 'flex:1' }))
        : ss.text({ size: 'xs', color: 'muted', center: true }, nt('note.zapEndpointNotFound')),
      zaps.length
        ? ss.vstack(
            { gap: 'sm' },
            ss.hstack(
              { gap: 'sm' },
              ss.text({ size: 'xs', color: 'muted', uppercase: true, style: 'flex:1' }, `${nt('note.zapReceipts')} (${zaps.length})`),
              `<button type="button" class="no-link" data-sort="date" style="${noNoteUi.sort === 'date' ? 'color:var(--white)' : ''}">${nt('zapSort.date')}</button>`,
              `<button type="button" class="no-link" data-sort="amount" style="${noNoteUi.sort === 'amount' ? 'color:var(--white)' : ''}">${nt('zapSort.amount')}</button>`
            ),
            zaps
              .map(
                (z) =>
                  `<button type="button" class="no-feed-row" data-zap="${z.id}"><div class="no-zap-row">${noAvatar(z.from, 28)}<div class="no-grow">${ss.text({ weight: 'medium' }, ss.esc(z.from.name))}${
                    z.comment ? ss.text({ size: 'xs', color: 'muted' }, ss.esc(z.comment)) : ''
                  }</div><div class="no-zap-amount is-in">${ss.text({ size: 'xxs', color: 'muted' }, noAgo(z.at))}${ss.text({ weight: 'medium', as: 'span', style: 'color:inherit' }, z.sats.toLocaleString('en-US'))}${ss.text(
                    { size: 'xxs', color: 'muted', as: 'span' },
                    ' sats'
                  )}</div></div></button>`
              )
              .join('')
          )
        : ss.text({ size: 'xs', color: 'muted', center: true }, nt('note.noZapsYet'))
    )
  },
  overlays: () => {
    const n = noNotes.find((x) => x.id === noState.note) || noNotes[0]
    return (
      noQrModal('no-note-qr', nt('note.qrTitle'), 'nostr:' + noBech('nevent', n.id).slice(0, 68)) +
      ss.bottomSheet(
        { id: 'no-zap-sheet', title: nt('note.zapChooseAmount'), height: '55%' },
        `<div class="no-chips" style="justify-content:center">${noState.presets.map((p) => `<button type="button" class="no-chip" data-zap-amount="${p}">${p.toLocaleString('en-US')}</button>`).join('')}</div>`,
        ss.textInput({ placeholder: nt('note.zapCommentPlaceholder'), align: 'left', size: 'small', name: 'no-zap-comment' }),
        ss.button({ label: t('common.cancel'), variant: 'ghost', data: { 'ss-close': '' } })
      )
    )
  },
  bind: (body) =>
    noOn(body, (e) => {
      const n = noNotes.find((x) => x.id === noState.note) || noNotes[0]
      const act = e.target.closest('[data-act]')
      if (act) {
        const a = act.dataset.act
        if (a === 'qr') return ss.open('no-note-qr')
        const map = { repost: noState.reposted, like: noState.liked, bookmark: noState.bookmarked }[a]
        map[n.id] = !map[n.id]
        if (a === 'bookmark') ss.toast(map[n.id] ? nt('note.bookmarkAdded') : nt('note.bookmarkRemoved'), document.getElementById('view-kit'))
        return openKitScreen('nostr-note')
      }
      const tg = e.target.closest('[data-toggle]')
      if (tg) {
        noNoteUi[tg.dataset.toggle] = !noNoteUi[tg.dataset.toggle]
        return openKitScreen('nostr-note')
      }
      const fmt = e.target.closest('[data-fmt]')
      if (fmt) {
        noNoteUi.formatted = fmt.dataset.fmt === '1'
        return openKitScreen('nostr-note')
      }
      const sort = e.target.closest('[data-sort]')
      if (sort) {
        noNoteUi.sort = sort.dataset.sort
        return openKitScreen('nostr-note')
      }
      const author = e.target.closest('[data-author]')
      if (author) {
        if (author.dataset.author === noMe.npub) return go('nostr-account')
        noState.contact = author.dataset.author
        return go('nostr-contact')
      }
      if (e.target.closest('#no-note-more')) return ss.open('no-zap-sheet')
      const amt = e.target.closest('[data-zap-amount]')
      const one = e.target.closest('#no-note-zap')
      if (amt || one) {
        const sats = amt ? +amt.dataset.zapAmount : +noState.oneTap
        const comment = (document.querySelector('[name="no-zap-comment"]') || {}).value || ''
        noZaps.unshift({ id: 'z' + Date.now(), from: noMe, to: n.author, sats, at: noNow, comment, note: n.id, incoming: false })
        ss.toast(`⚡ ${sats.toLocaleString('en-US')} sats (demo)`, document.getElementById('view-kit'))
        return openKitScreen('nostr-note')
      }
      noFeedClicks(e, 'nostr-note')
    })
})

// --- zap/[zapId].tsx -------------------------------------------------------------------

registerScreen('nostr-zap', {
  source: NO_SRC + 'account/[npub]/zap/[zapId].tsx',
  title: () => nt('zapDetail.title'),
  back: noBack('nostr-zap', 'nostr-account'),
  render: () => {
    noRemember('nostr-zap')
    const z = noZaps.find((x) => x.id === noState.zap) || noZaps[0]
    if (!z) return ss.vstack({ style: 'padding:24px 0' }, ss.text({ color: 'muted' }, 'No zaps yet'))
    const who = z.incoming ? z.from : z.to
    const field = (label, value) => ss.vstack({ gap: 'xs' }, ss.text({ size: 'xxs', color: 'muted', uppercase: true }, label), value)
    const note = noNotes.find((x) => x.id === z.note)
    return ss.vstack(
      { gap: 'md', style: 'padding-bottom:24px' },
      ss.vstack(
        { gap: 'sm', className: 'no-box' },
        ss.text({ size: 'xxs', color: 'muted', uppercase: true }, z.incoming ? nt('zapDetail.profileIncoming') : nt('zapDetail.profileOutgoing')),
        `<button type="button" class="no-author no-link" style="text-decoration:none" data-author="${who.npub}">${noAvatar(who, 44)}${ss.text({ size: 'lg', weight: 'medium', as: 'span' }, ss.esc(who.name))}</button>`,
        field(nt('keys.npub'), ss.clipboardCopy({ text: who.npub }, ss.text({ size: 'xs', type: 'mono', color: 'muted', style: 'word-break:break-all' }, who.npub))),
        field(nt('profile.nip05'), ss.text({ color: 'muted' }, ss.esc(who.nip05 || nt('account.nip05NotSet')))),
        field(nt('profile.lud16'), ss.text({ color: who.lud16 ? 'white' : 'muted' }, ss.esc(who.lud16 || nt('account.lud16NotSet'))))
      ),
      field(nt('zapDetail.amount'), ss.text({ size: '3xl', weight: 'light', style: `color:var(${z.incoming ? '--main-green' : '--main-red'})` }, z.sats.toLocaleString('en-US'))),
      field(nt('zapDetail.directionLabel'), ss.text({ weight: 'medium' }, z.incoming ? nt('zapDetail.direction.incoming') : nt('zapDetail.direction.outgoing'))),
      field(nt('zapDetail.eventId'), ss.text({ type: 'mono', size: 'xs', color: 'muted', style: 'word-break:break-all' }, demoTxid('zap' + z.id))),
      field(nt('zapDetail.time'), ss.text({}, noDay(z.at))),
      z.comment ? field(nt('zapDetail.comment'), ss.text({}, ss.esc(z.comment))) : '',
      note
        ? ss.vstack(
            { gap: 'sm' },
            field(nt('zapDetail.referenceNote'), ss.text({ type: 'mono', size: 'xs', color: 'muted', style: 'word-break:break-all' }, demoTxid('note' + note.id))),
            field(nt('zapDetail.notePreview'), ss.text({}, ss.esc(note.content))),
            ss.button({ label: nt('zapDetail.viewNote'), variant: 'outline', data: { note: note.id } })
          )
        : ''
    )
  },
  bind: (body) =>
    noOn(body, (e) => {
      const author = e.target.closest('[data-author]')
      if (author && author.dataset.author !== noMe.npub) {
        noState.contact = author.dataset.author
        go('nostr-contact')
      }
      noFeedClicks(e, 'nostr-zap')
    })
})

// --- profile.tsx + create/profile.tsx ----------------------------------------------------

function noProfileForm(withBanner, profile) {
  const p = profile || noState.profile
  const field = (label, name, placeholder, value, hint, upload) =>
    ss.vstack(
      { gap: 'xs' },
      ss.text({ color: 'muted', uppercase: true }, label),
      ss.textInput({ placeholder, value, align: 'left', name: 'no-' + name }),
      hint ? ss.text({ size: 'xs', color: 'muted' }, hint) : '',
      upload ? ss.button({ label: upload, variant: 'outline', data: { upload: name } }) : ''
    )
  return [
    field(nt('profile.displayName'), 'displayName', nt('profile.displayNamePlaceholder'), p.displayName),
    field(nt('profile.picture'), 'picture', nt('profile.picturePlaceholder'), p.picture, nt('profile.pictureHint'), nt('profile.uploadImage')),
    withBanner ? field(nt('profile.banner'), 'banner', nt('profile.bannerPlaceholder'), p.banner, nt('profile.bannerHint'), nt('profile.uploadBanner')) : '',
    field(nt('profile.nip05'), 'nip05', nt('profile.nip05Placeholder'), p.nip05),
    field(nt('profile.lud16'), 'lud16', nt('profile.lud16Placeholder'), p.lud16)
  ]
}

function noBindProfile(body, done, profile) {
  const target = profile || noState.profile
  body.querySelector('[name="no-displayName"]').addEventListener('input', (e) => {
    const av = body.querySelector('.no-profile-head .no-avatar, .no-create-avatar .no-avatar')
    if (av && av.tagName !== 'IMG') av.textContent = (e.target.value || 'N')[0].toUpperCase()
  })
  noOn(body, (e) => {
    const up = e.target.closest('[data-upload]')
    if (up && !up.disabled) {
      const label = up.querySelector('.ss-button-label')
      const original = label.textContent
      up.disabled = true
      label.textContent = nt('profile.uploading')
      setTimeout(() => {
        body.querySelector(`[name="no-${up.dataset.upload}"]`).value = noPrimaryBlossom() + '/' + demoTxid(up.dataset.upload).slice(0, 16) + '.jpg'
        up.disabled = false
        label.textContent = original
        ss.toast(nt('profile.uploadSuccess'), document.getElementById('view-kit'))
      }, 900)
    }
    if (e.target.closest('#no-profile-save')) {
      for (const k of ['displayName', 'picture', 'banner', 'nip05', 'lud16']) {
        const el = body.querySelector(`[name="no-${k}"]`)
        if (el) target[k] = el.value.trim()
      }
      done()
    }
  })
}

registerScreen('nostr-profile', {
  source: NO_SRC + 'account/[npub]/profile.tsx',
  title: () => nt('profile.title'),
  back: 'nostr-settings',
  render: () =>
    ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      `<div class="no-profile-head"><div class="no-profile-banner"></div>${noAvatar({ name: noState.profile.displayName || 'N' }, 80)}</div>`,
      ...noProfileForm(true),
      ss.button({ label: nt('settings.save'), variant: 'secondary', id: 'no-profile-save' })
    ),
  bind: (body) =>
    noBindProfile(body, () => {
      ss.toast(nt('settings.saved'), document.getElementById('view-kit'))
      go('nostr-settings')
    })
})

registerScreen('nostr-create-profile', {
  source: NO_SRC + 'create/profile.tsx',
  title: () => nt('profile.title'),
  back: 'nostr-create',
  render: () =>
    ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      `<div class="no-create-avatar" style="display:flex;justify-content:center">${noAvatar({ name: noNewProfile.displayName || 'N' }, 80)}</div>`,
      ...noProfileForm(false, noNewProfile),
      ss.button({ label: nt('profile.save'), variant: 'secondary', id: 'no-profile-save' })
    ),
  bind: (body) =>
    noBindProfile(body, () => {
      const name = noNewProfile.displayName || 'Nostr ' + (noAddedIdentities().length + 1)
      noAddIdentity({ ...noPerson(name, { nip05: noNewProfile.nip05, lud16: noNewProfile.lud16 }), picture: noNewProfile.picture })
      Object.keys(noNewProfile).forEach((k) => (noNewProfile[k] = ''))
      ss.toast(nt('create.success'), document.getElementById('view-kit'))
      go('nostr')
    }, noNewProfile)
})

// A created or imported identity joins the landing list (lhNostr lives in legacy-hubs.js).
const noNewProfile = { displayName: '', picture: '', banner: '', nip05: '', lud16: '' }
const noAddedIdentities = () => (typeof lhIdentities === 'function' ? lhIdentities() : [])
function noAddIdentity(identity) {
  const list = noAddedIdentities()
  if (list.some((existing) => existing.npub === identity.npub)) return
  list.push(identity)
}

// --- zapSettings.tsx ---------------------------------------------------------------------

registerScreen('nostr-zap-settings', {
  source: NO_SRC + 'account/[npub]/zapSettings.tsx',
  title: () => nt('zapSettings.title'),
  back: 'nostr-settings',
  render: () => {
    const wallets = [
      { id: 'ln', label: 'Lightning node', detail: 'LND REST · satsigner.local' },
      { id: 'ecash', label: 'ECash', detail: 'mint.minibits.cash' },
      { id: 'ark', label: 'Ark', detail: 'Second · signet' }
    ]
    return ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      ss.vstack(
        { gap: 'sm' },
        ss.vstack({ gap: 'none' }, ss.text({ color: 'muted', uppercase: true }, nt('zapSettings.presets')), ss.text({ size: 'xs', color: 'muted' }, nt('zapSettings.presetsHint'))),
        `<div class="no-chips">${noState.presets.map((a) => `<button type="button" class="no-preset" data-preset="${a}">${ss.text({ as: 'span' }, String(a))}${ss.text({ size: 'xs', color: 'muted', as: 'span' }, 'x')}</button>`).join('')}</div>`,
        ss.textInput({ placeholder: 'e.g. 2100', align: 'left', inputMode: 'numeric', name: 'no-preset' }),
        ss.button({ label: nt('zapSettings.addPreset'), variant: 'outline', id: 'no-add-preset' })
      ),
      ss.separator(),
      ss.vstack(
        { gap: 'sm' },
        ss.vstack({ gap: 'none' }, ss.text({ color: 'muted', uppercase: true }, nt('zapSettings.oneTapAmount')), ss.text({ size: 'xs', color: 'muted' }, nt('zapSettings.oneTapAmountHint'))),
        ss.textInput({ value: noState.oneTap, align: 'left', inputMode: 'numeric', name: 'no-one-tap' })
      ),
      ss.separator(),
      `<div class="no-box">${ss.vstack(
        { gap: 'md' },
        ss.checkbox({ label: nt('zapSettings.autoApprove'), description: nt('zapSettings.autoApproveHint'), selected: noState.autoApprove, id: 'no-auto' }),
        noState.autoApprove
          ? ss.vstack(
              { gap: 'sm' },
              ss.text({ size: 'xs', color: 'muted', uppercase: true }, nt('zapSettings.autoApproveWallet')),
              wallets
                .map(
                  (w) =>
                    `<button type="button" class="no-wallet${noState.walletId === w.id ? ' is-on' : ''}" data-wallet="${w.id}">${ss.text({ size: 'md', weight: 'medium' }, w.label)}${ss.text({ size: 'xs', color: 'muted' }, w.detail)}</button>`
                )
                .join('')
            )
          : ''
      )}</div>`,
      ss.separator(),
      ss.button({ label: nt('settings.save'), variant: 'secondary', id: 'no-zap-save' })
    )
  },
  bind: (body) =>
    noOn(body, (e) => {
      const keepOneTap = () => (noState.oneTap = body.querySelector('[name="no-one-tap"]').value)
      const p = e.target.closest('[data-preset]')
      if (p) {
        keepOneTap()
        noState.presets = noState.presets.filter((x) => x !== +p.dataset.preset)
        return openKitScreen('nostr-zap-settings')
      }
      if (e.target.closest('#no-add-preset')) {
        const v = parseInt(body.querySelector('[name="no-preset"]').value, 10)
        keepOneTap()
        if (v > 0 && !noState.presets.includes(v)) noState.presets = [...noState.presets, v].sort((a, b) => a - b)
        return openKitScreen('nostr-zap-settings')
      }
      if (e.target.closest('#no-auto')) {
        keepOneTap()
        noState.autoApprove = !noState.autoApprove
        return openKitScreen('nostr-zap-settings')
      }
      const w = e.target.closest('[data-wallet]')
      if (w) {
        keepOneTap()
        noState.walletId = w.dataset.wallet
        return openKitScreen('nostr-zap-settings')
      }
      if (e.target.closest('#no-zap-save')) {
        keepOneTap()
        ss.toast(nt('zapSettings.saved'), document.getElementById('view-kit'))
        go('nostr-settings')
      }
    })
})

// --- blossom.tsx ------------------------------------------------------------------------

registerScreen('nostr-blossom', {
  source: NO_SRC + 'account/[npub]/blossom.tsx',
  title: () => nt('blossom.title'),
  back: 'nostr-settings',
  render: () => {
    const strip = (u) => u.replace(/^https?:\/\//, '')
    const popular = NO_BLOSSOM_POPULAR.filter((s) => !noState.blossom.includes(s.url))
    return ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      ss.text({ size: 'xs', color: 'muted' }, nt('blossom.hint')),
      noState.blossom.length
        ? ss.vstack(
            { gap: 'xs' },
            ss.hstack(
              { justifyBetween: true },
              ss.text({ color: 'muted', uppercase: true }, nt('blossom.yourServers')),
              ss.button({ label: nt('blossom.importFromNostr'), variant: 'ghost', id: 'no-blossom-import', className: 'is-auto' })
            ),
            noState.blossom
              .map(
                (u, i) =>
                  `<div class="no-server"><span class="no-grow">${i === 0 ? ss.text({ size: 'xs', color: 'muted', uppercase: true, as: 'span', className: 'no-primary' }, nt('blossom.primary')) : ''}${ss.text(
                    { as: 'span' },
                    strip(u)
                  )}</span><button type="button" class="no-x" data-remove="${i}" aria-label="Remove">${ss.icon('x', { size: 10 })}</button></div>`
              )
              .join('')
          )
        : '',
      ss.vstack(
        { gap: 'sm' },
        ss.text({ color: 'muted', uppercase: true }, nt('blossom.addCustom')),
        ss.textInput({ placeholder: nt('blossom.inputPlaceholder'), align: 'left', name: 'no-blossom-url' }),
        ss.button({ label: nt('blossom.add'), variant: 'outline', id: 'no-blossom-add', disabled: true })
      ),
      popular.length
        ? ss.vstack(
            { gap: 'sm' },
            ss.text({ color: 'muted', uppercase: true }, nt('blossom.popular')),
            popular
              .map(
                (s) =>
                  `<div class="no-popular"><span class="no-grow">${ss.text({}, s.name)}${ss.text({ size: 'xs', color: 'muted' }, strip(s.url))}</span>${ss.button({
                    label: nt('blossom.add'),
                    variant: 'outline',
                    data: { popular: s.url }
                  })}</div>`
              )
              .join('')
          )
        : '',
      ss.button({ label: nt('settings.save'), variant: 'secondary', id: 'no-blossom-save' })
    )
  },
  bind: (body) => {
    const input = body.querySelector('[name="no-blossom-url"]')
    input.addEventListener('input', () => (body.querySelector('#no-blossom-add').disabled = !input.value.trim()))
    noOn(body, (e) => {
      const rm = e.target.closest('[data-remove]')
      if (rm) {
        noState.blossom.splice(+rm.dataset.remove, 1)
        return openKitScreen('nostr-blossom')
      }
      const pop = e.target.closest('[data-popular]')
      if (pop) {
        noState.blossom.push(pop.dataset.popular)
        return openKitScreen('nostr-blossom')
      }
      if (e.target.closest('#no-blossom-add')) {
        let url = input.value.trim()
        if (!/^https?:\/\//.test(url)) url = 'https://' + url
        if (noState.blossom.includes(url)) return ss.toast(nt('blossom.alreadyAdded'), document.getElementById('view-kit'))
        noState.blossom.push(url)
        return openKitScreen('nostr-blossom')
      }
      const imp = e.target.closest('#no-blossom-import')
      if (imp && !imp.disabled) {
        imp.disabled = true
        imp.querySelector('.ss-button-label').textContent = nt('blossom.importing')
        setTimeout(() => {
          if (!noState.blossom.includes('https://blossom.band')) noState.blossom.push('https://blossom.band')
          ss.toast(nt('blossom.serversImported'), document.getElementById('view-kit'))
          openKitScreen('nostr-blossom')
        }, 900)
      }
      if (e.target.closest('#no-blossom-save')) {
        ss.toast(nt('blossom.saved'), document.getElementById('view-kit'))
        go('nostr-settings')
      }
    })
  }
})

// --- bunker.tsx (NIP-46 remote signer) -------------------------------------------------

registerScreen('nostr-bunker', {
  source: NO_SRC + 'account/[npub]/bunker.tsx',
  title: () => t('nip46.title'),
  back: 'nostr-settings',
  render: () =>
    ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      ss.vstack({ gap: 'sm' }, ss.button({ label: t('nip46.scanConnection'), variant: 'secondary', id: 'no-bunker-scan' }), ss.button({ label: t('nip46.pasteConnection'), variant: 'outline', id: 'no-bunker-paste' })),
      ss.vstack(
        { gap: 'sm' },
        ss.text({ color: 'muted', uppercase: true }, t('nip46.sessions')),
        noState.sessions.length
          ? noState.sessions
              .map((s, i) =>
                ss.vstack(
                  { gap: 'xs', className: 'no-session' },
                  ss.hstack(
                    { justifyBetween: true },
                    ss.text({ weight: 'bold' }, ss.esc(s.name)),
                    s.status === 'connecting'
                      ? ss.hstack({ gap: 'xs' }, '<span class="ss-spinner" style="width:12px;height:12px"></span>', ss.text({ size: 'xs', color: 'muted' }, t('nip46.connecting')))
                      : s.status === 'connected'
                        ? ss.text({ size: 'xs' }, t('nip46.connected'))
                        : ss.text({ size: 'xs', color: 'muted' }, t('nip46.disconnected'))
                  ),
                  ss.text({ size: 'xs', color: 'muted' }, s.relay),
                  ss.text({ size: 'xs', color: 'muted' }, `${t('nip46.lastActive')}: ${noDate(s.lastActive)}`),
                  ss.button({ label: t('nip46.disconnect'), variant: 'danger', data: { disconnect: i } })
                )
              )
              .join('')
          : ss.vstack({ gap: 'xs', itemsCenter: true, style: 'padding:24px 0' }, ss.text({ color: 'muted' }, t('nip46.noSessions')), ss.text({ size: 'xs', color: 'muted', center: true }, t('nip46.noSessionsHint')))
      )
    ),
  overlays: () =>
    ss.modal(
      { id: 'no-bunker-paste-modal', fullOpacity: true, label: t('common.cancel') },
      ss.vstack(
        { gap: 'md', widthFull: true, style: 'margin:auto 0' },
        ss.text({ color: 'muted', uppercase: true }, t('nip46.pasteConnection')),
        ss.textInput({ placeholder: 'nostrconnect://…', align: 'left', name: 'no-bunker-uri', value: 'nostrconnect://' + demoTxid('app').slice(0, 64) + '?relay=wss%3A%2F%2Frelay.nsec.app&name=Primal' }),
        `<p class="ss-input-note is-error" id="no-bunker-error" hidden>${t('nip46.invalidUri')}</p>`,
        ss.button({ label: t('nip46.approval.approve'), variant: 'secondary', id: 'no-bunker-approve' })
      )
    ) + noConfirmModal('no-bunker-disconnect', t('nip46.title'), t('nip46.disconnectConfirm'), t('nip46.disconnect'), 'no-bunker-disconnect-go'),
  bind: (body) => {
    let pending = -1
    noOn(body, (e) => {
      if (e.target.closest('#no-bunker-paste') || e.target.closest('#no-bunker-scan')) ss.open('no-bunker-paste-modal')
      if (e.target.closest('#no-bunker-approve')) {
        const uri = document.querySelector('[name="no-bunker-uri"]').value.trim()
        if (!uri.startsWith('nostrconnect://')) return (document.getElementById('no-bunker-error').hidden = false)
        const name = decodeURIComponent((uri.match(/name=([^&]+)/) || [])[1] || t('nip46.unknownApp'))
        const session = { name, relay: decodeURIComponent((uri.match(/relay=([^&]+)/) || [])[1] || 'wss://relay.nsec.app'), status: 'connecting', lastActive: Date.now() }
        noState.sessions.unshift(session)
        openKitScreen('nostr-bunker')
        setTimeout(() => {
          if (!noState.sessions.includes(session)) return
          session.status = 'connected'
          ss.toast(t('nip46.connectionSuccess').replace('{{name}}', name), document.getElementById('view-kit'))
          if (kitCurrent === 'nostr-bunker') openKitScreen('nostr-bunker')
        }, 1100)
      }
      const d = e.target.closest('[data-disconnect]')
      if (d) {
        pending = +d.dataset.disconnect
        ss.open('no-bunker-disconnect')
      }
      if (e.target.closest('#no-bunker-disconnect-go') && pending > -1) {
        noState.sessions.splice(pending, 1)
        openKitScreen('nostr-bunker')
      }
    })
  }
})

// --- cache.tsx --------------------------------------------------------------------------

registerScreen('nostr-cache', {
  source: NO_SRC + 'account/[npub]/cache.tsx',
  title: () => nt('settings.cache.nostrCache'),
  back: 'nostr-settings',
  render: () => {
    const row = (key) =>
      `<div class="no-row">${ss.text({ className: 'no-grow' }, nt('settings.cache.' + key))}${ss.text({ color: 'muted' }, noState.cache[key].toLocaleString('en-US'))}<button type="button" class="no-clear" data-clear="${key}"${
        noState.cache[key] ? '' : ' disabled'
      }>${t('common.clear')}</button></div>`
    return ss.vstack(
      { gap: 'lg' },
      ss.vstack({ gap: 'sm' }, ss.text({ color: 'muted', uppercase: true }, nt('settings.cache.thisIdentity')), row('ownNotes') + row('ownZaps')),
      ss.vstack({ gap: 'sm' }, ss.text({ color: 'muted', uppercase: true }, nt('settings.cache.allNostr')), row('feedNotes') + row('zapReceipts') + row('profiles')),
      ss.button({ label: nt('settings.cache.clearAll'), variant: 'danger', id: 'no-clear-all' })
    )
  },
  overlays: () => noConfirmModal('no-clear-modal', nt('settings.cache.clearAllTitle'), nt('settings.cache.clearAllConfirm'), nt('settings.cache.clearAll'), 'no-clear-go'),
  bind: (body) =>
    noOn(body, (e) => {
      const c = e.target.closest('[data-clear]')
      if (c && !c.disabled) {
        noState.cache[c.dataset.clear] = 0
        ss.toast(nt('settings.cache.cleared'), document.getElementById('view-kit'))
        openKitScreen('nostr-cache')
      }
      if (e.target.closest('#no-clear-all')) ss.open('no-clear-modal')
      if (e.target.closest('#no-clear-go')) {
        Object.keys(noState.cache).forEach((k) => (noState.cache[k] = 0))
        ss.toast(nt('settings.cache.cleared'), document.getElementById('view-kit'))
        openKitScreen('nostr-cache')
      }
    })
})

// --- compose.tsx ------------------------------------------------------------------------

const noCompose = { text: '', mode: 'none', fixed: '', min: '', max: '', goal: '', uses: '', lnurl: '', advanced: false, json: false }

registerScreen('nostr-compose', {
  source: NO_SRC + 'account/[npub]/compose.tsx',
  title: () => nt('compose.title'),
  back: 'nostr-account',
  render: () => {
    const c = noCompose
    const plain = (name, placeholder, value, mode = 'numeric') => `<input class="no-plain-input" name="no-c-${name}" inputmode="${mode}" placeholder="${ss.esc(placeholder)}" value="${ss.esc(value)}">`
    const json = noComposeJson(c)
    return ss.vstack(
      { gap: 'md', style: 'padding-bottom:24px' },
      ss.vstack({ gap: 'xs' }, ss.text({ size: 'xs', color: 'muted' }, ss.esc(noTitle()))),
      ss.hstack({ gap: 'sm' }, ss.button({ label: nt('compose.importPasteJson'), variant: 'outline', id: 'no-c-paste', style: 'flex:1' }), ss.button({ label: nt('compose.importScanQr'), variant: 'outline', id: 'no-c-paste', style: 'flex:1' })),
      `<textarea class="no-compose-input" name="no-c-text" maxlength="5000" placeholder="${ss.esc(nt('compose.placeholder'))}">${ss.esc(c.text)}</textarea>`,
      ss.text({ size: 'xxs', color: 'muted', style: 'text-align:right;margin-top:-8px', id: 'no-c-count' }, `${c.text.length}/5000`),
      ss.vstack(
        { gap: 'sm' },
        ss.text({ size: 'xs', color: 'muted', uppercase: true }, nt('compose.paymentRequest')),
        ss.hstack({ gap: 'sm' }, ['none', 'fixed', 'range'].map((m) => `<button type="button" class="no-mode${c.mode === m ? ' is-on' : ''}" data-mode="${m}">${nt('compose.mode_' + m)}</button>`)),
        c.mode === 'fixed' ? plain('fixed', nt('compose.fixedPlaceholder'), c.fixed) : '',
        c.mode === 'range' ? ss.hstack({ gap: 'sm' }, plain('min', nt('compose.minPlaceholder'), c.min), plain('max', nt('compose.maxPlaceholder'), c.max)) : '',
        c.mode !== 'none' ? `<button type="button" class="no-link" data-advanced>${c.advanced ? nt('compose.hideAdvanced') : nt('compose.showAdvanced')}</button>` : '',
        c.mode !== 'none' && c.advanced
          ? ss.vstack(
              { gap: 'sm' },
              ss.text({ size: 'xs', color: 'muted' }, nt('compose.goalLabel')),
              plain('goal', nt('compose.goalPlaceholder'), c.goal),
              ss.text({ size: 'xs', color: 'muted' }, nt('compose.usesLabel')),
              plain('uses', nt('compose.usesPlaceholder'), c.uses),
              ss.text({ size: 'xs', color: 'muted' }, nt('compose.lnurlLabel')),
              plain('lnurl', nt('compose.lnurlPlaceholder'), c.lnurl, 'email')
            )
          : ''
      ),
      ss.vstack(
        { gap: 'sm' },
        ss.button({ label: c.json ? nt('compose.hideJson') : nt('compose.showJson'), variant: 'outline', id: 'no-c-json' }),
        c.json ? ss.text({ size: 'xxs', type: 'mono', className: 'no-json' }, ss.esc(json)) : ''
      ),
      ss.button({ label: nt('compose.publish'), variant: 'gradient', id: 'no-c-publish', disabled: !c.text.trim() }),
      ss.hstack(
        { gap: 'sm', className: 'no-eq' },
        ss.clipboardCopy({ text: json }, ss.button({ label: nt('compose.copySigned'), variant: 'outline', disabled: !c.text.trim() })).replace('<span class="ss-copy"', '<span id="no-c-copy" class="ss-copy"'),
        ss.button({ label: nt('compose.qrSigned'), variant: 'outline', id: 'no-c-qr', disabled: !c.text.trim(), style: 'flex:1' })
      )
    )
  },
  overlays: () => noQrModal('no-c-qr-modal', nt('compose.qrSigned'), 'nostr:' + noBech('nevent', noCompose.text || 'draft').slice(0, 68)),
  bind: (body) => {
    const keep = () =>
      body.querySelectorAll('[name^="no-c-"]').forEach((el) => {
        noCompose[el.name.slice(5)] = el.value
      })
    const text = body.querySelector('[name="no-c-text"]')
    const refreshCopy = () => {
      keep()
      const copy = body.querySelector('#no-c-copy')
      if (copy) copy.dataset.ssCopy = noComposeJson(noCompose)
      const button = body.querySelector('#no-c-copy button')
      if (button) button.disabled = !noCompose.text.trim()
    }
    body.addEventListener('input', (e) => {
      if (e.target.closest('[name^="no-c-"]')) refreshCopy()
    })
    text.addEventListener('input', () => {
      body.querySelector('#no-c-count').textContent = `${text.value.length}/5000`
      const empty = !text.value.trim()
      body.querySelector('#no-c-publish').disabled = empty
      body.querySelector('#no-c-qr').disabled = empty
    })
    noOn(body, (e) => {
      const m = e.target.closest('[data-mode]')
      if (m) {
        keep()
        noCompose.mode = m.dataset.mode
        return openKitScreen('nostr-compose')
      }
      if (e.target.closest('[data-advanced]')) {
        keep()
        noCompose.advanced = !noCompose.advanced
        return openKitScreen('nostr-compose')
      }
      if (e.target.closest('#no-c-json')) {
        keep()
        noCompose.json = !noCompose.json
        return openKitScreen('nostr-compose')
      }
      if (e.target.closest('#no-c-paste')) {
        noCompose.text = 'Imported draft from JSON (demo).'
        ss.toast(nt('compose.importSuccess'), document.getElementById('view-kit'))
        return openKitScreen('nostr-compose')
      }
      if (e.target.closest('#no-c-qr')) {
        keep()
        document.getElementById('kit-overlays').innerHTML = kitScreens['nostr-compose'].overlays()
        return ss.open('no-c-qr-modal')
      }
      const pub = e.target.closest('#no-c-publish')
      if (pub && !pub.disabled) {
        keep()
        pub.disabled = true
        pub.querySelector('.ss-button-label').textContent = nt('compose.publishing')
        const generation = noPersonaGeneration()
        const draftText = noCompose.text
        setTimeout(() => {
          if (generation !== noPersonaGeneration()) return
          noNotes.unshift({ id: 'n' + Date.now(), author: noMe, kind: 1, at: noNow, content: draftText })
          Object.assign(noCompose, { text: '', mode: 'none', fixed: '', min: '', max: '', goal: '', uses: '', lnurl: '', advanced: false, json: false })
          ss.toast(nt('compose.published'), document.getElementById('view-kit'))
          go('nostr-account')
        }, 900)
      }
    })
  }
})

function noComposeJson(c) {
  const tags = [['client', 'satsigner']]
  if (c.mode === 'fixed' && c.fixed) tags.push(['zap-min', String(+c.fixed * 1000)], ['zap-max', String(+c.fixed * 1000)])
  if (c.mode === 'range' && c.min) tags.push(['zap-min', String(+c.min * 1000)], ['zap-max', String(+(c.max || c.min) * 1000)])
  if (c.goal) tags.push(['zap-goal', String(+c.goal * 1000)])
  if (c.uses) tags.push(['zap-uses', c.uses])
  if (c.lnurl) tags.push(['zap-lnurl', c.lnurl])
  return JSON.stringify({ kind: 1, created_at: Math.round(noNow / 1000), tags, content: c.text }, null, 2)
}

// --- create/index.tsx ---------------------------------------------------------------------

let noCreateShowNsec = false
registerScreen('nostr-create', {
  source: NO_SRC + 'create/index.tsx',
  title: () => nt('create.title'),
  back: 'nostr-add',
  render: () => {
    const nsec = noBech('nsec', 'new-identity')
    const npub = noBech('npub', 'new-identity')
    const words = 'legal winner thank year wave sausage worth useful legal winner thank yellow'.split(' ')
    const group = (title, body, actions) => ss.vstack({ gap: 'sm' }, ss.text({ center: true, color: 'muted', uppercase: true }, title), body, ss.hstack({ gap: 'sm', className: 'no-eq' }, ...actions))
    return ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      group(nt('create.seedWords'), noWords(words), [
        ss.clipboardCopy({ text: words.join(' ') }, ss.button({ label: t('common.copy'), variant: 'outline' })),
        ss.button({ label: t('account.seed.seedqr.title'), variant: 'outline', data: { qr: 'seed' } })
      ]),
      group(nt('create.nsec'), noCreateShowNsec ? noKey(nsec) : ss.text({ size: 'xl', type: 'mono', center: true }, '••••••••••••••••'), [
        ss.button({ label: noCreateShowNsec ? t('common.hide') : t('common.show'), variant: 'outline', id: 'no-create-show' }),
        ss.clipboardCopy({ text: nsec }, ss.button({ label: t('common.copy'), variant: 'outline' })),
        ss.button({ label: t('common.showQR'), variant: 'outline', data: { qr: 'nsec' } })
      ]),
      group(nt('create.npub'), noKey(npub), [ss.clipboardCopy({ text: npub }, ss.button({ label: t('common.copy'), variant: 'outline' })), ss.button({ label: t('common.showQR'), variant: 'outline', data: { qr: 'npub' } })]),
      ss.button({ label: nt('create.next'), variant: 'secondary', go: 'nostr-create-profile' })
    )
  },
  overlays: () =>
    noQrModal('no-qr-seed', t('account.seed.seedqr.title'), '0101203604430987040014271997178301712007037707320987040014272051') +
    noQrModal('no-qr-nsec', nt('create.nsec'), noBech('nsec', 'new-identity')) +
    noQrModal('no-qr-npub', nt('create.npub'), noBech('npub', 'new-identity')),
  bind: (body) =>
    noOn(body, (e) => {
      if (e.target.closest('#no-create-show')) {
        noCreateShowNsec = !noCreateShowNsec
        openKitScreen('nostr-create')
      }
      const q = e.target.closest('[data-qr]')
      if (q) ss.open('no-qr-' + q.dataset.qr)
    })
})

// --- import/index.tsx -----------------------------------------------------------------------

registerScreen('nostr-import', {
  source: NO_SRC + 'import/index.tsx',
  title: () => nt('import.title'),
  back: 'nostr-add',
  render: () => {
    const tab = noState.importTab
    const keyTab = (kind) =>
      ss.vstack(
        { gap: 'lg', style: 'padding-top:16px' },
        ss.vstack(
          { gap: 'xs' },
          ss.text({ color: 'muted', uppercase: true }, nt(`import.${kind}Label`)),
          ss.textInput({ placeholder: kind + '1...', align: 'left', name: 'no-import-' + kind }),
          `<p class="ss-input-note is-error" id="no-import-error" hidden></p>`,
          kind === 'npub' ? ss.text({ size: 'xs', color: 'muted' }, nt('import.npubHint')) : ''
        ),
        ss.hstack({ gap: 'sm' }, ss.button({ label: t('common.paste'), variant: 'outline', data: { paste: kind }, style: 'flex:1' }), ss.button({ label: t('common.scanQR'), variant: 'outline', data: { paste: kind }, style: 'flex:1' })),
        ss.button({ label: nt('import.importButton'), variant: 'secondary', data: { import: kind } })
      )
    const seedTab = ss.vstack(
      { gap: 'lg', style: 'padding-top:16px' },
      noWords(Array(12).fill(''), true),
      ss.hstack({ gap: 'sm' }, ss.button({ label: t('common.paste'), variant: 'outline', data: { paste: 'seed' }, style: 'flex:1' })),
      `<p class="ss-input-note is-error" id="no-import-error" hidden></p>`,
      ss.button({ label: nt('import.importButton'), variant: 'secondary', data: { import: 'seed' } })
    )
    return noTabs(['nsec', 'Seed Words', 'npub'], tab, 'import-tab') + [keyTab('nsec'), seedTab, keyTab('npub')][tab]
  },
  bind: (body) =>
    noOn(body, (e) => {
      const tb = e.target.closest('[data-import-tab]')
      if (tb) {
        noState.importTab = +tb.dataset.importTab
        return openKitScreen('nostr-import')
      }
      const p = e.target.closest('[data-paste]')
      if (p) {
        const kind = p.dataset.paste
        if (kind === 'seed') noMe.mnemonic.split(' ').forEach((w, i) => (body.querySelector(`[data-word="${i}"]`).value = w))
        else body.querySelector(`[name="no-import-${kind}"]`).value = noBech(kind, 'imported')
      }
      const imp = e.target.closest('[data-import]')
      if (imp) {
        const kind = imp.dataset.import
        const err = body.querySelector('#no-import-error')
        let ok
        if (kind === 'seed') ok = [...body.querySelectorAll('[data-word]')].every((i) => /^[a-z]{3,8}$/.test(i.value.trim()))
        else ok = new RegExp('^' + kind + '1[0-9a-z]{50,}$').test(body.querySelector(`[name="no-import-${kind}"]`).value.trim())
        if (!ok) {
          err.textContent = kind === 'seed' ? nt('import.derivationError') : nt(kind === 'nsec' ? 'import.invalidNsec' : 'import.invalidNpub')
          err.hidden = false
          return
        }
        const input = kind === 'seed'
          ? [...body.querySelectorAll('[data-word]')].map((i) => i.value.trim()).join(' ')
          : body.querySelector(`[name="no-import-${kind}"]`).value.trim()
        const imported = noPerson('Imported ' + (noAddedIdentities().length + 1), { nip05: '', lud16: '' })
        noAddIdentity({ ...imported, npub: kind === 'npub' ? input : noBech('npub', input), watchOnly: kind === 'npub' })
        ss.toast(nt('import.success'), document.getElementById('view-kit'))
        go('nostr')
      }
    })
})

// --- relays.tsx (global relay list) ---------------------------------------------------------

registerScreen('nostr-global-relays', {
  source: NO_SRC + 'relays.tsx',
  title: () => nt('relays.title'),
  back: 'nostr',
  render: () => {
    const row = (r) => `<div class="no-relay" data-relay-row="${r.url}">${ss.checkbox({ selected: noState.relays.includes(r.url), data: { relay: r.url } })}${ss.vstack({ gap: 'none' }, ss.text({}, ss.esc(r.name)), ss.text({ size: 'xs', color: 'muted' }, r.url))}</div>`
    return ss.vstack(
      { gap: 'lg', style: 'padding-bottom:24px' },
      ss.vstack({ gap: 'sm' }, ss.text({ uppercase: true }, nt('relays.public')), ss.textInput({ placeholder: nt('relays.search'), align: 'left', name: 'no-relay-search' }), NO_RELAYS.map(row).join('')),
      ss.vstack(
        { gap: 'md' },
        ss.text({ uppercase: true }, nt('relays.custom')),
        noState.customRelays.map((u) => row({ name: u.replace('wss://', ''), url: u })).join(''),
        ss.vstack(
          { gap: 'sm' },
          `<div class="no-relay-add">${ss.text({ color: 'muted', size: 'lg', as: 'span' }, 'wss://')}${ss.textInput({ placeholder: nt('relays.inputPlaceholder'), align: 'left', name: 'no-relay-new' })}</div>`,
          ss.button({ label: nt('relays.addCustom'), variant: 'secondary', id: 'no-relay-add' })
        )
      ),
      ss.button({ label: t('common.save'), variant: 'secondary', id: 'no-relay-save' })
    )
  },
  bind: (body) => {
    const search = body.querySelector('[name="no-relay-search"]')
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase()
      body.querySelectorAll('[data-relay-row]').forEach((r) => (r.hidden = q && !r.textContent.toLowerCase().includes(q)))
    })
    noOn(body, (e) => {
      // ss.checkbox toggles itself (data-ss-toggle); mirror it into state after it runs.
      const box = e.target.closest('[data-relay]')
      if (box)
        setTimeout(() => {
          const url = box.dataset.relay
          noState.relays = box.classList.contains('is-on') ? [...new Set([...noState.relays, url])] : noState.relays.filter((x) => x !== url)
        })
      if (e.target.closest('#no-relay-add')) {
        const v = body.querySelector('[name="no-relay-new"]').value.trim().replace(/^wss?:\/\//, '')
        if (!v) return
        const url = 'wss://' + v
        if (!noState.customRelays.includes(url)) noState.customRelays.push(url)
        noState.relays.push(url)
        openKitScreen('nostr-global-relays')
      }
      if (e.target.closest('#no-relay-save')) {
        ss.toast(nt('relays.saved'), document.getElementById('view-kit'))
        go('nostr')
      }
    })
  }
})
