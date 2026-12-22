import './styles.css';
import {
  BASE,
  assetUrl,
  loadJSON,
  esc,
  fmtHours,
  fmtNum,
  fmtDate,
  hueFromName,
  initials,
  medalSVG,
  avatarHTML,
  observeReveals,
  animateBars,
  remoteImageWatchdog,
} from './common.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ------------------------------------------------------------------ */
/* header                                                               */
/* ------------------------------------------------------------------ */

function renderHeader(d) {
  const s = d.summary || {};
  const der = d.derived || {};
  const chip = (v, l) => `<div class="stat-pill deep-pill"><div class="stat-value">${esc(v)}</div><div class="stat-label">${esc(l)}</div></div>`;
  return `
  <header class="card hero deep-hero reveal">
    <a class="deep-back" href="index.html">← Back to the Wrap-Up</a>
    <div class="section-kicker">PSN Wrap-Up · companion page</div>
    <h1 class="section-title deep-title">Deep stats for 2026</h1>
    <div class="hero-id">${avatarHTML(d.profile)}<span>${esc(d.profile?.onlineId || 'PSN Player')}</span></div>
    <div class="hero-stats">
      ${chip(fmtNum(s.trophiesEarned2026), 'Trophies')}
      ${chip(fmtNum(s.gamesPlayed2026), 'Games played')}
      ${chip(fmtNum(der.activeDays), 'Active days')}
      ${chip(fmtNum((der.plats2026 || []).length), 'Platinums')}
      ${chip(fmtNum(der.hiddenTrophies2026), 'Secret trophies')}
    </div>
  </header>`;
}

/* ------------------------------------------------------------------ */
/* 1. trophy calendar heatmap                                           */
/* ------------------------------------------------------------------ */

function renderHeatmap(d) {
  const byDay = new Map();
  for (const t of d.trophies || []) {
    const day = new Date(t.earnedAt);
    if (Number.isNaN(day.getTime())) continue;
    const key = day.toISOString().slice(0, 10);
    byDay.set(key, (byDay.get(key) || 0) + 1);
  }
  const year = d.meta?.year || 2026;
  const start = Date.UTC(year, 0, 1);
  const daysInYear = Math.round((Date.UTC(year + 1, 0, 1) - start) / 86400000);
  const lead = new Date(start).getUTCDay();
  const cols = Math.ceil((lead + daysInYear) / 7);
  const max = Math.max(1, ...byDay.values());
  const cell = 11,
    step = 14,
    padL = 30,
    padT = 20;
  const W = padL + cols * step + 4,
    H = padT + 7 * step + 4;
  const fills = ['', 'rgba(0, 112, 209, 0.32)', 'rgba(0, 140, 230, 0.55)', 'rgba(0, 162, 255, 0.8)', '#7ec3ff'];
  const level = (c) => (c === 0 ? 0 : c / max > 0.66 ? 4 : c / max > 0.33 ? 3 : c / max > 0.1 ? 2 : 1);

  let cells = '',
    monthLabels = '';
  const monthAt = new Map();
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < 7; row++) {
      const idx = col * 7 + row - lead;
      if (idx < 0 || idx >= daysInYear) continue;
      const day = new Date(start + idx * 86400000);
      const iso = day.toISOString().slice(0, 10);
      const c = byDay.get(iso) || 0;
      const x = padL + col * step,
        y = padT + row * step;
      cells += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${fills[level(c)]}" ${c ? '' : 'fill="rgba(147,167,204,0.10)"'}><title>${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()} — ${c} trophy${c === 1 ? '' : 'ies'}</title></rect>`;
      if (day.getUTCDate() === 1) monthAt.set(col, MONTHS[day.getUTCMonth()]);
    }
  }
  for (const [col, m] of monthAt) monthLabels += `<text class="chart-label" x="${padL + col * step}" y="${padT - 7}">${m}</text>`;
  const rowLabels = [1, 3, 5].map((row) => `<text class="chart-label" x="0" y="${padT + row * step + cell - 2}">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][row]}</text>`).join('');

  return `
  <section class="card reveal">
    <div class="section-kicker">Calendar</div>
    <h2 class="section-title">A year of trophies, day by day</h2>
    <div class="heatmap-scroll">
      <svg class="heatmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calendar heatmap of trophies earned per day in 2026">
        ${monthLabels}${rowLabels}${cells}
      </svg>
    </div>
    <p class="chart-caption">Each square is a day; darker blue means more trophies. Hover a square for its count. <strong>${fmtNum(d.derived?.activeDays)}</strong> earning days, longest streak <strong>${d.derived?.longestStreakDays}</strong>, longest gap <strong>${d.derived?.longestGapDays}</strong> days.</p>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* 2. rhythm: weekday + hour histograms                                 */
/* ------------------------------------------------------------------ */

function histSVG(items, W, H, labelEvery, labelFn) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const padT = 10,
    padB = 22;
  const plotH = H - padT - padB;
  const step = W / items.length;
  const bw = step * 0.62;
  let bars = '';
  items.forEach((it, i) => {
    const h = (it.count / max) * plotH;
    const x = step * i + (step - bw) / 2;
    const y = padT + plotH - h;
    bars += `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(h, it.count > 0 ? 2 : 0)}" rx="3" fill="#0090e6"><title>${esc(labelFn(it))} — ${fmtNum(it.count)} trophies</title></rect>`;
    if (labelEvery(it, i)) bars += `<text class="chart-label" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(labelFn(it))}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img">${bars}</svg>`;
}

