# ITA Meet

> **Source-available, donation-required.** Downloading, deploying, or using this code requires a donation after the 14-day evaluation period. See [LICENSE](LICENSE) and [DONATE.md](DONATE.md) before you clone or deploy it. This is **not** an OSI open-source project.

A self-hosted, browser-based meeting workspace built on **PHP 8.2 + MariaDB + Node/Socket.IO + LiveKit**. It runs inside the existing XAMPP install at:

```text
http://localhost/ITAVIDEO
```

It is designed as a Zoom/Meet-class product with deliberate extras: host-controlled waiting rooms, shared whiteboard, polls, Q&A, breakout rooms, meeting recording, attendance reports, a branded admin console, and an installable PWA.

---

## What is included

### Meetings
- Instant meetings, scheduled meetings, ten-character join codes and invite links.
- Optional passcodes, waiting room, lock meeting, guest join, signed-in-only meetings.
- Meeting history, calendar (.ics) downloads, join-by-code.

### Live room
- LiveKit SFU video/audio with adaptive stream, simulcast, and dynacast.
- Camera/mic controls, device picker, microphone meter, speaker test.
- Screen sharing with optional tab audio.
- Gallery / active-speaker / pinned layouts, fullscreen, connection status.
- Reactions, raised hands, public and private chat, file/image sharing.
- Host moderation: admit/deny guests, mute one/all, lower hands, stop screen share, remove participants, promote co-hosts, lock the room, end for everyone.
- Polls with live results and close control.
- Q&A with upvotes and answered state.
- Shared whiteboard with synced strokes, PNG export, and clear.
- Breakout rooms with automatic even assignment, timer, and return-all.
- Host-side meeting recording (composited video + mixed audio), chunked upload, recording library, playback/download.
- Experimental live captions using the browser speech service, with transcript export.
- Background blur using LiveKit track processors.

### Meeting intelligence
- On-device report built from opt-in captions, chat, polls, Q&A, and attendance — no audio sent to an external AI service. Transcript-based sections need participants to enable captions; attendance and interaction metrics work without them.
- Summary, key themes, decisions, action items, open questions, talk-time balance, sentiment, and a 0–100 engagement pulse.
- Live **Pulse** panel for hosts with room-pulse, talk time, actions, questions, and themes.
- Full intelligence report with conversation timeline, Markdown export, copy-summary, and mail-outbox delivery.
- Global **Command palette** (`Ctrl + K` / `Cmd + K`) for instant navigation and meeting actions.
- The landing page includes an interactive intelligence showcase; the dashboard surfaces the latest report.

### Platform
- Argon2id accounts, sessions, CSRF protection, rate limits, audit log.
- Admin console: overview chart, users, meetings, force-end, live rooms, recordings, settings, feature flags, audit log, mail outbox.
- White-label branding: site name, tagline, colors, registration/waiting-room/recording defaults.
- PWA manifest, service worker, offline shell, install support.
- Responsive desktop/mobile layout, keyboard shortcuts, reduced-motion support.

---

## Architecture

```text
Browser (React 19 + TypeScript + Vite)
  ├─ HTTP  → Apache/PHP  /ITAVIDEO/api/*  → MariaDB
  ├─ WSS   → LiveKit SFU  ws://localhost:7880  (media)
  └─ WS    → Node/Socket.IO  http://localhost:3001  (lobby, chat, moderation,
             polls, Q&A, whiteboard, breakout, captions)
                         ├─ MariaDB
                         └─ LiveKit RoomService
```

| Service | Default port | Role |
|---|---|---|
| Apache + PHP | 80 | SPA shell, auth, meetings, files, recordings, admin, signed tokens |
| MariaDB | 3306 | Persistent application data |
| Node + Socket.IO | 3001 | Realtime application state and LiveKit webhooks |
| LiveKit | 7880 WS/HTTP, 7881 TCP, 7882 UDP | Media routing |

Media never flows through PHP or Node. PHP issues short-lived, room-scoped LiveKit JWTs; Node verifies a separate signed socket token and performs host moderation through LiveKit's RoomService API.

---

## Requirements

