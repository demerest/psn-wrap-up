import './styles.css';
import { toPng } from 'html-to-image';

const BASE = import.meta.env.BASE_URL;

/* fetch-time bundled images are stored site-relative ("assets/cover-1.png") */
const assetUrl = (u) => (!u || /^https?:/i.test(u) ? u : `${BASE}data/${u}`);

/* ------------------------------------------------------------------ */
/* data loading: live 2026 fetch first, mock fallback                  */
/* ------------------------------------------------------------------ */

async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

async function loadData() {
  try {
    const data = await loadJSON(`${BASE}data/wrapup-2026.json`);
    if (data && data.summary && Array.isArray(data.topGames)) return { data, demo: false };
    throw new Error('live data malformed');
  } catch {
    return { data: await loadJSON(`${BASE}data/wrapup-mock.json`), demo: true };
  }
}

/* ------------------------------------------------------------------ */
/* small helpers                                                        */
/* ------------------------------------------------------------------ */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtHours = (h) => (Math.round((Number(h) || 0) * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });
const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-US');

function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return esc(iso || '');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function hueFromName(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

const initials = (name) =>
  String(name || '?')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';

/* stylized trophy medal, per tier */
function medalSVG(type, size = 46) {
  const palettes = {
    platinum: ['#e8f7ff', '#8fb8d8', '#5d87ab'],
    gold: ['#ffe27a', '#e3b23c', '#a37a1c'],
    silver: ['#eef3f9', '#b9c6d6', '#7e8da1'],
    bronze: ['#f0b27a', '#c07f42', '#8a5527'],
  };
  const [light, mid, dark] = palettes[type] || palettes.bronze;
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${esc(type)} trophy">
    <path d="M18 6h28v4h8v8c0 7-5 12-12 13l-2 1c-1 3-3 5-6 6v6h8l2 10H20l2-10h8v-6c-3-1-5-3-6-6l-2-1C15 30 10 25 10 18v-8h8V6zm-2 8h-2v4c0 3 2 5 4 6l1 1-3-11zm32 0l-3 11 1-1c2-1 4-3 4-6v-4h-2z" fill="${mid}"/>
    <path d="M22 10h20v14c0 7-4 12-10 14-6-2-10-7-10-14V10z" fill="${light}"/>
    <path d="M26 14h6v18c-4-2-6-6-6-12v-6z" fill="${dark}" opacity="0.35"/>
    <rect x="22" y="52" width="20" height="4" rx="2" fill="${dark}"/>
  </svg>`;
}

const iconGamepad = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 7h9a5.5 5.5 0 0 1 5.4 6.6l-.5 2.6a3 3 0 0 1-5.3 1.3L14.6 16h-5.2l-1.5 1.5a3 3 0 0 1-5.3-1.3l-.5-2.6A5.5 5.5 0 0 1 7.5 7zM6 10v1.5H4.5v2H6V15h2v-1.5h1.5v-2H8V10H6zm10.2.3a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zm-2.4 2.4a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"/></svg>`;
const iconClock = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 4h-2v7.2l5.4 3.2 1-1.7-4.4-2.6V6z"/></svg>`;
const iconTrophy = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v2h4v3a5 5 0 0 1-4.6 5c-.7 1.6-2 2.8-3.4 3.3V19h4l1 3H5l1-3h4v-2.7c-1.5-.5-2.7-1.7-3.4-3.3A5 5 0 0 1 2 8V5h4V3zm0 4H4v1a3 3 0 0 0 2 2.8V7zm12 0v3.8A3 3 0 0 0 20 8V7h-2z"/></svg>`;
const iconDownload = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3h2v10.6l3.3-3.3 1.4 1.4L12 17.4l-5.7-5.7 1.4-1.4L11 13.6V3zM5 19h14v2H5v-2z"/></svg>`;

function avatarHTML(profile, cls = '') {
  if (profile?.avatarUrl) {
    return `<img class="avatar ${cls}" src="${esc(assetUrl(profile.avatarUrl))}" alt="" referrerpolicy="no-referrer"
      onerror="this.outerHTML='<div class=&quot;avatar-fallback ${cls}&quot;>${esc(initials(profile.onlineId))}</div>'" />`;
  }
  return `<div class="avatar-fallback ${cls}">${esc(initials(profile?.onlineId))}</div>`;
}

function coverHTML(game, cls) {
  const hue = hueFromName(game.name);
  const bg = `background:linear-gradient(135deg,hsl(${hue} 65% 32%),hsl(${(hue + 40) % 360} 70% 18%))`;
  const fbCls = cls.includes('cover') ? 'cover-fallback' : 'thumb-fallback';
  const initialsText = esc(initials(game.name));
  if (!game.imageUrl) return `<div class="${fbCls}" style="display:grid;${bg}">${initialsText}</div>`;
  return `<img class="${cls}" src="${esc(assetUrl(game.imageUrl))}" alt="" loading="lazy" referrerpolicy="no-referrer"
    onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" />
    <div class="${fbCls}" style="display:none;${bg}">${initialsText}</div>`;
}

/* ------------------------------------------------------------------ */
/* sections                                                             */
/* ------------------------------------------------------------------ */

function renderHero(data, demo) {
  const { profile, summary, meta } = data;
  return `
  <header class="card hero reveal">
    <div class="hero-year">2026</div>
    <div class="hero-word">Wrap-Up</div>
    <div class="hero-id">${avatarHTML(profile)}<span>${esc(profile?.onlineId || 'PSN Player')}</span></div>
    <div class="hero-stats">
      <div class="stat-pill">
        <div class="stat-value">${iconGamepad}${fmtNum(summary.gamesPlayed2026)}</div>
        <div class="stat-label">Games played</div>
      </div>
      <div class="stat-pill">
        <div class="stat-value">${iconClock}${fmtHours(summary.totalHours2026)}<span class="unit">hrs</span></div>
        <div class="stat-label">Tracked playtime</div>
      </div>
      <div class="stat-pill">
        <div class="stat-value">${iconTrophy}${fmtNum(summary.trophiesEarned2026)}</div>
        <div class="stat-label">Trophies earned</div>
      </div>
    </div>
    ${meta?.playtimeNote ? `<p class="hero-note">${esc(meta.playtimeNote)}</p>` : ''}
    ${demo ? '' : `<p class="hero-note">Generated ${fmtDate(meta?.generatedAt)} from live PSN data.</p>`}
  </header>`;
}

function renderTopGames(data) {
  const games = data.topGames || [];
  if (!games.length) {
    return `<section class="card reveal"><div class="section-kicker">Top 5 Games</div>
      <h2 class="section-title">Your most trophy-active titles of 2026</h2>
      <div class="empty-note">No games played in 2026 — or PSN didn't report any. Run <code>npm run fetch-data</code> once your 2026 activity shows up.</div></section>`;
  }
  const [first, ...rest] = games;
  const rows = rest
    .map(
      (g) => `
    <div class="rank-row">
      <div class="rank-num">${g.rank}</div>
      ${coverHTML(g, 'thumb')}
      <div>
        <div class="game-name">${esc(g.name)}</div>
        <div class="game-sub">
          <span class="chip ${esc(String(g.platform).toLowerCase())}">${esc(g.platform)}</span>
          <span>${fmtNum(g.trophies2026 ?? 0)} trophies</span><span>·</span><span>${fmtHours(g.hours)} hrs lifetime</span>
        </div>
        <div class="bar"><span data-w="${Math.min(100, g.sharePct || 0)}"></span></div>
      </div>
    </div>`
    )
    .join('');

  return `
  <section class="card reveal">
    <div class="section-kicker">Top 5 Games</div>
    <h2 class="section-title">Your most trophy-active titles of 2026</h2>
    <div class="top-grid">
      <div class="spotlight">
        ${coverHTML(first, 'cover')}
        <div class="shade">
          <div class="rank-badge">1</div>
          <h3>${esc(first.name)}</h3>
          <div class="spotline-meta">
            <span class="chip ${esc(String(first.platform).toLowerCase())}">${esc(first.platform)}</span>
            <span>${fmtNum(first.playCount)} plays</span><span>·</span><span>${fmtHours(first.hours)} hrs lifetime</span>
          </div>
          <div class="hours-big">${fmtNum(first.trophies2026 ?? 0)}<span class="unit">trophies in 2026</span></div>
          <div class="bar" style="max-width:320px"><span data-w="${Math.min(100, first.sharePct || 0)}"></span></div>
        </div>
      </div>
      <div class="rank-list">${rows}</div>
    </div>
    <p class="playtime-note">${esc(data.meta?.playtimeNote || 'PSN reports no per-year playtime: hours are cumulative lifetime totals and ranking uses trophies earned in 2026.')}</p>
  </section>`;
}

function renderTrophies(data) {
  const by = data.summary?.byType || {};
  const m = data.milestones || {};
  const counter = (type, label) => `
    <div class="counter-tile">${medalSVG(type)}<div class="count">${fmtNum(by[type] ?? 0)}</div><div class="label">${label}</div></div>`;

  const milestoneCard = (kind, t) =>
    t
      ? `
    <div class="milestone">
      <div class="m-kind">${kind}</div>
      ${t.iconUrl ? `<img class="m-icon" src="${esc(assetUrl(t.iconUrl))}" alt="" referrerpolicy="no-referrer" data-type="${esc(t.type || 'bronze')}" />` : medalSVG(t.type || 'bronze', 54)}
      <h4>${esc(t.name || 'Trophy')}</h4>
      <div class="m-game">${esc(t.game || '')}</div>
      <div class="m-date">${fmtDate(t.earnedAt)}${t.type ? ` · ${esc(t.type[0].toUpperCase() + t.type.slice(1))}` : ''}</div>
      ${kind === 'Rarest' && t.earnedRate != null ? `<div class="m-rate">${Number(t.earnedRate).toLocaleString('en-US', { maximumFractionDigits: 2 })}% of players earned this</div>` : ''}
    </div>`
      : '';

  const hasMilestones = m.first || m.rarest || m.latest;

  return `
  <section class="card reveal">
    <div class="section-kicker">Trophy Cabinet</div>
    <h2 class="section-title">Trophies earned in 2026</h2>
    <div class="trophy-counters">
      ${counter('platinum', 'Platinum')}${counter('gold', 'Gold')}${counter('silver', 'Silver')}${counter('bronze', 'Bronze')}
    </div>
    ${hasMilestones
      ? `<div class="milestones">${milestoneCard('First Trophy of 2026', m.first)}${milestoneCard('Rarest Trophy of 2026', m.rarest)}${milestoneCard('Latest Trophy of 2026', m.latest)}</div>`
      : `<div class="empty-note">No trophies were earned in 2026.</div>`}
  </section>`;
}

function renderChart(data) {
  const monthly = data.monthly || [];
  const counts = monthly.map((m) => m.count || 0);
  const max = Math.max(1, ...counts);
  const niceMax = Math.max(5, Math.ceil(max / 5) * 5);

  const W = 760, H = 280, padL = 40, padR = 10, padT = 18, padB = 34;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const step = plotW / 12;
  const barW = step * 0.52;

  const peakIdx = counts.indexOf(max);
  let grid = '', bars = '';
  for (let i = 0; i <= 4; i++) {
    const y = padT + plotH - (plotH * i) / 4;
    const val = Math.round((niceMax * i) / 4);
    grid += `<line class="chart-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" />
      <text class="chart-label" x="${padL - 8}" y="${y + 4}" text-anchor="end">${val}</text>`;
  }
  monthly.forEach((m, i) => {
    const h = (counts[i] / niceMax) * plotH;
    const x = padL + step * i + (step - barW) / 2;
    const y = padT + plotH - h;
    bars += `<rect class="chart-bar${i === peakIdx && counts[i] > 0 ? ' peak' : ''}" x="${x}" y="${y}" width="${barW}" height="${Math.max(h, counts[i] > 0 ? 3 : 0)}" rx="6">
        <title>${esc(m.month)} 2026 — ${fmtNum(counts[i])} trophies</title></rect>
      ${counts[i] > 0 ? `<text class="chart-value" x="${x + barW / 2}" y="${y - 7}" text-anchor="middle">${counts[i]}</text>` : ''}
      <text class="chart-label" x="${x + barW / 2}" y="${H - 12}" text-anchor="middle">${esc(m.month)}</text>`;
  });

  const peak = monthly[peakIdx];
  return `
  <section class="card chart-card reveal">
    <div class="section-kicker">Momentum</div>
    <h2 class="section-title">2026 monthly momentum</h2>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart of trophies earned per month in 2026">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#00a2ff" /><stop offset="100%" stop-color="#0057b8" />
        </linearGradient>
        <linearGradient id="barGradPeak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#9fd8ff" /><stop offset="100%" stop-color="#00a2ff" />
        </linearGradient>
      </defs>
      ${grid}${bars}
    </svg>
    ${peak && peak.count > 0 ? `<p class="chart-caption">Peak month: <strong>${esc(peak.month)}</strong> with <strong>${fmtNum(peak.count)}</strong> trophies.</p>` : ''}
  </section>`;
}

function renderRecap(data, demo) {
  const { profile, summary } = data;
  const top = (data.topGames || [])[0];
  const by = summary?.byType || {};
  const precious = (by.platinum ?? 0) + (by.gold ?? 0);
  return `
  <section class="card recap-shell reveal">
    <div class="section-kicker">Share It</div>
    <h2 class="section-title">Your 2026 recap card</h2>
    <div class="recap-card" id="recap-card">
      <div class="recap-head">
        ${avatarHTML(profile)}
        <div>
          <div class="r-id">${esc(profile?.onlineId || 'PSN Player')}</div>
          <div style="color:var(--ink-dim);font-size:.8rem">PSN Wrap-Up${demo ? ' · demo data' : ''}</div>
        </div>
        <div class="r-year">2026</div>
      </div>
      <div class="recap-stats">
        <div class="recap-stat"><div class="v">${fmtNum(summary.gamesPlayed2026)}</div><div class="l">Games</div></div>
        <div class="recap-stat"><div class="v">${fmtHours(summary.totalHours2026)}</div><div class="l">Hours</div></div>
        <div class="recap-stat"><div class="v">${fmtNum(summary.trophiesEarned2026)}</div><div class="l">Trophies</div></div>
      </div>
      <div class="recap-foot">
        <span class="top-game">${top ? `Top game: <strong>${esc(top.name)}</strong>` : 'No 2026 games tracked'}</span>
        <span>${precious > 0 ? `${precious} Platinum + Gold` : 'PlayStation Network'}</span>
      </div>
    </div>
    <button class="btn" id="export-png">${iconDownload}Download Summary PNG</button>
    <div class="export-msg" id="export-msg" role="status"></div>
  </section>
  <footer class="site-foot">PSN Wrap-Up 2026 · personal project · data from playstation.com</footer>`;
}

/* ------------------------------------------------------------------ */
/* interactions                                                         */
/* ------------------------------------------------------------------ */

function animateBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll('.bar > span[data-w]').forEach((el) => {
      el.style.width = `${el.dataset.w}%`;
    });
  });
}

