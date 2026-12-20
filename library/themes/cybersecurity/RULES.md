# Cybersecurity rules

A sharp, atmospheric SOC and threat-intelligence look for breaches, pentesting, AppSec, AI security, and privacy explainers. Designed for instant readability on mobile — never illegible glitch spam.

Source of truth: `theme.json` for colours and fonts, `kit.js` for dark slate panels, severity badges, and tactical motion. Pieces read colour roles from `C` (`C.signal`, `C.crimson`, `C.cyan`, `C.amber`, `C.purple`), never hard-coded hex values for roles the kit defines.

## Look
- Obsidian background (`#080C12`) and crisp slate panels (`#0E1520`) with hairline borders (`#1F2D3E`).
- Colour is semantic: **signal emerald** (`C.signal`) for defense/patched/verified, **crimson** (`C.crimson`) for critical breaches/exploits, **amber** (`C.amber`) for medium/warning, **cyan** (`C.cyan`) for network/telemetry, and **purple** (`C.purple`) for identity/crypto.
- Inter for titles and explanations; JetBrains Mono for CVEs, hashes, terminal lines, scores, and timestamps (`tabular-nums`).
- Motion is crisp and tactical: snappy settle, clean horizontal reveal, deterministic terminal typing (`slice`), and pulsing active stage indicator.

## Where things sit
- **Panel above, speaker below.** Default overlays occupy the safe top lane (y 220–680), keeping the speaker's face clear.
- **Full-frame cards** (`text/` title cards) work from square (1000×1000) to vertical (1080×1920).
- **Captions:** `"captions": "soc-white"` (default), `"terminal-pill"` (`backed: true`) over bright screens, or `"signal-word"` to highlight emphasized technical terms in signal emerald.

## Which piece for which beat
- CVE or incident alert: `threat-alert`.
- Attack progression (Recon → Access → Escalate → Exfil): `kill-chain`.
- Command or log walkthrough: `terminal-cmd` (sanitized example commands only).
- Risk scoring (0.0–10.0 CVSS): `vuln-score`.
- Indicator of Compromise (domain/hash/IP): `ioc-card` (always labelled illustrative/example).
- Least privilege vs over-privileged comparison: `permission-diff`.
- Defensive steps or remediation checklist: `mitigation-list`.
- Architecture/request path: `packet-flow`.
- Scale of exposure: `leak-counter` (always labelled illustrative unless sourced).
- Incident progression: `timeline-breach`.
- Verdict stamp (`BLOCKED`, `PATCHED`, `EXPOSED`, `VERIFIED`): `badge-verdict`.
- A leaked key that was caught: `secret-scan` (always redacted, never a real key).
- Requests against a limit, or a brute-force attempt: `rate-limit-card`.
- Closing security reminder: `cta-hardening`.
- Title cards & text overlays: `text/headline-slam`, `text/statement`, `text/big-number`, `text/quote-card`, `text/end-card`, `text/keyword-slam`, `text/corner-labels`.

## Ground rules & safety
- **Never include real secrets, API keys, credentials, or live malicious payloads.** Use clearly redacted/illustrative strings (`example.invalid`, `REDACTED`, `CVE-2026-0000` placeholder).
- **No exploit instructions or real victim PII.** Focus on defensive analysis, architecture, and mitigation.
- **Safe DOM only:** every piece renders user-supplied props via `textContent` / `esc()`.
- The method (cut, visual plan, review, approval, quality check) is the same for every theme: follow the `make-video` and `video-rules` playbooks.