function renderRhythm(d) {
  const der = d.derived || {};
  const perDay = der.activeDays ? Math.round(((d.summary?.trophiesEarned2026 ?? 0) / der.activeDays) * 10) / 10 : 0;
  const chip = (v, l) => `<div class="stat-pill deep-pill"><div class="stat-value">${esc(v)}</div><div class="stat-label">${esc(l)}</div></div>`;
  return `
  <section class="card reveal">
    <div class="section-kicker">Rhythm</div>
    <h2 class="section-title">When the trophies landed</h2>
    <div class="hero-stats deep-chips">
      ${chip(fmtNum(der.activeDays), 'Active days')}
      ${chip(`${perDay}`, 'Trophies / active day')}
      ${chip(fmtNum(der.longestStreakDays), 'Longest streak (days)')}
      ${chip(fmtNum(der.longestGapDays), 'Longest gap (days)')}
    </div>
    <div class="hist-grid">
      <div>
        <div class="hist-title">By weekday (UTC)</div>
        ${histSVG(der.weekdayUTC || [], 380, 170, () => true, (i) => i.day)}
      </div>
      <div>
        <div class="hist-title">By hour of day (UTC)</div>
        ${histSVG(der.hourUTC || [], 380, 170, (i) => i.hour % 3 === 0, (i) => `${String(i.hour).padStart(2, '0')}h`)}
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* 3. rarity profile                                                    */
/* ------------------------------------------------------------------ */

const RARITY_COLORS = { ultraRare: '#9fd8ff', veryRare: '#00a2ff', rare: '#0070d1', common: '#3d5a80', unknown: '#2a3b55' };
const TYPE_COLORS = { platinum: '#8fb8d8', gold: '#e3b23c', silver: '#b9c6d6', bronze: '#c07f42' };

function renderRarity(d) {
  const rar = (d.derived && d.derived.rarity) || {};
  const tiers = Object.keys(RARITY_COLORS).filter((k) => (rar[k] || 0) > 0);
  const total = tiers.reduce((s, k) => s + rar[k], 0);
  const rarest = (d.trophies || [])
    .filter((t) => t.earnedRate != null)
    .sort((a, b) => a.earnedRate - b.earnedRate)
    .slice(0, 20);
  const under1 = (d.trophies || []).filter((t) => t.earnedRate != null && t.earnedRate < 1).length;

  const R = 54,
    C = 2 * Math.PI * R;
  let off = 0;
  let segs = '';
  for (const k of tiers) {
    const frac = rar[k] / total;
    segs += `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${RARITY_COLORS[k]}" stroke-width="20" stroke-dasharray="${(frac * C).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off * C).toFixed(2)}" transform="rotate(-90 70 70)"><title>${k}: ${fmtNum(rar[k])}</title></circle>`;
    off += frac;
  }
  const legend = tiers
    .map(
      (k) =>
        `<div class="legend-row"><span class="legend-dot" style="background:${RARITY_COLORS[k]}"></span><span>${esc(k)}</span><span class="legend-num">${fmtNum(rar[k])}</span><span class="legend-pct">${Math.round((rar[k] / total) * 100)}%</span></div>`
    )
    .join('');
  const rows = rarest
    .map(
      (t) => `
    <div class="rare-row">
      <span class="rare-dot" style="background:${TYPE_COLORS[t.type] || TYPE_COLORS.bronze}"></span>
      <span class="rare-name">${esc(t.name)}<span class="rare-game">${esc(t.game)}</span></span>
      <span class="rare-rate">${Number(t.earnedRate).toLocaleString('en-US', { maximumFractionDigits: 2 })}%</span>
      <span class="rare-date">${esc(fmtDate(t.earnedAt))}</span>
    </div>`
    )
    .join('');

  return `
  <section class="card reveal">
    <div class="section-kicker">Rarity</div>
    <h2 class="section-title">How hard were these trophies?</h2>
    <div class="rarity-grid">
      <div class="donut-wrap">
        <svg viewBox="0 0 140 140" role="img" aria-label="Donut chart of 2026 trophies by rarity tier">
          ${segs}
          <text x="70" y="66" text-anchor="middle" class="donut-num">${fmtNum(total)}</text>
          <text x="70" y="84" text-anchor="middle" class="donut-label">trophies</text>
        </svg>
        <div class="donut-legend">${legend}</div>
      </div>
      <div>
        <p class="chart-caption">PSN stamps every trophy with the share of players who own it. You earned <strong>${fmtNum(under1)}</strong> trophies held by fewer than 1% of players in 2026.</p>
        <div class="rare-list">${rows}</div>
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* 4. completion board                                                  */
/* ------------------------------------------------------------------ */

function renderCompletion(d) {
  const withSet = (d.games || []).filter((g) => g.set);
  if (!withSet.length) return '';
  const plats2026 = new Set((d.derived?.plats2026 || []).map((p) => p.game));
  const rows = [...withSet]
    .sort((a, b) => (b.set.progressPct ?? 0) - (a.set.progressPct ?? 0) || (b.trophies2026?.count ?? 0) - (a.trophies2026?.count ?? 0))
    .map((g) => {
      const set = g.set;
      const earned = set.earnedLifetime || {};
      const defined = set.defined || {};
      const totalDefined = (defined.bronze || 0) + (defined.silver || 0) + (defined.gold || 0) + (defined.platinum || 0);
      const done = (set.progressPct ?? 0) >= 100;
      return `
    <div class="comp-row">
      <div class="comp-name">${esc(g.name)}${g.trophies2026?.count ? `<span class="comp-count">${fmtNum(g.trophies2026.count)} in 2026</span>` : ''}</div>
      <div class="bar"><span data-w="${Math.min(100, set.progressPct ?? 0)}"></span></div>
      <div class="comp-meta">
        <span class="comp-pct">${set.progressPct ?? 0}%</span>
        <span class="comp-frac">${fmtNum((earned.bronze || 0) + (earned.silver || 0) + (earned.gold || 0) + (earned.platinum || 0))}/${totalDefined}</span>
        ${(earned.platinum || 0) > 0 ? '<span class="chip comp-plat">Platinum</span>' : ''}
        ${done && plats2026.has(set.name) ? '<span class="chip comp-plat comp-plat-2026">Plat in 2026</span>' : done ? '<span class="chip">100%</span>' : ''}
      </div>
    </div>`;
    })
    .join('');
  return `
  <section class="card reveal">
    <div class="section-kicker">Completion</div>
    <h2 class="section-title">Trophy sets, lifetime progress</h2>
    <p class="chart-caption">Bars show each set's lifetime completion (PSN's own percentage), not 2026-only progress. <strong>${withSet.filter((g) => (g.set.progressPct ?? 0) >= 100).length}</strong> sets stand complete.</p>
    <div class="comp-list">${rows}</div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* 5. month × game stacked bars                                         */
