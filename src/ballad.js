import './styles.css';
import { BASE, loadJSON, esc, fmtNum, fmtDate } from './common.js';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/* One rhyming couplet per platinum of 2026, keyed by normalized trophy-title
   name; anything new in a later fetch falls through to the generic couplet. */
const PLAT_COUPLETS = {
  mortalshellii: [
    'When Mortal Shell the second wore the player down to dust,',
    '“No Lifer” was the oath returned — in iron we must.',
  ],
  deathstranding2onthebeach: [
    'Where the ruined coast kept every promise the south had broke,',
    '“Homo Liberans” rose — savior of humanity, of the strand’s yoke.',
  ],
  liesofp: [
    'The puppet chose his Geppart lies and walked the accusation floor;',
    '“Lies of P” was earned in blood, and the blood was bought before.',
  ],
  whilewewaitherebasetrophyset: [
    'The diner held its breath all night while the storm refused to break;',
    '“The storm is over” dawned at last — for the sleeper’s sake.',
  ],
  loreleiandthelasereyes: [
    'Through Lorelei’s tiled labyrinth and the laser’s patient eye,',
    'at the maze’s quiet center stood “All Done” beneath the sky.',
  ],
  besiege: [
    'With engines built of splinters and a madness on the field,',
    '“God of War” was toppled there — and all Besiege revealed.',
  ],
  ninesols: [
    'On the Nine Sols peak, where the Tao of old is walked in blade,',
    '“The Way of the Tao” was sworn by he who would not fade.',
  ],
  thecastingoffrankstone: [
    'In Frank Stone’s house, where the dead revise their longest sin,',
    '“The Creator” lifted the curtain and let the light begin.',
  ],
  grimfandangeremastered: [
    'Through the land of the dead with a ticket worn and thin,',
    'number nine burned bright — a calavera’s last grin.',
  ],
  residentevilrequiem: [
    'When Requiem called and the old shadows woke from Raccoon’s grave,',
    'the final bell was struck for the dead — and for the living’s save.',
  ],
  carrion: [
    'From the tank, a thing of claw and hunger unconfined;',
    '“The Apex Predator” prowl — no keeper left behind.',
  ],
  syberiaremastered: [
    'Kate Walker crossed the ice for a music box’s song;',
    '“adventurer” her title, and the clockwork carried long.',
  ],
};

const genericCouplet = (p) => [
  `For “${p.name}” the oath was sworn, and the final bell was rung;`,
  `and ${p.game} keeps the platinum that the whole year sang.`,
];

function stanza(lines, cls = '') {
  return `<p class="epic-stanza ${cls}">${lines.map((l) => esc(l)).join('<br />')}</p>`;
}

function buildPoem(d) {
  const id = d.profile?.onlineId || 'the player';
  const by = d.summary?.byType || {};
  const der = d.derived || {};
  const total = d.summary?.trophiesEarned2026 || 0;

  const out = [];

  out.push(
    stanza(
      [
        `Hear now the high deeds of ${id}, thrall of the play and sworn to the screen, who camped the plain of twenty-six and let no season pass unwon:`,
        `${fmtNum(der.activeDays)} days of banner-play, ${fmtNum(der.longestStreakDays)} unbroken in a row, ${fmtNum(total)} trophies taken from the dark.`,
      ],
      'epic-drop'
    )
  );

  out.push(
    stanza([
      `${fmtNum(by.platinum ?? 0)} platinums over the save-file sea, ${fmtNum(by.gold ?? 0)} golds for the greedy climb,`,
      `${fmtNum(by.silver ?? 0)} silvers for the steady hand, ${fmtNum(by.bronze ?? 0)} bronzes for the road —`,
      `and ${fmtNum(der.hiddenTrophies2026 ?? 0)} secrets popped unlooked-for, blind.`,
    ])
  );

  out.push(`<div class="epic-rule">❦ ❦ ❦</div>`);
  out.push(stanza([`Now the book of platinums, set in the order the year delivered them:`]));

  const seen = new Set();
  const plats = [...(der.plats2026 || [])].sort((a, b) => new Date(a.earnedAt) - new Date(b.earnedAt));
  for (const p of plats) {
    const key = `${norm(p.name)}|${norm(p.game)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const [a, b] = PLAT_COUPLETS[norm(p.game)] || genericCouplet(p);
    out.push(`<p class="epic-couplet">${esc(a)}<br />${esc(b)}<span class="epic-date">${esc(fmtDate(p.earnedAt))} · ${esc(p.game)}</span></p>`);
  }

  out.push(`<div class="epic-rule">❦ ❦ ❦</div>`);
  const ultra = der.rarity?.ultraRare ?? 0;
  const very = der.rarity?.veryRare ?? 0;
  out.push(
    stanza([
      `Of ${fmtNum(ultra)} trophies ultra-rare by the global reckoning, and ${fmtNum(very)} more very rare, these are carved first beneath the mead-hall wall:`,
    ])
  );
  const rarest = (d.trophies || [])
    .filter((t) => t.earnedRate != null)
    .sort((a, b) => a.earnedRate - b.earnedRate)
    .slice(0, 8);
  for (const t of rarest) {
    out.push(
      `<p class="epic-deed">“${esc(t.name)}” — ${esc(t.game)}, won by but ${Number(t.earnedRate).toLocaleString('en-US', { maximumFractionDigits: 2 })}% of every hundred souls<span class="epic-date">${esc(fmtDate(t.earnedAt))}</span></p>`
    );
  }

  out.push(`<div class="epic-rule">❦ ❦ ❦</div>`);
  const peakIdx = der.byMonth ? der.byMonth.findIndex((m) => m.month === d.summary?.peakMonth) : -1;
  const peakCount = peakIdx >= 0 ? der.byMonth[peakIdx].count : 0;
  out.push(
    stanza([
      `The peak of the tide was ${esc(d.summary?.peakMonth ?? '—')}, with ${fmtNum(peakCount)} trophies in its crest; the year ends, the shelf stays full, the next quest waits beyond the hill.`,
      `Rest now, ${esc(id)}: what was earned is earned forever, and the old chronicler, the PSN, signs every line in steel.`,
    ])
  );

  out.push(`<p class="epic-colophon">Composed ${esc(fmtDate(d.meta?.generatedAt))} from the live PSN dataset — every name above is real.</p>`);
  return out.join('\n');
}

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
      <section class="card epic-card reveal visible">
        <a class="deep-back" href="index.html">← Back to the Wrap-Up</a>
        <div class="section-kicker">The Epic of 2026</div>
        <h1 class="epic-title">A Ballad of Platinums &amp; Rare Deeds</h1>
        <div class="epic-body">
          ${buildPoem(d)}
        </div>
      </section>
    </div>
    <footer class="site-foot">The Epic of 2026 · <a href="index.html">back to the Wrap-Up</a> · <a href="deep.html">deep stats</a> · data from playstation.com</footer>`;
})();