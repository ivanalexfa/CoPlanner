# Code Signing & Distribution Policy

This document describes how official Windows releases for **CoPlanner** are built, verified, and distributed.

## Current Distribution Model
Official releases currently ship as a **Portable Windows Package** (`CoPlanner-Portable-<version>.zip` + `install.ps1` + `SHA256SUMS.txt`).

- No unsigned custom `.exe` installer is required to install or update CoPlanner.
- Installation and runtime rely solely on vendor-signed executables already provided by Windows or downloaded from their official publishers (`powershell.exe`, `wscript.exe`, Node.js LTS via `winget`, and the official PostgreSQL 16 installer via `winget`).
- `install.ps1` verifies the **SHA-256 checksum** of `CoPlanner-Portable-<version>.zip` against `SHA256SUMS.txt` before extracting any file.

## Future Authenticode Signing
This repository remains ready for Authenticode code signing of `CoPlanner-Setup-<version>.exe` (via `.github/workflows/release.yml` when `SIGNPATH_ORGANIZATION_ID` is configured in GitHub repository variables).

## Links
- **Source repository:** https://github.com/ivanalexfa/CoPlanner
- **License:** [MIT License](./LICENSE)
- **Privacy Policy:** [PRIVACY.md](./PRIVACY.md)
- **Security Policy:** [SECURITY.md](./SECURITY.md)

## Team Roles
All maintainers with commit, review, or release privileges maintain **Multi-Factor Authentication (2FA)** on GitHub.

- **Committers & Reviewers:** [@ivanalexfa](https://github.com/ivanalexfa) — Review changes, maintain CI checks, and manage releases.
- **Release Approvers:** [@ivanalexfa](https://github.com/ivanalexfa) — Verify CI status, build provenance, and published SHA-256 checksums.

## Release Process
1. Changes are pushed to `main` and verified by automated CI (`.github/workflows/ci.yml`: type-checking, linting, and unit tests).
2. A maintainer creates and pushes a release tag (`v*.*.*`).
3. GitHub Actions (`.github/workflows/release.yml`) runs on a clean GitHub-hosted `windows-latest` runner, executes all tests, compiles Next.js in standalone mode, runs the staged runtime smoke test, packages `CoPlanner-Portable-<version>.zip`, computes `SHA256SUMS.txt`, and publishes the GitHub Release.
4. If Authenticode signing is enabled in the future (`SIGNPATH_ORGANIZATION_ID` configured), the workflow also builds, signs, verifies (`Get-AuthenticodeSignature`), and attaches `CoPlanner-Setup-<version>.exe`.