function observeReveals() {
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('visible')),
    { threshold: 0.08 }
  );
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
}

function wireExport() {
  const btn = document.getElementById('export-png');
  const msg = document.getElementById('export-msg');
  const card = document.getElementById('recap-card');
  if (!btn || !card) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    msg.textContent = 'Rendering your recap…';
    try {
      const dataUrl = await toPng(card, { pixelRatio: 2, backgroundColor: '#000a1c', cacheBust: true });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'psn-wrap-up-2026.png';
      a.click();
      msg.textContent = 'Saved psn-wrap-up-2026.png';
    } catch (err) {
      msg.textContent = `Export failed: ${err?.message || err}`;
    }
    btn.disabled = false;
  });
}

/* ------------------------------------------------------------------ */
/* boot                                                                 */
/* ------------------------------------------------------------------ */

(async function boot() {
  const { data, demo } = await loadData();
  const app = document.getElementById('app');
  app.removeAttribute('aria-busy');
  app.innerHTML = `
    ${demo ? `<div class="demo-banner">Showing <strong>demo data</strong> — run <code>npm run fetch-data</code> to load your real 2026 stats, then <code>npm run deploy</code>.</div>` : ''}
    <div class="wrap">
      ${renderHero(data, demo)}
      ${renderTopGames(data)}
      ${renderTrophies(data)}
      ${renderChart(data)}
      ${renderRecap(data, demo)}
    </div>`;
  // some PSN CDNs are unreachable from certain networks; they may either error
  // or blackhole the request, so fall back to local art on error AND after 4s
  document.querySelectorAll('img.m-icon').forEach((img) => {
    const swap = () => {
      if (img.isConnected && (!img.complete || img.naturalWidth === 0)) {
        img.outerHTML = medalSVG(img.dataset.type || 'bronze', 54);
      }
    };
    img.addEventListener('error', swap, { once: true });
    setTimeout(swap, 4000);
  });
  document.querySelectorAll('img.cover, img.thumb').forEach((img) => {
    setTimeout(() => {
      if (!img.isConnected || img.naturalWidth > 0) return;
      img.style.display = 'none';
      const sib = img.nextElementSibling;
      if (sib) sib.style.display = 'grid';
    }, 4000);
  });
  animateBars();
  observeReveals();
  wireExport();
})();