- Windows 10/11 with XAMPP (Apache + MySQL/MariaDB) running. If XAMPP is installed somewhere other than `C:\xampp`, set the user environment variable `XAMPP_HOME` to its folder.
- PHP 8.2+ with `pdo_mysql`, `curl`, `gd`, `fileinfo`, `mbstring`, `openssl`.
- Node.js 20.19+ with npm.
- Google Chrome or Microsoft Edge recommended.
- Ports 3001, 7880, 7881, 7882 free for Node/LiveKit.
- Internet access for the first setup (npm packages + LiveKit binary).

---

## One-click install and run (new PC / laptop)

Copy the whole project folder to the new PC, or clone it from GitHub, then double-click:

```text
INSTALL-AND-RUN.bat
```

It will:

1. Check for XAMPP 8.2, Node.js, PHP, and MySQL.
2. Use **winget** to install XAMPP and Node.js automatically if they are missing (Windows 10/11; accept the UAC prompts).
3. Start Apache and MySQL.
4. Download and SHA-256 verify the LiveKit Windows binary.
5. Generate `.env`, create the `itameet` database/user, schema, and admin account.
6. Install npm dependencies and build the React app.
7. Install Windows autostart and the **ITAVIDEO** desktop/Start Menu shortcut.
8. Start the app and open http://localhost/ITAVIDEO.

