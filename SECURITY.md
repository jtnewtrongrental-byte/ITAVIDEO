# Security policy

## Reporting a vulnerability

Email **jtnewtrong.rental@gmail.com** with:

- the affected version or commit;
- steps to reproduce;
- impact and any suggested fix.

Please do not open a public issue for an unfixed vulnerability. You will receive an acknowledgement when possible.

## Supported version

Security fixes target the latest `main` branch. Older copies and third-party deployments are the responsibility of their operators.

## Deployment reminders

- Set `APP_DEBUG=false` in production.
- Use HTTPS/WSS and a real LiveKit TURN configuration for Internet access.
- Never commit `.env`, `server/livekit.yaml`, `storage/install-credentials.txt`, recordings, or uploads.
- Change the seeded administrator password before real use.
- Keep Apache, PHP, Node, LiveKit, and MariaDB patched.

## License and donation

This repository is source-available under the donation-required license in [LICENSE](LICENSE). Using it requires a donation after the evaluation period; see [DONATE.md](DONATE.md).
