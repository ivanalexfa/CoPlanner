# Privacy Policy

CoPlanner is a **100% self-hosted, local/LAN** project management and daily log workspace. This policy explains what data CoPlanner handles and what network requests it makes.

## No Telemetry or Data Collection
- CoPlanner does **not** collect telemetry, analytics, crash reports, or usage metrics.
- CoPlanner does **not** transmit user accounts, projects, tasks, daily logs, uploaded files, or credentials to the maintainers or to any third-party cloud service.
- There is no user tracking, advertising, or external authentication provider.

## Where Your Data Lives
All data created by your team is stored exclusively on the Windows server where you install CoPlanner:
- **Database:** Your local PostgreSQL instance (e.g., `coplanner`).
- **Configuration & secrets:** `C:\ProgramData\CoPlanner\.env.local` (generated locally during installation with a random `SESSION_SECRET`).
- **Uploaded attachments & evidences:** `C:\ProgramData\CoPlanner\storage\`.
- **Operational logs:** `C:\ProgramData\CoPlanner\logs\`.

## Network Connections
CoPlanner operates over your local network (HTTP on port `80` / configured `PORT`, plus optional local multicast DNS `UDP 5353` for the `coplanner.local` alias).

The only outbound external requests are optional and initiated outside CoPlanner's data storage:
1. **Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`):** Requested by end-user browsers to load the `Hanken Grotesk` and `Space Grotesk` web fonts. No application data is sent in these requests.
2. **Windows Package Manager (`winget`):** Executed only during initial installation if Node.js LTS or PostgreSQL 16 is not yet installed on the host machine and the operator chooses automatic installation.
3. **GitHub Releases (`api.github.com` / `github.com`):** Contacted only when an operator runs the optional one-line online installer (`install.ps1`) to download `CoPlanner-Portable-<version>.zip` and `SHA256SUMS.txt`. Never contacted during normal CoPlanner runtime, and skipped entirely when installing offline from a downloaded ZIP.

## Data Control & Removal
Operators have full ownership and control over their data and may export reports (`.xlsx`), back up PostgreSQL, or remove CoPlanner via **Windows Settings → Apps → CoPlanner** (or `installer\Uninstall-CoPlanner.ps1`), which gives the explicit choice to keep or delete `C:\ProgramData\CoPlanner`.

## Contact
For privacy questions, open an issue in the repository: https://github.com/ivanalexfa/CoPlanner/issues.