If winget is unavailable or the automatic install fails, install [XAMPP 8.2](https://www.apachefriends.org/download.html) and [Node.js 20.19+](https://nodejs.org/) manually, then run `INSTALL-AND-RUN.bat` again.

`start.bat` uses the same bootstrap, so double-clicking it on a copied folder will install anything missing and then run the app.

The generated `.env` is local to the PC and is never committed. If you copy an old `.env` that does not match the new PC's database, the bootstrap moves it to `.env.bak-*` and creates a new one. The new admin password is written to `storage\install-credentials.txt`.

## Autostart at Windows sign-in

After setup, ITA Meet starts automatically without opening VS Code:

- Apache/MySQL are started through XAMPP if they are stopped.
- LiveKit and the Node/Socket.IO service start silently.
- The app is available at http://localhost/ITAVIDEO.
- An **ITAVIDEO** shortcut is placed on the Desktop and Start Menu for opening it.
- A per-user Windows **Run** key starts the stack at sign-in. A Startup-folder shortcut is used automatically if the Run key cannot be written.
- No administrator rights are needed for the per-user autostart.

Manage it:

```powershell
# Status
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\autostart-status.ps1

# Install / repair
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-autostart.ps1

# Disable autostart
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\uninstall-autostart.ps1
```

Or double-click `AUTOSTART-ON.bat` / `AUTOSTART-OFF.bat`.

The autostart task opens no browser window; use the ITAVIDEO shortcut when you want the app in front of you. No VS Code, terminal, or Git Bash needs to be open — the Windows Run key launches everything silently.

## First-time setup on this PC

1. Start **Apache** and **MySQL** in the XAMPP control panel.
2. Double-click **`INSTALL-AND-RUN.bat`**.

`setup.bat` will:

- verify PHP/Node/MySQL;
- generate `.env` with fresh secrets if missing;
- download and SHA-256 verify LiveKit 1.13.11 for Windows into `bin/`;
- install npm workspace dependencies;
- create the `itameet` database/user, apply the schema, seed settings;
- create the administrator account and write credentials to `storage/install-credentials.txt`;
- generate PWA icons and the production frontend bundle.

At the end it prints the app URL and admin email.

> If PowerShell execution policy blocks scripts, use the `.bat` wrappers — they invoke PowerShell with `-ExecutionPolicy Bypass` for that process only.

---

## GitHub auto-sync and contributor updates

Repository: **https://github.com/jtnewtrongrental-byte/ITAVIDEO**

The local checkout is connected to `origin/main`. Two workflows keep it in sync:

### Automatic (recommended)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\github\install-auto-sync.ps1
```

This installs:

- a **scheduled task** that runs every 5 minutes and at logon;
- a **pre-commit secret guard** that refuses `.env`, LiveKit secrets, credentials, binaries, dependencies, and build/runtime output;
- automatic commit of local changes with an `Auto-sync: ...` message;
- `git pull --rebase --autostash origin main` for contributor changes;
- `git push origin main` after a clean rebase.

Check it:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\github\status.ps1
Get-Content storage\logs\github-sync.log -Tail 30
```

Run one sync immediately:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\github\auto-sync.ps1
```

Remove the scheduled task:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\github\uninstall-auto-sync.ps1
```

### Manual contributor pull

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\github\pull-updates.ps1
```

If a rebase conflicts, the auto-sync stops and keeps your local commit. Resolve manually with `git status`, then `git rebase --continue` or `git rebase --abort`.

**Never commit** `.env`, `server/livekit.yaml`, `storage/install-credentials.txt`, `node_modules/`, `assets/`, recordings, uploads, logs, or `bin/livekit-server.exe`. They are ignored and the pre-commit hook blocks them.

### Contributors

See [CONTRIBUTING.md](CONTRIBUTING.md). A CI workflow template is kept at `scripts/github/ci.yml.example`. GitHub Actions is not currently enabled because the repository owner's GitHub account has a billing lock; run the local checks in CONTRIBUTING until that is resolved.

---

## Daily start / stop

```text
INSTALL-AND-RUN.bat  # first run: installs prerequisites, app, autostart, starts
start.bat            # checks the install, starts XAMPP/LiveKit/Node, opens the app
stop.bat             # stops Node + LiveKit; leaves XAMPP running
stop.bat -All        # also asks XAMPP to stop Apache/MySQL
AUTOSTART-ON.bat     # reinstall/repair Windows sign-in autostart
AUTOSTART-OFF.bat    # disable sign-in autostart
```

Logs:

- `storage/logs/php-error.log`
- `storage/logs/livekit.out.log` / `livekit.err.log`
- `storage/logs/realtime.out.log` / `realtime.err.log`

Healthcheck:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\healthcheck.ps1
```

---

## Using ITA Meet

### Host
1. Sign in and click **Start instant meeting** or **Schedule**.
2. Open the room, allow camera/microphone, and click **Ask to join** (hosts are admitted automatically).
3. Use **Invite** to copy the meeting link.
4. Open **People** to admit waiting guests and moderate the room.
5. Use **Chat**, **Polls**, **Q&A**, **Board**, **Record**, and **Breakout rooms** from the control bar.
6. Leave with **Leave only**, or **End for all** to close the room.

### Guest
1. Open the invite link or enter the meeting code.
2. Allow camera/microphone, enter a name and optional passcode.
3. Wait for the host to admit you if the waiting room is enabled.
4. Join chat, vote, ask questions, draw, and react.

### Keyboard shortcuts
`Ctrl + K` quick actions · `M` mute · `V` camera · `S` screen share · `C` chat · `P` people · `H` hand · `W` whiteboard · `F` fullscreen · `Esc` close panels.

---

## Administrator

The seeded administrator is `admin@itameet.local`; the generated password is in `storage/install-credentials.txt`. Change it after first login using the password-reset flow from the admin console.

The admin console provides:
- active users, meetings, meeting minutes, storage, 14-day chart;
- user role/status controls and one-time password reset links;
- meeting list with force-end;
- recording list/download/delete;
- live room counts from LiveKit;
- branding and feature flags;
- audit log and mail outbox.

---

## Configuration

All secrets and service URLs are in `.env` (never committed or served):

```ini
APP_URL=http://localhost/ITAVIDEO
APP_KEY=...
DB_...
LIVEKIT_URL=ws://localhost:7880
LIVEKIT_API_KEY=itameet
LIVEKIT_API_SECRET=...
REALTIME_URL=http://localhost:3001
REALTIME_SERVICE_KEY=...
```

LiveKit configuration is generated at `server/livekit.yaml`; its API key/secret must match `.env`.

After changing branding/settings in the admin console, refresh the page. Some PWA/theme metadata is cached by the browser/service worker; use a hard refresh if needed.

---

## Tests

```powershell
npm run typecheck
npm run test:server
php tests/php/run.php
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\healthcheck.ps1
```

Browser smoke tests (Chrome installed, fake media):

```powershell
node tests/smoke.mjs
node tests/meeting-smoke.mjs
node tests/collab-smoke.mjs
node tests/breakout-smoke.mjs
node tests/media-smoke.mjs
node tests/mobile-smoke.mjs
node tests/admin-smoke.mjs
node tests/security-smoke.mjs
```

Screenshots are written to `storage/screenshots/`.

---

## Security notes

- Passwords use Argon2id; sessions are HttpOnly/SameSite with regeneration on login.
- All state-changing API calls require a CSRF token; login/join/registration are rate-limited.
- LiveKit tokens are signed server-side, expire after 10 minutes, are room-scoped, and never include admin grants.
- Socket clients authenticate with a separate signed token; host actions are re-checked against meeting/host/co-host state.
- LiveKit webhooks are signature-verified.
- Chat, whiteboard, and transcript data are persisted; recording files are stored outside the webroot and served through authenticated endpoints.
- Uploads are limited to 10 MB, MIME-validated, randomly named, and never executable.
- Security headers include CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and HSTS when HTTPS.

---

## Production deployment

The local install uses:

- `http://localhost` (a secure browser context for camera/mic);
- direct Node port 3001 and LiveKit port 7880.

For Internet/LAN use you need:

1. A domain and TLS certificate.
2. HTTPS for Apache, and WSS for Node and LiveKit (reverse proxy).
3. Firewall/NAT rules for LiveKit TCP 7881 and UDP 7882 (or a public TURN setup).
4. `APP_URL`, `LIVEKIT_URL`, `REALTIME_URL`, and CORS origins updated to the public hostnames.
5. LiveKit `turn` enabled with a valid certificate if participants are behind strict NATs.
6. `APP_DEBUG=false`, real secrets, and a database backup schedule.

> Camera/microphone access is blocked on `http://` origins other than `localhost`. LAN testing over plain HTTP will not prompt for devices.

Do not expose `.env`, `server/`, `src/`, `storage/`, `bin/`, or `database/`; the project `.htaccess` blocks them.

---

## License and donation

ITA Meet is licensed under the **ITA Meet Donation-Required Source-Available License (DRSL) v1.0**.

- Evaluation: 14 days free.
- Personal use after evaluation: minimum **USD 20** donation.
- Commercial/organizational use: minimum **USD 100** donation per organization.
- Agency/reseller/SaaS/hosting/client deployment: minimum **USD 250** donation per organization.
- Redistribution must keep `LICENSE` and `DONATE.md` and make the donation requirement clear.

Donate: [DONATE.md](DONATE.md) · [PayPal](https://www.paypal.com/donate/?business=jerry1.tou%40gmail.com&item_name=ITA%20Meet%20license%20donation) · bank/Wise details by email.

If you do not agree to these terms, do not clone, deploy, or use the software. This is a source-available license, not an OSI open-source license.

---

## Known limitations

- Native App Store/Play Store binaries are not included. The PWA installs on desktop and mobile.
- Server-side Egress/MP4 recording is not used on Windows. Recording runs in the host's browser; if the host closes the tab, recording stops.
- Live captions depend on the browser speech service, are opt-in, and are experimental. They work best in Chrome/Edge.
- Background blur depends on browser support for `Insertable Streams`/track processors.
- No SIP/phone dial-in, RTMP livestreaming, SSO, or billing. Meeting intelligence is local heuristic analysis, not an external LLM, so there is no per-token AI cost and no audio upload.
- Email is disabled by default because no SMTP is configured; reset/invite links appear in the admin mail outbox and as copyable links.
- Scale depends on the host machine and bandwidth. LiveKit is an SFU, but this single-node Windows setup is not a Zoom-scale deployment.

---

## Project layout

```text
ITAVIDEO/
├─ INSTALL-AND-RUN.bat, start.bat, stop.bat, AUTOSTART-ON.bat, AUTOSTART-OFF.bat
├─ .htaccess, index.php, manifest.php, sw.js
├─ api/index.php                 # REST front controller
├─ src/                          # PHP support, services, controllers
├─ frontend/src/                 # React pages, components, hooks, stores
├─ server/src/                   # Socket.IO + LiveKit webhook/moderation
├─ database/schema.sql
├─ scripts/                      # bootstrap, setup, start, stop, autostart, healthcheck, icons
├─ tests/                        # browser smoke tests
├─ storage/                      # uploads, recordings, logs, run state
├─ assets/                       # generated Vite bundle
└─ bin/                          # verified LiveKit Windows binary
```
