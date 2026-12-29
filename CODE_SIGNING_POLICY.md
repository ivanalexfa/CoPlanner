# Code Signing Policy

Free code signing provided by SignPath.io, certificate by SignPath Foundation.

This document describes how official Windows release binaries for **CoPlanner** are built, reviewed, signed, and published.

## Links
- **Source repository:** https://github.com/ivanalexfa/CoPlanner
- **License:** [MIT License](./LICENSE)
- **Privacy Policy:** [PRIVACY.md](./PRIVACY.md)
- **Security Policy:** [SECURITY.md](./SECURITY.md)

## Team Roles
All team members with commit, review, or signing approval privileges are required to maintain **Multi-Factor Authentication (2FA)** on both GitHub and SignPath.

- **Committers & Reviewers:** [@ivanalexfa](https://github.com/ivanalexfa) — Review changes, maintain CI checks, and manage releases.
- **Approvers:** [@ivanalexfa](https://github.com/ivanalexfa) — Manually inspect build provenance and approve release-signing requests in the SignPath dashboard.

## What Gets Signed
Only official release artifacts generated exclusively from tagged commits (`v*.*.*`) on the `main` branch via **GitHub-hosted runners** (`windows-latest`) are submitted for signing:

- The Inno Setup installer: `CoPlanner-Setup-<version>.exe`

Third-party runtimes and external dependencies (such as Node.js LTS or PostgreSQL, which are downloaded directly from their official publishers via `winget` during installation if absent) are **never** re-signed under the CoPlanner certificate.

## Release & Signing Process
1. Changes are pushed to `main` and verified by automated CI (`.github/workflows/ci.yml`: type-checking, linting, and unit tests).
2. A maintainer creates and pushes a release tag (`v*.*.*`).
3. GitHub Actions (`.github/workflows/release.yml`) runs on a clean GitHub-hosted `windows-latest` runner, verifies all tests, compiles Next.js in standalone mode, runs the staged runtime smoke test, and builds the unsigned Inno Setup installer.
4. The unsigned installer artifact is uploaded and submitted to SignPath via `SignPath/github-action-submit-signing-request`.
5. An authorized Approver manually reviews the signing request and source provenance in the SignPath dashboard and approves it.
6. The workflow downloads the signed executable, verifies `Get-AuthenticodeSignature` reports `Status -eq 'Valid'`, computes `SHA256SUMS.txt`, and publishes the official GitHub Release.
