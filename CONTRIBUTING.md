# Contributing to ITA Meet

Thanks for improving ITA Meet. Please read the license and donation terms before using or redistributing the code.

## License and donation

This repository is **source-available**, not OSI open source. Downloading or using it requires a donation after the 14-day evaluation period. See [LICENSE](LICENSE) and [DONATE.md](DONATE.md).

By contributing, you agree that your contribution is licensed to the project owner under the same terms and that you have the right to submit it. Do not contribute code copied from a project whose license is incompatible with this repository.

## Pull contributor updates

When someone pushes to GitHub, fetch their work with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\github\pull-updates.ps1
```

The local auto-sync task also pulls every five minutes and rebases local commits on top of `origin/main`.

## Development setup

1. Install XAMPP and start Apache + MySQL.
2. Run `setup.bat`.
3. Run `start.bat`.
4. Open http://localhost/ITAVIDEO.

The generated `.env`, `server/livekit.yaml`, `storage/install-credentials.txt`, downloaded binaries, dependencies, build output, recordings, and logs are intentionally ignored by Git. Never commit them.

## Before opening a pull request

```powershell
npm run typecheck
npm run test:server
php tests/php/run.php
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\healthcheck.ps1
```

For UI changes, run the relevant Playwright smoke tests (Chrome required):

```powershell
node tests/meeting-smoke.mjs
node tests/collab-smoke.mjs
node tests/breakout-smoke.mjs
node tests/media-smoke.mjs
node tests/mobile-smoke.mjs
node tests/security-smoke.mjs
```

## Branch and commit style

- Branch from `main`.
- Keep commits focused.
- Use clear messages such as `feat: add waiting-room count` or `fix: prevent duplicate Q&A entry`.
- Do not force-push `main`.
- Keep both `.php` and `.ts/.tsx` lint/typecheck clean.

## Secrets

If a secret is accidentally committed, rotate it immediately. The pre-commit hook blocks known protected paths, but it is a safety net, not a substitute for care.
