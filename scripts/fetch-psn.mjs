/**
 * PSN Wrap-Up 2026 — local data fetcher (cross-account lookup).
 *
 * Authenticates with an NPSSO token from a non-restricted account (e.g. PL),
 * resolves the public profile of TARGET_PSN_ID via makeUniversalSearch, then
 * pulls that account's played games, trophy titles and per-title trophies.
 * Computes 2026 stats and writes public/data/wrapup-2026.json for the frontend.
 *
 * Usage:  set PSN_NPSSO + TARGET_PSN_ID in .env, then  npm run fetch-data
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  exchangeNpssoForAccessCode,
  exchangeAccessCodeForAuthTokens,
  makeUniversalSearch,
  getProfileFromAccountId,
  getUserTrophyProfileSummary,
  getUserPlayedGames,
  getUserTitles,
  getTitleTrophies,
  getTitleTrophyGroups,
  getUserTrophiesEarnedForTitle,
} from 'psn-api';

const YEAR = 2026;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PAGE_SIZE = 100;
const OUT_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/wrapup-2026.json');
const ASSET_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/assets');

const PLATFORMS = { ps5_native_game: 'PS5', ps4_game: 'PS4', pspc_game: 'PC' };

const NPPSO_HELP = `
How to get (or refresh) an NPSSO token — full guide in README section 1:
  The token must come from an account whose Sony web login works (a non-restricted
  region such as PL/UK); that account only authenticates the API calls.
  1. Sign in on that account, then open https://ca.account.sony.com/api/v1/ssocookie
     in the same window — or copy the "npsso" cookie from DevTools > Application
     > Cookies (.account.sony.com / .sonyentertainmentnetwork.com).
  An "invalid_grant / Invalid login" response means no live SSO session cookie
  exists for that account — repeat the login, then retry.
TARGET_PSN_ID in .env is the public online ID of the account to report on; its
Gaming History and Trophies must be set to "Anyone" on PSN.
`;

function fail(message, help = false) {
  console.error(`\n[psn-wrap-up] ${message}${help ? `\n${NPPSO_HELP}` : ''}\n`);
  process.exit(1);
}

function isPrivacyError(err) {
  const msg = String(err?.message || err);
  return /\b403\b|forbidden|privacy/i.test(msg) || err?.status === 403 || err?.statusCode === 403;
}

function failPrivacy(err, what) {
  console.error(
    `\n[psn-wrap-up] Sony refused the request for "${what}" (${err?.message || err}).
The target account's privacy settings are blocking it. On the TARGET PSN account open
Settings > User > Privacy Settings and set Gaming History and Trophies to "Anyone",
then run npm run fetch-data again.\n`
  );
  process.exit(1);
}

/* ---------------- helpers ---------------- */

function inYear(iso, year = YEAR) {
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.getUTCFullYear() === year;
}

/** "PT228H56M33S" (ISO 8601 duration) -> decimal hours. */
function parseDurationHours(iso) {
  if (typeof iso !== 'string') return 0;
  const m = iso.match(/^P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!m) return 0;
  const n = (s) => Number(s || 0);
  return n(m[1]) * 24 + n(m[2]) + n(m[3]) / 60 + n(m[4]) / 3600;
}

function parseRate(rate) {
  const r = parseFloat(rate);
  return Number.isFinite(r) ? r : null;
}

const round1 = (x) => Math.round(x * 10) / 10;

/** Generic offset/totalItemCount paginator (PSN pages cap at ~100 per call). */
async function paginate(fetchPage, maxPages = 80) {
  const items = [];
  let offset = 0;
  for (let page = 0; page < maxPages; page++) {
    const res = await fetchPage(offset);
    const batch = res?.titles ?? res?.trophies ?? res?.trophyTitles ?? [];
    items.push(...batch);
    const total = res?.totalItemCount ?? items.length;
    if (batch.length === 0 || items.length >= total) break;
    const next = res?.nextOffset;
    offset = Number.isFinite(next) ? next : offset + batch.length;
  }
  return items;
}

function bestAvatarUrl(avatars) {
  if (!Array.isArray(avatars) || avatars.length === 0) return '';
  const scored = avatars.map((a) => {
    const m = /(\d+)\s*x\s*(\d+)/i.exec(a?.size || '');
    return { url: a?.url || '', px: m ? Number(m[1]) * Number(m[2]) : 0 };
  });
  scored.sort((a, b) => b.px - a.px);
  return scored[0].url;
}

