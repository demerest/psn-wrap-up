# PSN Wrap-Up 2026

A personal, PlayStation-themed recap of your 2026 year on PlayStation Network:
games played, tracked hours, trophies earned by month, milestone trophies, and a
shareable PNG recap card.

**Live site:** https://demerest.github.io/psn-wrap-up/

## How it works

GitHub Pages can only host static files, and Sony's PSN APIs block browser CORS
requests and need a private 64-character `NPSSO` cookie — so the project is split in two:

| Part | What it does |
| --- | --- |
| `scripts/fetch-psn.mjs` | Runs **locally** (`npm run fetch-data`) with the [`psn-api`](https://www.npmjs.com/package/psn-api) package. Authenticates with an NPSSO token from a working (non-restricted, e.g. PL) account, resolves the public profile of `TARGET_PSN_ID` via universal search, pulls that account's played games + trophy titles/trophies, filters everything to 2026, and writes `public/data/wrapup-2026.json` plus the exhaustive `public/data/wrapup-2026-detail.json`. |
| This static site (Vite) | Reads `data/wrapup-2026.json` at runtime and falls back to `data/wrapup-mock.json` (demo data) when no live fetch exists yet. Deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`. |

Your NPSSO token never leaves your machine and is never committed (`.env` is gitignored).

> **Note on hours:** PSN only exposes *cumulative lifetime* playtime per title, so
> "2026 hours" means the lifetime totals of the titles you played during 2026 —
> the page says so in its metadata note.

## 1. Get an NPSSO token (from a working account)

Sony's web login is broken for some account regions — on RU accounts the
playstation.com homepage shows "not logged in" right after login and the
`ssocookie` endpoint answers `{"error":"invalid_grant"}`. The workaround this
project uses: authenticate with an account whose web login **works** (e.g. PL/UK)
and query the RU account's *public* profile cross-account. The token's owner does
not have to be the account you report on.

To get a token from a working account, work through these in order, each in a
**private/incognito window**:

1. **Sign in on the SSO page itself.** Open <https://ca.account.sony.com/api/v1/ssocookie>
   *first*: unauthenticated it redirects to Sony's sign-in page. Log in **there**, not via
   the playstation.com homepage widget. You should land back on `{"npsso": "..."}`.
2. **Sign in on another Sony property, then retry.** Log in at
   <https://my.account.sony.com/> (account management) or <https://store.playstation.com/>,
   then reopen the ssocookie URL in the same window.
3. **Copy the cookie straight from the browser.** After any successful login, open
   DevTools → Application → Cookies and look for a cookie named `npsso` (under
   `.account.sony.com` / `.sonyentertainmentnetwork.com`). Its value *is* the token.
4. **Change the variables.** Different browser, extensions off (ad/privacy blockers can
   drop the session cookies), cookies allowed for `*.sonyentertainmentnetwork.com`.

The token is equivalent to your password and expires after roughly two months — refresh
it the same way whenever a fetch starts failing with an auth error.

Then set the target in `.env`: `TARGET_PSN_ID` is the public online ID of the account
to report on (your RU account). On **that** account, set **Gaming History** and
**Trophies** to **"Anyone"** (Settings → User → Privacy Settings) — private lists come
back empty or as 403s.

## 2. Set up

```bash
npm install
cp .env.example .env    # then set PSN_NPSSO=<token from a working account>
                        # and TARGET_PSN_ID=<public online ID to report on>
```

## 3. Preview the site

```bash
npm run dev             # http://localhost:5173/psn-wrap-up/  (demo data until you fetch)
npm run build           # production build into dist/
npm run preview         # serve the production build locally
```

## 4. Fetch your real 2026 data

```bash
npm run fetch-data
```

This rewrites `public/data/wrapup-2026.json` (what the site renders) and
`public/data/wrapup-2026-detail.json` (an exhaustive 2026 dataset for a future
deep-stats page: every trophy with rarity/hidden/reward metadata, per-game
2026 rollups joined to lifetime trophy-set progress, and derived rhythm/rarity
aggregates) for the account named by `TARGET_PSN_ID` (or your own account if
that variable is empty). The site automatically prefers the live data over the
demo data. If the target account's trophy list or gaming activity is private on
PSN, the corresponding sections come back empty or the fetch stops with a 403
hint — set Gaming History and Trophies to "Anyone" on the target account first.

## 5. Deploy

```bash
npm run deploy          # stages, commits, pushes to main; Actions redeploys Pages
```

Or manually: `git add public/data/wrapup-2026.json && git commit -m "data" && git push`.
Watch the run under the **Actions** tab; the site updates at the URL above (~1 min).

## Project layout

```
scripts/fetch-psn.mjs        # local PSN → JSON pipeline (psn-api + dotenv)
scripts/deploy.mjs           # commit + push helper for npm run deploy
public/data/wrapup-mock.json # demo dataset (same schema as live data)
public/data/wrapup-2026.json # generated by fetch-data (committed when updated)
public/data/wrapup-2026-detail.json # exhaustive 2026 dataset (deep-stats page input)
src/main.js, src/styles.css  # frontend
.github/workflows/deploy.yml # build + GitHub Pages deploy on push to main
```

## Troubleshooting

- **PowerShell: "выполнение сценариев отключено" on `npm.ps1`** — the Windows execution
  policy blocks npm's PowerShell shim, not npm itself. Run `npm.cmd run fetch-data`
  (or `cmd /c "npm run fetch-data"`), or allow local scripts once with
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **`invalid_grant` / "Invalid login" from ssocookie** — no live SSO session cookie for
  that account; see §1. On RU accounts the web login is broken server-side, so take the
  token from an account whose login works (e.g. PL/UK) and use `TARGET_PSN_ID` for the
  account you report on.
- **403 / privacy error during a fetch** — the target account's Gaming History or Trophies
  are not public; set both to "Anyone" (Settings → User → Privacy Settings) and re-run.
- **Sections empty after a successful fetch** — make the target account's trophy list and
  gaming activity public on PSN; private lists return nothing.