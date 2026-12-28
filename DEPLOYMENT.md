# Deployment Target Mapping

- **Repository:** `admagicpro/Storevix`
- **Status:** `Non-Cloudflare (Legacy VPS / Replit setup)`
- **Hosting Provider:** `Hostinger VPS + PM2` (legacy `.replit` config present)
- **Production Branch:** `main`
- **Configured Domain:** `https://storevix.com` *(last check `2026-12-28`: unreachable `000`; `storevix.replit.app` returned `404`)*
- **Deploy Method:** Manual `deploy.sh` / PM2 (`ecosystem.config.js`); no GitHub Actions workflows
- **Build Command:** `tsx script/build.ts` (output: `dist/public`)
- **Database / Env (names only):** `DATABASE_URL` (Neon PostgreSQL), `SESSION_SECRET` — **never commit values**
- **Last Verified:** `2026-12-28`