/**
 * Mirror a remote image into public/data/assets and return the site-relative path.
 * Some PSN CDNs are unreachable from certain networks (and http: avatars are mixed
 * content on the https site), so bundling makes the page self-contained. On failure
 * the original URL is kept and the frontend falls back to its local artwork.
 */
async function downloadAsset(url, name) {
  if (!/^https?:/i.test(url)) return url;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const ext = (url.match(/\.(png|jpe?g|webp)(?:\?|$)/i)?.[1] || 'png').toLowerCase();
    const file = `${name}.${ext}`;
    mkdirSync(ASSET_DIR, { recursive: true });
    writeFileSync(resolve(ASSET_DIR, file), buf);
    return `assets/${file}`;
  } catch (err) {
    console.warn(`      Warning: could not bundle ${name} (${err?.message || err}); keeping the remote URL.`);
    return url;
  }
}

/* ---------------- fetch & compute ---------------- */

async function main() {
  const npsso = process.env.PSN_NPSSO;
  if (!npsso || npsso === 'your_64_char_npsso_token_here') {
    fail('PSN_NPSSO is missing. Copy .env.example to .env and set a token from a working (non-restricted) account.', true);
  }
  if (!/^[0-9a-f]{64}$/i.test(npsso)) {
    console.warn('[psn-wrap-up] Warning: PSN_NPSSO does not look like a 64-character hex token — continuing anyway.\n');
  }
  const targetId = (process.env.TARGET_PSN_ID || '').trim();

  console.log('[1/6] Exchanging NPSSO for an access token…');
  let auth;
  try {
    const accessCode = await exchangeNpssoForAccessCode(npsso);
    const tokens = await exchangeAccessCodeForAuthTokens(accessCode);
    auth = { accessToken: tokens.accessToken };
  } catch (err) {
    fail(`NPSSO exchange failed (${err?.message || err}). The token is expired/invalid, or belongs to an account whose web login is broken — use a token from a working (e.g. PL) account.`, true);
  }

  console.log('[2/6] Resolving target account…');
  let accountId;
  let onlineId;
  let avatarUrl;
  if (targetId) {
    let search;
    try {
      search = await makeUniversalSearch(auth, targetId, 'SocialAllAccounts');
    } catch (err) {
      fail(`makeUniversalSearch failed for "${targetId}" (${err?.message || err}).`);
    }
    const results = (search?.domainResponses ?? []).flatMap((d) => d?.results ?? []);
    const hit =
      results.find((r) => (r?.socialMetadata?.onlineId || '').toLowerCase() === targetId.toLowerCase()) ??
      results[0];
    if (!hit?.socialMetadata?.accountId) {
      fail(`No user found for TARGET_PSN_ID "${targetId}". Check the spelling — it must be the online ID (not an e-mail) of a public PSN account.`);
    }
    accountId = hit.socialMetadata.accountId;
    onlineId = hit.socialMetadata.onlineId;
    avatarUrl = hit.socialMetadata.avatarUrl || '';
    console.log(`      target: ${onlineId} (accountId ${accountId})`);
  } else {
    accountId = 'me';
    try {
      const profile = await getProfileFromAccountId(auth, 'me');
      onlineId = profile.onlineId;
      avatarUrl = bestAvatarUrl(profile.avatars);
    } catch (err) {
      fail(`Could not load the authenticating account's own profile (${err?.message || err}).`);
    }
    console.log(`      target: ${onlineId} (self — TARGET_PSN_ID not set)`);
  }

  console.log('[3/6] Fetching trophy summary and played games…');
  let trophySummary;
  try {
    trophySummary = await getUserTrophyProfileSummary(auth, accountId);
  } catch (err) {
    if (isPrivacyError(err)) failPrivacy(err, 'trophy summary');
    fail(`getUserTrophyProfileSummary failed (${err?.message || err}).`);
  }

  let playedGames;
  try {
    playedGames = await paginate((offset) =>
      getUserPlayedGames(auth, accountId, { limit: PAGE_SIZE, offset })
    );
  } catch (err) {
    if (isPrivacyError(err)) failPrivacy(err, 'played games');
    fail(`getUserPlayedGames failed (${err?.message || err}).`);
  }
  const played2026 = playedGames.filter((g) => inYear(g.lastPlayedDateTime));
  if (played2026.length === 0) {
    console.warn(`      Warning: no games with a 2026 lastPlayedDateTime — set the target account's Gaming History to "Anyone" and check it has 2026 activity.`);
  }

  // Merge same-concept entries (e.g. PS4 + PS5 versions of one game), summing hours/plays.
  const byConcept = new Map();
  for (const g of played2026) {
    const key = g.concept?.id != null ? `c${g.concept.id}` : g.titleId;
    const hours = parseDurationHours(g.playDuration);
    const existing = byConcept.get(key);
    if (!existing) {
      byConcept.set(key, { ...g, mergedHours: hours, mergedPlays: g.playCount ?? 0 });
    } else {
      existing.mergedHours += hours;
      existing.mergedPlays += g.playCount ?? 0;
      if ((g.lastPlayedDateTime || '') > (existing.lastPlayedDateTime || '')) existing.lastPlayedDateTime = g.lastPlayedDateTime;
    }
  }
  const merged = [...byConcept.values()];
  const totalHours2026 = merged.reduce((s, g) => s + g.mergedHours, 0);

  console.log('[4/6] Fetching trophy titles…');
  let trophyTitles;
  try {
    trophyTitles = await paginate((offset) => getUserTitles(auth, accountId, { limit: PAGE_SIZE, offset }));
  } catch (err) {
    if (isPrivacyError(err)) failPrivacy(err, 'trophy titles');
    fail(`getUserTitles failed (${err?.message || err}).`);
  }
  const titles2026 = trophyTitles.filter((t) => inYear(t.lastUpdatedDateTime));
  if (titles2026.length === 0) {
    console.warn(`      Warning: no trophy titles with 2026 activity — set the target account's Trophies to "Anyone" on PSN.`);
  }
  console.log(`      ${titles2026.length} title(s) with trophy activity updated in ${YEAR}.`);

  console.log('[5/6] Fetching 2026 trophies per title…');
  const trophies2026 = [];
  for (const title of titles2026) {
    try {
      let groupIds = ['default'];
      if (title.hasTrophyGroups) {
        const groups = (await getTitleTrophyGroups(auth, title.npCommunicationId)).trophyGroups ?? [];
        if (groups.length > 0) groupIds = groups.map((g) => g.trophyGroupId);
      }

      for (const groupId of groupIds) {
        const [earned, defs] = await Promise.all([
          paginate((offset) =>
            getUserTrophiesEarnedForTitle(auth, accountId, title.npCommunicationId, groupId, {
              npServiceName: title.npServiceName,
              limit: PAGE_SIZE,
              offset,
            })
          ),
          paginate((offset) =>
            getTitleTrophies(auth, title.npCommunicationId, groupId, {
              npServiceName: title.npServiceName,
              limit: PAGE_SIZE,
              offset,
            })
          ),
        ]);
        const defById = new Map(defs.map((t) => [t.trophyId, t]));
        for (const t of earned) {
          if (!t.earned || !inYear(t.earnedDateTime)) continue;
          const def = defById.get(t.trophyId);
          trophies2026.push({
            trophyId: t.trophyId,
            name: def?.trophyName || `Trophy #${t.trophyId}`,
            iconUrl: def?.trophyIconUrl || '',
            type: t.trophyType,
            earnedAt: t.earnedDateTime,
            earnedRate: parseRate(t.trophyEarnedRate),
            game: title.trophyTitleName,
          });
        }
      }
    } catch (err) {
      console.warn(`      Warning: skipping "${title.trophyTitleName}" (${err?.message || err}).`);
    }
  }
  if (trophies2026.length === 0) {
    console.warn(`      Warning: 0 trophies earned in ${YEAR} — if the target has 2026 trophy activity, its Trophies list must be public ("Anyone").`);
  }

  // Rank by trophies earned in 2026: PSN publishes no per-year playtime, and
  // lifetime hours alone let an old favorite outrank the games actually played
  // in 2026 (hours stay on the card as a clearly-labeled secondary figure).
  const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const trophiesByGame = new Map();
  for (const t of trophies2026) {
    const k = normName(t.game);
    if (k.length >= 4) trophiesByGame.set(k, (trophiesByGame.get(k) || 0) + 1);
  }
  // trophy titles and store names differ ("Devil May Cry" vs "Devil May Cry 5"),
  // so accept prefix matches in either direction once names are long enough
  const matchKey = (k) => {
    if (!k || k.length < 4) return null;
    if (trophiesByGame.has(k)) return k;
    for (const tk of trophiesByGame.keys()) {
      if (tk.startsWith(k) || k.startsWith(tk)) return tk;
    }
    return null;
  };
  const matchedKeys = new Set();
  const ranked = merged
    .map((g) => {
      const tk = matchKey(normName(g.localizedName || g.name));
      const count = tk ? trophiesByGame.get(tk) : 0;
      if (tk) matchedKeys.add(tk);
      return { g, count };
    })
    .sort((a, b) => b.count - a.count || b.g.mergedHours - a.g.mergedHours)
    .slice(0, 5);
  const unmatched = [...trophiesByGame.keys()].filter((k) => !matchedKeys.has(k));
  if (unmatched.length > 0) {
    console.warn(`      Note: ${unmatched.length} title(s) with 2026 trophies did not name-match a 2026 played game: ${unmatched.slice(0, 5).join(', ')}`);
  }
  const topGames = ranked.map(({ g, count }, i) => ({
    rank: i + 1,
    name: g.localizedName || g.name,
    imageUrl: g.imageUrl || '',
    platform: PLATFORMS[g.category] || 'Other',
    playCount: g.mergedPlays,
    hours: round1(g.mergedHours),
    trophies2026: count,
    sharePct: trophies2026.length > 0 ? round1((count / trophies2026.length) * 100) : 0,
    lastPlayed: g.lastPlayedDateTime || null,
  }));

  console.log('[6/6] Computing 2026 stats and bundling images…');
  avatarUrl = await downloadAsset(avatarUrl, 'avatar');
  for (const g of topGames) {
    if (g.imageUrl) g.imageUrl = await downloadAsset(g.imageUrl, `cover-${g.rank}`);
  }
  const byType = { platinum: 0, gold: 0, silver: 0, bronze: 0 };
  const monthly = MONTHS.map((month) => ({ month, count: 0 }));
  for (const t of trophies2026) {
    if (t.type in byType) byType[t.type] += 1;
    const d = new Date(t.earnedAt);
    if (!Number.isNaN(d.getTime())) monthly[d.getUTCMonth()].count += 1;
  }

  const sortedByDate = [...trophies2026].sort((a, b) => new Date(a.earnedAt) - new Date(b.earnedAt));
  const withRate = trophies2026.filter((t) => t.earnedRate != null);
  const rarest = [...withRate].sort((a, b) => a.earnedRate - b.earnedRate || new Date(a.earnedAt) - new Date(b.earnedAt))[0];
  const milestone = (t) =>
    t && { name: t.name, game: t.game, iconUrl: t.iconUrl, type: t.type, earnedAt: t.earnedAt, earnedRate: t.earnedRate };

  const peak = monthly.reduce((best, m) => (m.count > (best?.count ?? -1) ? m : best), null);

  const data = {
    meta: {
      year: YEAR,
      generatedAt: new Date().toISOString(),
      source: 'psn-api',
      playtimeNote:
        'PSN publishes no per-year playtime: games are ranked by trophies earned in 2026, and hours are the cumulative lifetime totals PSN reports for each title.',
    },
    profile: {
      onlineId,
      avatarUrl,
      trophyLevel: Number(trophySummary.trophyLevel) || 0,
      nextLevelProgress: trophySummary.progress ?? 0,
      lifetimeTrophies: trophySummary.earnedTrophies,
    },
    summary: {
      gamesPlayed2026: merged.length,
      totalHours2026: round1(totalHours2026),
      trophiesEarned2026: trophies2026.length,
      byType,
      peakMonth: peak && peak.count > 0 ? peak.month : null,
    },
    topGames,
    milestones: {
      first: milestone(sortedByDate[0]),
      rarest: milestone(rarest),
      latest: milestone(sortedByDate[sortedByDate.length - 1]),
    },
    monthly,
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

  console.log(`
Done — wrote ${OUT_PATH}
  account: ${onlineId}
  games played in ${YEAR}: ${data.summary.gamesPlayed2026}
  tracked hours (lifetime totals): ${data.summary.totalHours2026}
  trophies earned in ${YEAR}: ${data.summary.trophiesEarned2026} (${byType.platinum}P / ${byType.gold}G / ${byType.silver}S / ${byType.bronze}B)
  peak month: ${data.summary.peakMonth ?? 'n/a'}

Next: review the page with \`npm run dev\`, then publish with \`npm run deploy\`.`);
}

main().catch((err) => {
  console.error(`\n[psn-wrap-up] Unexpected failure: ${err?.stack || err}`);
  process.exit(1);
});