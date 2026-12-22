/**
 * PSN Wrap-Up 2026 — local data fetcher.
 *
 * Authenticates with your private NPSSO cookie, pulls profile, played games,
 * trophy titles and per-title trophies from PSN, computes 2026 stats, and
 * writes the static file public/data/wrapup-2026.json consumed by the frontend.
 *
 * Usage:  cp .env.example .env   (paste your NPSSO)   then   npm run fetch-data
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  exchangeNpssoForAccessCode,
  exchangeAccessCodeForAuthTokens,
  getAccountDevices,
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

const PLATFORMS = { ps5_native_game: 'PS5', ps4_game: 'PS4', pspc_game: 'PC' };

const NPPSO_HELP = `
How to get (or refresh) an NPSSO token — full guide in README section 1:
  1. In a private window, open https://ca.account.sony.com/api/v1/ssocookie and sign in
     on the Sony page it redirects to (not the playstation.com homepage widget).
  2. Or sign in at https://my.account.sony.com/ or https://store.playstation.com/,
     then reopen the ssocookie URL in the same window.
  3. Or copy the "npsso" cookie from DevTools > Application > Cookies.
An "invalid_grant / Invalid login" response means no live SSO session cookie exists —
repeat the steps, then put the value in .env as PSN_NPSSO=...
`;

function fail(message) {
  console.error(`\n[psn-wrap-up] ${message}\n${NPPSO_HELP}`);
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

/* ---------------- fetch & compute ---------------- */

async function main() {
  const npsso = process.env.PSN_NPSSO;
  if (!npsso || npsso === 'your_64_char_npsso_token_here') {
    fail('PSN_NPSSO is missing. Copy .env.example to .env and set your NPSSO token.');
  }
  if (!/^[0-9a-f]{64}$/i.test(npsso)) {
    console.warn('[psn-wrap-up] Warning: PSN_NPSSO does not look like a 64-character hex token — continuing anyway.\n');
  }

  console.log('[1/6] Exchanging NPSSO for an access token…');
  let auth;
  try {
    const accessCode = await exchangeNpssoForAccessCode(npsso);
    const tokens = await exchangeAccessCodeForAuthTokens(accessCode);
    auth = { accessToken: tokens.accessToken };
  } catch (err) {
    fail(`NPSSO exchange failed (${err?.message || err}). Your token is likely expired or invalid.`);
  }

  console.log('[2/6] Fetching profile and trophy summary…');
  const { accountId } = await getAccountDevices(auth);
  const profile = await getProfileFromAccountId(auth, accountId);
  const trophySummary = await getUserTrophyProfileSummary(auth, accountId);
  console.log(`      onlineId: ${profile.onlineId} (accountId ${accountId})`);

  console.log('[3/6] Fetching played games…');
  const playedGames = await paginate((offset) =>
    getUserPlayedGames(auth, 'me', { limit: PAGE_SIZE, offset })
  );
  const played2026 = playedGames.filter((g) => inYear(g.lastPlayedDateTime));
  if (played2026.length === 0) {
    console.warn('      Warning: no games with a 2026 lastPlayedDateTime — check that your gaming activity is public on PSN.');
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
  const topGames = [...merged]
    .sort((a, b) => b.mergedHours - a.mergedHours)
    .slice(0, 5)
    .map((g, i) => ({
      rank: i + 1,
      name: g.localizedName || g.name,
      imageUrl: g.imageUrl || '',
      platform: PLATFORMS[g.category] || 'Other',
      playCount: g.mergedPlays,
      hours: round1(g.mergedHours),
      sharePct: totalHours2026 > 0 ? round1((g.mergedHours / totalHours2026) * 100) : 0,
      lastPlayed: g.lastPlayedDateTime || null,
    }));

  console.log('[4/6] Fetching trophy titles…');
  const trophyTitles = await paginate((offset) => getUserTitles(auth, 'me', { limit: PAGE_SIZE, offset }));
  const titles2026 = trophyTitles.filter((t) => inYear(t.lastUpdatedDateTime));
  console.log(`      ${titles2026.length} title(s) with trophy activity updated in ${YEAR}.`);

  console.log('[5/6] Fetching 2026 trophies per title…');
  const trophies2026 = [];
  for (const title of titles2026) {
    try {
      const groupIds = title.hasTrophyGroups
        ? (await getTitleTrophyGroups(auth, title.npCommunicationId)).trophyGroups.map((g) => g.trophyGroupId)
        : ['default'];

      for (const groupId of groupIds) {
        const [earned, defs] = await Promise.all([
          paginate((offset) =>
            getUserTrophiesEarnedForTitle(auth, 'me', title.npCommunicationId, groupId, {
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

  console.log('[6/6] Computing 2026 stats…');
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
        'Playtime is the cumulative lifetime total PSN reports for each title you played in 2026 — not just the hours spent inside 2026.',
    },
    profile: {
      onlineId: profile.onlineId,
      avatarUrl: bestAvatarUrl(profile.avatars),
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