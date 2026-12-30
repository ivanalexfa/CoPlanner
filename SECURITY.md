# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.3.x` (latest release) | Yes |
| `<= 0.2.x` | No |

## Reporting a Vulnerability
If you discover a security vulnerability in CoPlanner, **please do not disclose it publicly in an issue**.

Instead, report it privately via **GitHub Security Advisories**:
- https://github.com/ivanalexfa/CoPlanner/security/advisories/new

Include a clear description, reproduction steps, and affected version/commit. Maintainers aim to acknowledge reports within 5 business days and coordinate a fix before public disclosure.

## Security Architecture & Controls
CoPlanner is designed to run on a local area network (LAN) and implements defense-in-depth controls:

- **Password hashing:** Per-user random 16-byte salt with `scrypt` (64-byte derived key) and constant-time comparison via `crypto.timingSafeEqual`.
- **Session management:** Cryptographically random 32-byte tokens stored in `httpOnly`, `sameSite=lax` cookies and persisted in PostgreSQL only as SHA-256 hashes keyed by a per-installation `SESSION_SECRET`. If `SESSION_SECRET` is omitted, a random ephemeral secret is generated per process (never a hardcoded default).
- **Brute-force protection:** Sliding-window rate limiting on `POST /api/auth/login` (10 failed attempts per 15 minutes per IP and per email, returning HTTP `429` with `Retry-After`).
- **Initial setup race protection:** `POST /api/setup` uses a PostgreSQL transaction-scoped advisory lock (`pg_advisory_xact_lock`) so only one initial administrator account can ever be created.
- **Authorization & SQL safety:** Parameterized SQL queries across all API routes (`pg` placeholders), role checks (`requireUser` / `requireAdmin`), and membership checks for projects, tasks, deliverables, pages, databases, and uploaded files.
- **File storage hardening:** Strict bucket allow-list, filename sanitization, path traversal containment checks, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Content-Disposition: attachment` for active/non-raster formats (e.g., `.svg`, `.html`, `.xml`).
- **XSS & HTTP headers:** Plain-text fallback while the rich-text editor mounts (no unsafe `dangerouslySetInnerHTML` for user HTML), `poweredByHeader: false`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, and restrictive `Permissions-Policy`.
- **Secrets hygiene:** `.env.local`, runtime data, logs, and storage directories are excluded from Git. Official installers never bundle credentials or private keys.
- **Supply-chain & installer integrity:** The online portable installer (`installer/install.ps1`) enforces TLS 1.2, verifies the **SHA-256** checksum of `CoPlanner-Portable-<version>.zip` against `SHA256SUMS.txt` before extracting any file, passes PostgreSQL passwords via a temporary UTF-8 file (`-DbPasswordFile`) deleted in `finally`, and relies exclusively on vendor-signed executables (`powershell.exe`, `wscript.exe`, Node.js LTS, and the official PostgreSQL installer).

## Deployment Recommendations
- Run CoPlanner behind a trusted LAN firewall. Do not expose the raw HTTP server directly to the public internet without a reverse proxy providing TLS (HTTPS) and setting `COOKIE_SECURE=true` in `.env.local`.
- Keep PostgreSQL bound to `localhost` unless remote DB access is explicitly required.
- Rotate `SESSION_SECRET` and user passwords if you suspect compromise.
