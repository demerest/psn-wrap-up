/* helpers shared by the wrap-up page (main.js) and the deep-stats page (deep.js) */

export const BASE = import.meta.env.BASE_URL;

/* fetch-time bundled images are stored site-relative ("assets/cover-1.png") */
export const assetUrl = (u) => (!u || /^https?:/i.test(u) ? u : `${BASE}data/${u}`);

export async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmtHours = (h) => (Math.round((Number(h) || 0) * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });
export const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-US');

export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return esc(iso || '');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function hueFromName(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

export const initials = (name) =>
  String(name || '?')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';

/* stylized trophy medal, per tier */
export function medalSVG(type, size = 46) {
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

export function avatarHTML(profile, cls = '') {
  if (profile?.avatarUrl) {
    return `<img class="avatar ${cls}" src="${esc(assetUrl(profile.avatarUrl))}" alt="" referrerpolicy="no-referrer"
      onerror="this.outerHTML='<div class=&quot;avatar-fallback ${cls}&quot;>${esc(initials(profile.onlineId))}</div>'" />`;
  }
  return `<div class="avatar-fallback ${cls}">${esc(initials(profile?.onlineId))}</div>`;
}

/**
 * Some PSN CDNs error out or blackhole requests per network. Swap to local art
 * on a definite error, or 4s after the image actually scrolls into view (a
 * not-yet-started lazy image must not be judged before it loads).
 */
export function remoteImageWatchdog(img, swap) {
  img.addEventListener('error', swap, { once: true });
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(img);
        setTimeout(() => {
          if (img.isConnected && (!img.complete || img.naturalWidth === 0)) swap();
        }, 4000);
      }
    },
    { rootMargin: '300px' }
  );
  io.observe(img);
}

export function animateBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll('.bar > span[data-w]').forEach((el) => {
      el.style.width = `${el.dataset.w}%`;
    });
  });
}

export function observeReveals() {
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('visible')),
    { threshold: 0.08 }
  );
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
}

export function coverHTML(game, cls) {
  const hue = hueFromName(game.name);
  const bg = `background:linear-gradient(135deg,hsl(${hue} 65% 32%),hsl(${(hue + 40) % 360} 70% 18%))`;
  const fbCls = cls.includes('cover') ? 'cover-fallback' : 'thumb-fallback';
  const initialsText = esc(initials(game.name));
  if (!game.imageUrl) return `<div class="${fbCls}" style="display:grid;${bg}">${initialsText}</div>`;
  return `<img class="${cls}" src="${esc(assetUrl(game.imageUrl))}" alt="" loading="lazy" referrerpolicy="no-referrer"
    onerror="this.style.display='none';this.nextElementSibling.style.display='grid'" />
    <div class="${fbCls}" style="display:none;${bg}">${initialsText}</div>`;
}