/* ------------------------------------------------------------------ */

function renderStacked(d) {
  const games = (d.games || []).filter((g) => g.trophies2026 && g.trophies2026.count > 0);
  if (!games.length) return '';
  const sorted = [...games].sort((a, b) => b.trophies2026.count - a.trophies2026.count);
  const top = sorted.slice(0, 8);
  const restCount = sorted.slice(8).reduce((s, g) => s + g.trophies2026.count, 0);
  const series = [
    ...top.map((g) => ({ name: g.name, color: `hsl(${hueFromName(g.name)} 70% 55%)`, months: g.trophies2026.months })),
    ...(restCount > 0 ? [{ name: 'Everything else', color: '#3d5a80', months: Array(12).fill(0).map((_, m) => sorted.slice(8).reduce((s, g) => s + (g.trophies2026.months[m] || 0), 0)) }] : []),
  ];
  const totals = MONTHS.map((_, m) => series.reduce((s, sr) => s + (sr.months[m] || 0), 0));
  const max = Math.max(1, ...totals);
  const niceMax = Math.max(10, Math.ceil(max / 10) * 10);

  const W = 760,
    H = 300,
    padL = 40,
    padR = 10,
    padT = 16,
    padB = 34;
  const plotW = W - padL - padR,
    plotH = H - padT - padB;
  const step = plotW / 12;
  const barW = step * 0.56;
  let grid = '',
    bars = '';
  for (let i = 0; i <= 4; i++) {
    const y = padT + plotH - (plotH * i) / 4;
    grid += `<line class="chart-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" /><text class="chart-label" x="${padL - 8}" y="${y + 4}" text-anchor="end">${Math.round((niceMax * i) / 4)}</text>`;
  }
  MONTHS.forEach((month, m) => {
    const x = padL + step * m + (step - barW) / 2;
    let yCur = padT + plotH;
    let segs = '';
    for (const sr of series) {
      const v = sr.months[m] || 0;
      if (!v) continue;
      const h = (v / niceMax) * plotH;
      yCur -= h;
      segs += `<rect x="${x}" y="${yCur}" width="${barW}" height="${h}" fill="${sr.color}"><title>${esc(sr.name)} — ${month}: ${v}</title></rect>`;
    }
    bars += `${segs}<text class="chart-label" x="${x + barW / 2}" y="${H - 12}" text-anchor="middle">${month}</text><text class="chart-value" x="${x + barW / 2}" y="${padT + plotH - (totals[m] / niceMax) * plotH - 7}" text-anchor="middle">${totals[m]}</text>`;
  });
  const legend = series
    .map((sr) => `<span class="legend-chip"><span class="legend-dot" style="background:${sr.color}"></span>${esc(sr.name)}</span>`)
    .join('');
  return `
  <section class="card chart-card reveal">
    <div class="section-kicker">Momentum, decomposed</div>
    <h2 class="section-title">Which game drove each month</h2>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Stacked bar chart of 2026 trophies per month split by game">
      ${grid}${bars}
    </svg>
    <div class="stack-legend">${legend}</div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* 6/7. tile grids: new games + PS Plus corner                          */
/* ------------------------------------------------------------------ */

function tileHTML(g, meta) {
  const hue = hueFromName(g.name);
  return `
  <div class="tile">
    <div class="tile-art" style="background:linear-gradient(135deg,hsl(${hue} 65% 32%),hsl(${(hue + 40) % 360} 70% 18%))">${esc(initials(g.name))}</div>
    <div class="tile-body">
      <div class="tile-name">${esc(g.name)}</div>
      <div class="tile-meta">${meta}</div>
    </div>
  </div>`;
}

function renderNewGames(d) {
  const fresh = (d.games || []).filter((g) => g.startedIn2026);
  if (!fresh.length) return '';
  fresh.sort((a, b) => (b.trophies2026?.count ?? 0) - (a.trophies2026?.count ?? 0) || (b.lifetimeHours || 0) - (a.lifetimeHours || 0));
  const continued = (d.games || []).length - fresh.length;
  return `
  <section class="card reveal">
    <div class="section-kicker">Shelf</div>
    <h2 class="section-title">New in 2026 vs continued</h2>
    <p class="chart-caption"><strong>${fmtNum(fresh.length)}</strong> of your ${fmtNum((d.games || []).length)} 2026 titles were first played this year; <strong>${fmtNum(continued)}</strong> were carry-overs from earlier years. Sorted by 2026 trophies.</p>
    <div class="tile-grid">
      ${fresh.map((g) => tileHTML(g, `first played ${esc(fmtDate(g.firstPlayed))}${g.trophies2026?.count ? ` · ${fmtNum(g.trophies2026.count)} trophies` : ''} · ${fmtHours(g.lifetimeHours)} hrs`)).join('')}
    </div>
  </section>`;
}

function renderPlus(d) {
  const plus = (d.games || []).filter((g) => g.service === 'ps_plus');
  if (!plus.length) return '';
  plus.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
  return `
  <section class="card reveal">
    <div class="section-kicker">Subscription</div>
    <h2 class="section-title">PS Plus catalog corner</h2>
    <p class="chart-caption"><strong>${fmtNum(plus.length)}</strong> of your 2026 titles came from the PS Plus catalog rather than a purchase.</p>
    <div class="tile-grid">
      ${plus.map((g) => tileHTML(g, `${fmtNum(g.playCount)} plays · ${fmtHours(g.lifetimeHours)} hrs · last ${esc(fmtDate(g.lastPlayed))}`)).join('')}
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* 8. trophy anatomy: tiers + plat shelf                                */
/* ------------------------------------------------------------------ */

function renderAnatomy(d) {
  const by = (d.summary && d.summary.byType) || {};
  const der = d.derived || {};
  const plats = [...(der.plats2026 || [])].sort((a, b) => new Date(a.earnedAt) - new Date(b.earnedAt));
  const counter = (type, label) => `
    <div class="counter-tile">${medalSVG(type)}<div class="count">${fmtNum(by[type] ?? 0)}</div><div class="label">${label}</div></div>`;
  return `
  <section class="card reveal">
    <div class="section-kicker">Anatomy</div>
    <h2 class="section-title">The 2026 haul, tier by tier</h2>
    <div class="trophy-counters">
      ${counter('platinum', 'Platinum')}${counter('gold', 'Gold')}${counter('silver', 'Silver')}${counter('bronze', 'Bronze')}
    </div>
    <p class="chart-caption"><strong>${fmtNum(der.hiddenTrophies2026)}</strong> of these were secret trophies — no hint before they popped.</p>
    ${
      plats.length
        ? `<div class="plat-shelf">
      ${plats
        .map(
          (p) => `
        <div class="plat-card">
          ${medalSVG('platinum', 40)}
          <div class="plat-name">${esc(p.name)}</div>
          <div class="plat-game">${esc(p.game)}</div>
          <div class="plat-date">${esc(fmtDate(p.earnedAt))}</div>
        </div>`
        )
        .join('')}
    </div>`
        : ''
    }
  </section>`;
}

/* ------------------------------------------------------------------ */
/* 9. screenshot wall                                                   */
/* ------------------------------------------------------------------ */

function renderShots(d) {
  const shots = (d.games || []).filter((g) => g.screenshotUrl);
  if (!shots.length) return '';
  return `
  <section class="card reveal">
    <div class="section-kicker">Gallery</div>
    <h2 class="section-title">Screenshots PSN kept for you</h2>
    <p class="chart-caption">One capture per title PSN reported in 2026. Tiles fall back to initials art when the image CDN is unreachable.</p>
    <div class="shot-grid">
      ${shots
        .map((g) => {
          const hue = hueFromName(g.name);
          return `
        <figure class="shot-tile">
          <img class="shot" src="${esc(g.screenshotUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />
          <div class="shot-fallback" style="display:none;background:linear-gradient(135deg,hsl(${hue} 65% 32%),hsl(${(hue + 40) % 360} 70% 18%))">${esc(initials(g.name))}</div>
          <figcaption>${esc(g.name)}</figcaption>
        </figure>`;
        })
        .join('')}
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* boot                                                                 */
/* ------------------------------------------------------------------ */

(async function boot() {
  const app = document.getElementById('app');
  let d;
  try {
    d = await loadJSON(`${BASE}data/wrapup-2026-detail.json`);
    if (!d || !Array.isArray(d.trophies)) throw new Error('detail data malformed');
  } catch (err) {
    app.removeAttribute('aria-busy');
    app.innerHTML = `<div class="wrap"><section class="card"><div class="empty-note">
      Could not load the 2026 detail dataset (${esc(err?.message || err)}).<br />
      Run <code>npm run fetch-data</code> once, then <code>npm run deploy</code>.
      <br /><a href="index.html">← Back to the Wrap-Up</a></div></section></div>`;
    return;
  }
  app.removeAttribute('aria-busy');
  app.innerHTML = `
    <div class="wrap">
      ${renderHeader(d)}
      ${renderHeatmap(d)}
      ${renderRhythm(d)}
      ${renderRarity(d)}
      ${renderCompletion(d)}
      ${renderStacked(d)}
      ${renderNewGames(d)}
      ${renderPlus(d)}
      ${renderAnatomy(d)}
      ${renderShots(d)}
    </div>
    <footer class="site-foot">Deep stats 2026 · <a href="index.html">back to the Wrap-Up</a> · data from playstation.com</footer>`;
  // the screenshot CDN can error or blackhole; swap to initials art on both
  document.querySelectorAll('img.shot').forEach((img) => {
    remoteImageWatchdog(img, () => {
      if (img.isConnected && (!img.complete || img.naturalWidth === 0)) {
        img.style.display = 'none';
        const fb = img.nextElementSibling;
        if (fb) fb.style.display = 'grid';
      }
    });
  });
  animateBars();
  observeReveals();
})();