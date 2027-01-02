# Security Policy

Satsigner is self-custody Bitcoin software. Vulnerabilities can put user funds at risk, so please report them privately before disclosing details publicly.

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Report privately over Nostr:

- Send a **NIP-17 gift-wrapped direct message** (kind 1059) to `npub1dhfmwt3jtknnswe8tmh3cesnrwjxvsexu93tcps9yagfkn3n4epsa3d8yn`, published **only to that account's inbox relays** (its kind 10050 DM relay list). NIP-17 clients resolve inbox relays automatically.
- Do **not** use legacy NIP-04 DMs; they expose metadata and are not monitored. Do not broadcast the gift wrap to public relays outside the inbox set.
- You can also submit a NIP-17 report through [satsigner.com/bug-bounty](https://satsigner.com/bug-bounty/).
- Reports sent through public channels (GitHub issues, discussions, pull requests, public notes) are treated as public disclosure.
- You may report from a throwaway npub to remain pseudonymous; include a way to reach you if you want a reply.

Include:

- A description of the vulnerability and its potential impact
- Affected version(s), install source, and platform (iOS / Android)
- Steps to reproduce or a proof of concept
- Any suggested remediation, if you have one

### What to expect

- **Acknowledgement** within 72 hours
- **Initial assessment** (severity, affected versions, remediation plan) within 7 days
- **Status updates** at least every 14 days until resolution
- **Coordinated disclosure:** we aim to release a fix before public disclosure and agree on a timeline with you. Reporters are credited in release notes and advisories unless they prefer to remain anonymous.

### Bug Bounty

Reproducible reports may receive discretionary rewards depending on severity and available funds, with no guaranteed payout, amount, or timeline. Duplicates, already-known issues, and reports we cannot reproduce are not eligible. See [satsigner.com/bug-bounty](https://satsigner.com/bug-bounty/) for details.

## Scope

In scope — issues in Satsigner code that could lead to:

- Theft or loss of funds (key/seed extraction, transaction manipulation, address substitution, PSBT tampering)
- Exposure of secrets at rest (mnemonics, keys, PIN/passphrase material, Nostr keys, RPC credentials)
- Bypass of authentication or duress-PIN behavior
- Cryptographic weaknesses in our usage (key derivation, encryption, random number generation)
- Network attacks against the app (cleartext traffic, malicious Electrum/Esplora/Nostr relay behavior outside the trust assumptions below)

Out of scope:

- Vulnerabilities in third-party dependencies not exploitable through Satsigner (report upstream)
- Attacks requiring a rooted/jailbroken device, physical access to an unlocked device, or a compromised OS
- Social engineering, phishing, or compromised user devices/accounts
- Denial of service of public infrastructure (relays, Electrum/Esplora servers)
- Issues in the docs site or CI that do not affect the shipped app

## Supported Versions

Only the latest release receives security fixes. Fixes ship in a new release; older versions are not backported.

| Version        | Supported |
| -------------- | --------- |
| Latest release | Yes       |
| Older releases | No        |

## Security Model Notes

- **Electrum, Esplora, and RPC servers** see the addresses you query. Use your own node for privacy.
- **Nostr relays** carry label sync and backups; sensitive payloads are encrypted client-side before leaving the device.
- **Device security** is foundational: keys are encrypted at rest and gated by the device keystore and your PIN, but no app can protect secrets on a compromised OS.

## Verifying Releases

Android releases are published on [Zapstore](https://zapstore.dev/apps/com.satsigner.satsigner.dev) and attested by Satsigner's Nostr identity (`npub1dhfmwt3jtknnswe8tmh3cesnrwjxvsexu93tcps9yagfkn3n4epsa3d8yn`). Only install builds obtained from official channels.
