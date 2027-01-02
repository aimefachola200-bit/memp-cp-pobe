/* République du Bénin — MEMP — Conversion d'un PDF « texte » en tableaux Excel (comme « Conversion PDF → Excel » de GESCOL / SCOLARIS).
   Lecture du PDF dans l'appareil (aucune donnée n'est envoyée) avec pdf.js (lib/pdfjs/), chargé seulement à la première conversion.
   Chaque page devient une feuille : les mots d'une même ligne sont regroupés, puis alignés en colonnes d'après leur position.
   Un PDF scanné (simple image) n'a pas de texte : il ne peut pas être converti.
   Conception : Maître Aimé FACHOLA — Tél. +229 01 96 51 03 33 */
import { XlsxBook } from './xlsx.js';

let _pdfjs = null;
async function charger() {
  if (_pdfjs) return _pdfjs;
  const m = await import('../lib/pdfjs/pdf.min.mjs');
  m.GlobalWorkerOptions.workerSrc = new URL('../lib/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  return (_pdfjs = m);
}

/** nombre lu dans une cellule (« 1 234 », « 12,5 ») ; sinon le texte */
const valeur = (t) => {
  const s = String(t).trim(); if (/^-?\d{1,3}( \d{3})+$/.test(s)) return Number(s.replace(/ /g, ''));
  return /^-?(0|[1-9]\d{0,9})([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : s;
};

const NUM = /^[-+]?\d[\d.,]*%?$/;
/** pdf.js réunit parfois deux cellules voisines en un seul texte (« 1234 12,5 ») : on les sépare entre deux nombres, sauf « 1 234 » (milliers) */
function scinder(it) {
  const mots = String(it.s).split(/ +/).filter(Boolean); if (mots.length < 2) return [it];
  const groupes = [[mots[0]]];
  for (let k = 1; k < mots.length; k++) {
    const a = mots[k - 1], b = mots[k], milliers = /^\d{1,3}$/.test(a) && /^\d{3}$/.test(b);
    if (NUM.test(a) && NUM.test(b) && !milliers) groupes.push([b]); else groupes[groupes.length - 1].push(b);
  }
  if (groupes.length < 2) return [it];
  const total = String(it.s).length; let pos = 0;
  return groupes.map(g => { const s = g.join(' '), deb = String(it.s).indexOf(s, pos); pos = deb + s.length; return { s, x: it.x + it.w * deb / total, w: it.w * s.length / total, y: it.y, h: it.h }; });
}

/** regroupe les morceaux de texte d'une page en lignes de cellules, puis aligne les cellules en colonnes */
export function tableauDePage(items) {
  items = items.filter(i => String(i.s).trim() !== '').flatMap(scinder).sort((a, b) => b.y - a.y || a.x - b.x);
  const L = [];
  for (const it of items) { const l = L.find(q => Math.abs(q.y - it.y) <= Math.max(2, it.h * 0.45)); if (l) l.items.push(it); else L.push({ y: it.y, items: [it] }); }
  L.sort((a, b) => b.y - a.y);
  const lignes = L.map(l => {
    l.items.sort((a, b) => a.x - b.x); const cells = []; let cur = null;
    for (const it of l.items) {
      if (cur && it.x - (cur.x + cur.w) <= Math.max(2, it.h * 0.35)) { cur.s += (it.x - (cur.x + cur.w) > it.h * 0.12 ? ' ' : '') + it.s; cur.w = it.x + it.w - cur.x; }
      else { cur = { s: it.s, x: it.x, w: it.w }; cells.push(cur); }
    }
    return cells;
  });
  // nombre de colonnes = nombre de cellules le plus fréquent parmi les lignes à plusieurs cellules (les lignes complètes du tableau)
  const freq = {}; for (const c of lignes) if (c.length > 1) freq[c.length] = (freq[c.length] || 0) + 1;
  const m = +Object.keys(freq).sort((a, b) => freq[b] - freq[a] || b - a)[0] || 0;
  const bandes = [];
  if (m) for (const c of lignes) if (c.length === m) c.forEach((k, j) => { const b = bandes[j]; if (!b) bandes[j] = [k.x, k.x + k.w]; else { b[0] = Math.min(b[0], k.x); b[1] = Math.max(b[1], k.x + k.w); } });
  const recouvre = (k, bd) => Math.max(0, Math.min(k.x + k.w, bd[1]) - Math.max(k.x, bd[0]));
  return lignes.map(cells => {
    if (m && cells.length === m) return cells.map(k => k.s);
    const row = [];
    for (const k of cells) {
      let j = 0;
      if (bandes.length) {
        const rec = bandes.map(bd => recouvre(k, bd)), nb = rec.filter(x => x > 0).length;
        if (cells.length === 1 && !NUM.test(k.s)) j = 0;
        else if (nb) { let best = -1; rec.forEach((x, q) => { if (x > best) { best = x; j = q; } }); }
        else { const c = k.x + k.w / 2; let best = 1e9; bandes.forEach((bd, q) => { const d = Math.abs((bd[0] + bd[1]) / 2 - c); if (d < best) { best = d; j = q; } }); }
      }
      while (row[j] !== undefined) j++;
      row[j] = k.s;
    }
    return Array.from(row, v => v ?? '');
  });
}

/** Lit le PDF ; renvoie [{ page, rows }] (rows : tableaux de textes) */
export async function extraireTableaux(buffer, { maxPages = 300 } = {}) {
  const pdfjs = await charger();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const out = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const page = await doc.getPage(n), tc = await page.getTextContent();
    const items = tc.items.map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 8 }));
    out.push({ page: n, rows: tableauDePage(items) });
  }
  const total = out.reduce((a, p) => a + p.rows.length, 0);
  if (!total) throw new Error('aucun texte dans ce PDF : il est probablement scanné (image) — enregistrez-le depuis le logiciel d’origine, ou saisissez les données');
  return out;
}

/** feuilles au format de readXlsx (pour la reconnaissance automatique des statistiques) */
export const enFeuilles = (pages) => pages.map(p => ({ name: 'PDF page ' + p.page, rows: p.rows.map(r => r.map(valeur)) }));

/** classeur Excel : une feuille par page */
export async function versXlsx(pages) {
  const wb = new XlsxBook();
  for (const p of pages) {
    if (!p.rows.length) continue;
    const ws = wb.sheet('Page ' + p.page); const larg = {};
    p.rows.forEach((row, i) => row.forEach((v, j) => { const x = valeur(v); ws.set(i, j, x, i === 0 ? 'bold' : 'default'); larg[j] = Math.max(larg[j] || 6, Math.min(45, String(v).length + 2)); }));
    Object.entries(larg).forEach(([c, w]) => ws.width(+c, w));
  }
  if (!wb.sheets.length) throw new Error('aucune page à convertir');
  return wb.toBlob();
}
