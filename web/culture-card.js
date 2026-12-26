// Culture Corn: what a work looks like, its card, and the search that fills one in.
// Loaded before culture.js, whose helpers and data it uses once the page runs.

/* ---------- drawn covers: one pattern per type, varied by the title ---------- */
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const kindColor = kind => `--c:var(--k-${kind})`;

function art(w){
  let s = hash(w.title || "?");
  const r = (a, b) => { s = Math.imul(s ^ s >>> 15, 2246822519) + 1 >>> 0; return a + s / 4294967296 * (b - a); };
  const D = "#0e0e10", L = "#f2f0ea"; let o = "";
  if (w.kind === "film") {                                                      // a projector and its beam
    const x = r(35, 60), y = r(150, 172), up = r(80, 100);
    o = `<path fill="${L}" fill-opacity=".85" d="M${x} ${y}L150 ${up}V${up + r(70, 95)}z"/><circle cx="${x - 14}" cy="${y - 22}" r="17" fill="${D}"/><circle cx="${x + 16}" cy="${y - 17}" r="12" fill="${D}"/><path fill="${D}" d="M${x - 30} ${y - 10}h48v28h-48z"/>`;
  } else if (w.kind === "series") {                                             // one screen behind the other
    const n = 3 + Math.floor(r(0, 2)), dx = r(8, 14);
    for (let i = n; i--;) o += `<rect x="${14 + i * dx}" y="${142 - i * 18}" width="84" height="52" rx="5" fill="${i % 2 ? L : D}" fill-opacity="${i ? .75 : 1}"/>`;
    o += `<path fill="${L}" d="M48 ${156}l20 12-20 12z"/>`;
  } else if (w.kind === "book") {                                               // a pile of books
    for (let i = 0, y = 200; i < 6; i++) { const h = r(12, 21), x = r(8, 34); y -= h; o += `<path fill="${i % 2 ? L : D}" fill-opacity="${i % 2 ? .9 : .85}" d="M${x} ${y}h${r(88, 112)}v${h - 2}h-${r(86, 88)}z"/>`; }
  } else {                                                                      // panels and a burst
    const a = r(50, 100), b = r(118, 142), x = r(55, 95), y = r(120, 150);
    o = `<path fill="${D}" d="M8 84h${a - 12}l-6 ${b - 88}H8zM${a + 4} 84H142v${b - 88}H${a - 2}zM8 ${b + 4}h134v${192 - b}H8z"/><path fill="${L}" d="M${Array.from({length:20}, (_, i) => { const t = i * Math.PI / 10, q = i % 2 ? 15 : r(26, 38); return `${x + q * Math.cos(t)} ${y + q * Math.sin(t)}`; }).join("L")}z"/>`;
  }
  return `<svg viewBox="0 0 150 200" preserveAspectRatio="none" aria-hidden="true">${o}</svg>`;
}
// The drawn cover is always there, behind the picture: it shows while the picture loads and when it is missing.
const box = (w, more = "") => `<div class="box" style="${kindColor(w.kind)}">${art(w)}<div class="bt"><b>${esc(w.title || "New " + KIND[w.kind].one.toLowerCase())}</b><span>${esc([by(w), w.year].filter(Boolean).join(", "))}</span></div>${w.cover ? `<img src="/api/culture/cover/${esc(w.cover)}" alt="" loading="lazy" decoding="async">` : ""}${more}${w.rating === null ? "" : `<div class="bn">${num(w.rating)}</div>`}</div>`;
document.addEventListener("error", e => { if (e.target.matches?.(".box img, #tip img")) e.target.remove(); }, true);
