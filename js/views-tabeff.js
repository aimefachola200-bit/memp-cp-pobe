/* République du Bénin — MEMP — « Les effectifs » : tableau de la circonscription scolaire puis de chaque zone pédagogique
   Écoles maternelles (petits, grands) et écoles primaires (CI … CM2) ; public / privé / total ; garçons, filles, total ;
   effectif des enseignants (FE, ACDPE, AME, ACDPCTD (AME), autres). Les chiffres viennent des fiches d'effectifs et du
   personnel déjà saisis dans l'application ; chaque case saisie peut être modifiée à la main (la correction est mémorisée,
   les totaux se recalculent). Exports Excel, Word et PDF.   Conception : Maître Aimé FACHOLA */
import { h, toast, download, clean, norm, currentSchoolYear } from './util.js';
import { db } from './db.js';
import { scoped } from './data.js';
import * as E from './effectifs-schema.js';
import { XlsxBook } from './xlsx.js';
import { APP } from './config.js';

const CLS = ['CI', 'CP', 'CE1', 'CE2', 'CM1', 'CM2'], EM = ['pet', 'gra'];
const LIB = { pet: 'Petits', gra: 'Grands', CI: 'CI', CP: 'CP', CE1: 'CE1', CE2: 'CE2', CM1: 'CM1', CM2: 'CM2' };
const STAT = [['FE', 'Fonctionnaires de l’État (FE)'], ['ACDPE', 'ACDPE'], ['ACDPCTD', 'ACDPCTD (AME)'], ['AUT', 'Autres (contractuels, bénévoles…)']];
const ENSEIGNANT = /^(direct|adjoint|enseign|instit|educat)/;
const estPrive = (s) => /priv/i.test(String(s?.secteur || ''));
const ROMAIN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const titre = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bPobe\b/, 'Pobè');
const ech = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n0 = (x) => { const n = parseInt(String(x ?? '').replace(/\s/g, ''), 10); return Number.isFinite(n) && n >= 0 ? n : 0; };

/** Chiffres calculés (avant corrections manuelles) pour un ensemble d'écoles : { 'e.pub.CI.G': 12, 'p.pri.FE.H': 2, 'p.pub.FE.X': 1 … } */
export function chiffresBase(schools, records, personnel, annee) {
  const b = {}, add = (k, v) => { b[k] = (b[k] || 0) + v; };
  for (const s of schools) {
    const sect = estPrive(s) ? 'pri' : 'pub', em = s.cycle === 'Maternelle';
    const rec = records.find(r => r.schoolId === s.id && r.annee === annee);
    if (rec && E.hasData(rec.data)) {
      const S = E.schemaOf(s.cycle), v = E.computeValues(S, rec.data);
      for (const c of (em ? EM : CLS)) for (const x of ['G', 'F']) { const q = E.show(S, v, 'tot', c, x); if (q !== null && q !== undefined) add(`e.${sect}.${c}.${x}`, +q || 0); }
    }
    let nb = 0;
    for (const p of personnel) if (p.schoolId === s.id && ENSEIGNANT.test(norm(p.fonction || ''))) {
      nb++; const st = p.statut === 'FE' ? 'FE' : p.statut === 'ACDPE' ? 'ACDPE' : /ACDPCTD|AME/.test(p.statut || '') ? 'ACDPCTD' : 'AUT';
      add(`p.${sect}.${st}.${/^f/i.test(p.sexe || '') ? 'F' : /^m/i.test(p.sexe || '') ? 'H' : 'X'}`, 1);
    }
    if (!nb && s.personnelFichier) { const pf = s.personnelFichier; for (const [st, k] of [['FE', 'FE'], ['ACDPE', 'ACDPE'], ['ACDPCTD', 'ACDPCTD'], ['ACDPCTD', 'AME'], ['AUT', 'Autres']]) add(`p.${sect}.${st}.X`, n0(pf[k])); }
  }
  return b;
}

const cleReg = (annee, portee) => `tabeff:${annee}:${portee}`;

export async function render(id, ctx) {
  const u = ctx.user;
  ctx.title('Les effectifs', 'Apprenants et enseignants : circonscription scolaire, puis zones pédagogiques — public / privé / total, modifiable');
  const [schools, records, personnel] = await Promise.all([scoped('schools', u), scoped('effectifs', u), scoped('personnel', u)]);
  const annees = [...new Set([currentSchoolYear(), ...records.map(r => r.annee)])].filter(Boolean).sort().reverse();
  let annee = annees[0], portee = 'CS', corr = {}, base = {}, ecoles = schools;
  const zones = [...new Set(schools.map(s => String(s.numZone || '')).filter(Boolean))].sort((a, b) => +a - +b);
  const depart = titre(u.departement || (schools[0] && schools[0].departement) || '');
  const cs = titre(u.nomCs || (schools[0] && schools[0].nomCs) || '');
  const libPortee = () => (portee === 'CS' ? '' : `Zone pédagogique N°${ROMAIN[+portee] || portee}`);
  const enTetes = () => [
    APP.republique || 'RÉPUBLIQUE DU BÉNIN', APP.ministere || 'MINISTÈRE DES ENSEIGNEMENTS MATERNEL ET PRIMAIRE',
    `Direction Départementale des Enseignements Maternel et Primaire${depart ? ' du ' + depart : ''}`,
    `Circonscription scolaire${cs ? ' de ' + cs : ''}`, libPortee(), `Année scolaire ${annee}`].filter(Boolean);

  /* ---------- calcul des valeurs affichées ---------- */
  const brut = (k) => (k in corr ? corr[k] : (base[k] || 0));
  const SECT = ['pub', 'pri'];
  function val(bloc, sect, ligne, sex) {
    if (sect === 'tot') return val(bloc, 'pub', ligne, sex) + val(bloc, 'pri', ligne, sex);
    if (sex === 'T') return colonnes(bloc).filter(c => c !== 'T').reduce((a, c) => a + val(bloc, sect, ligne, c), 0);
    if (bloc === 'e') {
      if (ligne === 'EM') return EM.reduce((a, c) => a + val('e', sect, c, sex), 0);
      if (ligne === 'EP') return CLS.reduce((a, c) => a + val('e', sect, c, sex), 0);
      if (ligne === 'ALL') return val('e', sect, 'EM', sex) + val('e', sect, 'EP', sex);
    } else if (ligne === 'ENS') return STAT.reduce((a, [st]) => a + val('p', sect, st, sex), 0);
    return brut(`${bloc}.${sect}.${ligne}.${sex}`);
  }

  /* ---------- structure des deux tableaux ---------- */
  const LIGNES_E = [
    { grp: 'Écoles maternelles' }, ...EM.map(c => ({ k: c, l: LIB[c], saisie: true })), { k: 'EM', l: 'Ensemble des écoles maternelles', tot: true },
    { grp: 'Écoles primaires' }, ...CLS.map(c => ({ k: c, l: LIB[c], saisie: true })), { k: 'EP', l: 'Ensemble des écoles primaires', tot: true },
    { k: 'ALL', l: 'Ensemble EM + EP', tot: true, gros: true }];
  const LIGNES_P = [...STAT.map(([k, l]) => ({ k, l, saisie: true })), { k: 'ENS', l: 'Ensemble des enseignants', tot: true, gros: true }];
  function colonnes(bloc) { return bloc === 'e' ? ['G', 'F', 'T'] : ['H', 'F', 'X', 'T']; }
  const lab = (x) => (x === 'X' ? 'NR' : x);
  const colsExp = (bloc) => colonnes(bloc).filter(c => c !== 'X');   // la colonne NR n'apparaît pas dans les fiches téléchargées
  const ENT = { pub: 'Public', pri: 'Privé', tot: 'Total (public + privé)' };

  const cellules = [];   // { el, bloc, sect, ligne, sex }
  function tableau(bloc) {
    const L = bloc === 'e' ? LIGNES_E : LIGNES_P, cols = colonnes(bloc), nb = 1 + 3 * cols.length;
    const th = (t, x = {}) => h('th', x, t);
    const thead = h('thead',
      h('tr', th(bloc === 'e' ? 'Apprenants' : 'Enseignants de la zone', { rowspan: 2 }), ...['pub', 'pri', 'tot'].map(s => th(ENT[s], { colspan: cols.length }))),
      h('tr', ...['pub', 'pri', 'tot'].flatMap(() => cols.map(c => th(lab(c))))));
    const tbody = h('tbody', L.map(r => {
      if (r.grp) return h('tr', { class: 'eff-grp' }, h('td', { colspan: nb }, r.grp));
      const tds = ['pub', 'pri', 'tot'].flatMap(s => cols.map(x => {
        const feuille = r.saisie && s !== 'tot' && x !== 'T';
        if (feuille) {
          const cle = `${bloc}.${s}.${r.k}.${x}`;
          const inp = h('input', { class: 'eff-in', type: 'text', inputmode: 'numeric', value: String(val(bloc, s, r.k, x)), 'aria-label': `${r.l} ${ENT[s]} ${lab(x)}`,
            onfocus: (e) => e.target.select(),
            oninput: (e) => { const t = e.target.value.replace(/[^\d]/g, ''); if (t !== e.target.value) e.target.value = t; corr[cle] = t === '' ? 0 : +t; inp.parentElement.classList.toggle('edite', (corr[cle] || 0) !== (base[cle] || 0)); majCalc(); sauver(); } });
          const td = h('td', { class: (cle in corr && corr[cle] !== (base[cle] || 0)) ? 'edite' : '' }, inp);
          return td;
        }
        const td = h('td', { class: 'calc' + (r.gros ? ' gros' : '') }, String(val(bloc, s, r.k, x)));
        cellules.push({ el: td, bloc, sect: s, ligne: r.k, sex: x });
        return td;
      }));
      return h('tr', { class: r.tot ? 'eff-stat' : '' }, h('td', { class: 'eff-l' }, r.l), ...tds);
    }));
    return h('div', { class: 'gridwrap' }, h('table', { class: 'eff tabeff' }, thead, tbody));
  }
  const majCalc = () => cellules.forEach(c => { c.el.textContent = String(val(c.bloc, c.sect, c.ligne, c.sex)); });
  let minuterie = null;
  const sauver = () => { clearTimeout(minuterie); minuterie = setTimeout(() => db.setting(cleReg(annee, portee), { ...corr }).catch(() => toast('Enregistrement impossible sur cet appareil.', 'err')), 400); };

  /* ---------- écran ---------- */
  const zone = h('div');
  const selAnnee = h('select', { class: 'search', 'aria-label': 'Année scolaire', onchange: (e) => { annee = e.target.value; charger(); } }, annees.map(a => h('option', { value: a }, a)));
  const selPortee = h('select', { class: 'search', 'aria-label': 'Niveau', onchange: (e) => { portee = e.target.value; charger(); } },
    h('option', { value: 'CS' }, `Circonscription scolaire${cs ? ' de ' + cs : ''}`), ...zones.map(z => h('option', { value: z }, `Zone pédagogique N°${ROMAIN[+z] || z}`)));
  async function charger() {
    ecoles = portee === 'CS' ? schools : schools.filter(s => String(s.numZone || '') === portee);
    base = chiffresBase(ecoles, records, personnel, annee);
    corr = (await db.setting(cleReg(annee, portee))) || {};
    dessiner();
  }
  function dessiner() {
    cellules.length = 0;
    const nbEcoles = ecoles.length, nbPriv = ecoles.filter(estPrive).length;
    zone.replaceChildren(
      h('div', { class: 'card tabeff-ent' }, ...enTetes().map((t, i) => h(i < 2 ? 'div' : 'p', { style: { textAlign: 'center', fontWeight: i < 4 ? '700' : '400', margin: '2px 0', fontSize: i < 2 ? '.8rem' : '.92rem' } }, t))),
      h('p', { class: 'hint' }, `${nbEcoles} école(s) dont ${nbPriv} privée(s). Les chiffres viennent des fiches d’effectifs et du personnel déjà enregistrés ; touchez une case pour la corriger (case colorée = corrigée à la main). Les totaux se recalculent.`),
      h('div', { class: 'card eff-wrap' }, h('h4', 'I. Effectifs des apprenants (G = garçons, F = filles, T = total)'), tableau('e')),
      h('div', { class: 'card eff-wrap' }, h('h4', 'II. Effectif des enseignants (H = hommes, F = femmes, NR = sexe non renseigné, T = total)'), tableau('p'),
        h('p', { class: 'hint' }, 'NR : agents dont le sexe n’est pas renseigné dans le fichier du personnel ; H + F + NR = T. Vous pouvez corriger les cases H, F et NR.')));
  }

  /* ---------- exports ---------- */
  const nomFic = () => clean(`Effectifs_${cs || 'CS'}_${portee === 'CS' ? 'CS' : 'ZP' + portee}_${annee}`);
  const ligneHtml = (bloc) => {
    const L = (bloc === 'e' ? LIGNES_E : LIGNES_P), cols = colsExp(bloc);
    const td = 'style="border:1px solid #444;padding:3px 5px;text-align:center"';
    let t = `<table style="border-collapse:collapse;width:100%;font-size:10pt"><thead><tr><th style="border:1px solid #444;padding:3px 5px;background:#e8f3ec" rowspan="2">${bloc === 'e' ? 'Apprenants' : 'Enseignants de la zone'}</th>` +
      ['pub', 'pri', 'tot'].map(s => `<th style="border:1px solid #444;padding:3px 5px;background:#e8f3ec" colspan="${cols.length}">${ENT[s]}</th>`).join('') + '</tr><tr>' +
      ['pub', 'pri', 'tot'].map(() => cols.map(c => `<th style="border:1px solid #444;padding:3px 5px;background:#e8f3ec">${lab(c)}</th>`).join('')).join('') + '</tr></thead><tbody>';
    for (const r of L) {
      if (r.grp) { t += `<tr><td colspan="${1 + 3 * cols.length}" style="border:1px solid #444;padding:3px 5px;background:#d9eadf;font-weight:bold">${ech(r.grp)}</td></tr>`; continue; }
      t += `<tr><td style="border:1px solid #444;padding:3px 5px;text-align:left${r.tot ? ';font-weight:bold' : ''}">${ech(r.l)}</td>` +
        ['pub', 'pri', 'tot'].map(s => cols.map(x => `<td ${td.replace('"', r.tot ? '"font-weight:bold;' : '"')}>${val(bloc, s, r.k, x)}</td>`).join('')).join('') + '</tr>';
    }
    return t + '</tbody></table>';
  };
  const documentHtml = () => `<style>@page{size:A4 landscape;margin:12mm}body{font-family:Arial,sans-serif}</style>
<div style="text-align:center;line-height:1.35;font-size:10pt"><b>${ech(enTetes()[0])}</b><br>${ech(enTetes()[1])}<br><br>${enTetes().slice(2, -1).map(t => `<b>${ech(t)}</b>`).join('<br>')}</div>
<h3 style="text-align:center;margin:10px 0 4px">LES EFFECTIFS — ANNÉE SCOLAIRE ${ech(annee)}</h3>
<p style="margin:6px 0 4px"><b>I. Effectifs des apprenants</b></p>${ligneHtml('e')}
<p style="margin:10px 0 4px"><b>II. Effectif des enseignants${portee === 'CS' ? ' de la circonscription' : ' de la zone pédagogique'}</b></p>${ligneHtml('p')}`;
  async function exporter(mode) {
    if (!window.DocExport) { toast('Export indisponible sur cet appareil.', 'err'); return; }
    await window.DocExport.telecharger(mode, `Les effectifs ${annee}`, documentHtml(), nomFic() + (mode === 'docx' ? '.docx' : '.pdf'));
  }
  async function excel() {
    const b = new XlsxBook(), ws = b.sheet(portee === 'CS' ? 'Circonscription' : 'Zone ' + portee);
    let r = 0;
    for (const t of enTetes()) { ws.set(r, 0, t, r < 2 ? 'bold' : 'note'); ws.merge(r, 0, r, 9); r++; }
    r++;
    for (const bloc of ['e', 'p']) {
      const cols = colsExp(bloc), L = (bloc === 'e' ? LIGNES_E : LIGNES_P);
      const nc = cols.length; ws.set(r, 0, bloc === 'e' ? 'I. Effectifs des apprenants' : 'II. Effectif des enseignants', 'section'); ws.merge(r, 0, r, 3 * nc); r++;
      ws.set(r, 0, bloc === 'e' ? 'Apprenants' : 'Enseignants', 'th'); ws.merge(r, 0, r + 1, 0);
      ['pub', 'pri', 'tot'].forEach((s, i) => { ws.set(r, 1 + i * nc, ENT[s], 'th'); ws.merge(r, 1 + i * nc, r, nc + i * nc); cols.forEach((c, j) => ws.set(r + 1, 1 + i * nc + j, lab(c), 'th')); });
      r += 2;
      for (const l of L) {
        if (l.grp) { ws.set(r, 0, l.grp, 'section'); ws.merge(r, 0, r, 3 * nc); r++; continue; }
        ws.set(r, 0, l.l, l.tot ? 'label' : 'td');
        ['pub', 'pri', 'tot'].forEach((s, i) => cols.forEach((x, j) => ws.set(r, 1 + i * nc + j, val(bloc, s, l.k, x), l.tot || s === 'tot' || x === 'T' ? 'calc' : 'tdn')));
        r++;
      }
      r++;
    }
    ws.width(0, 34); for (let c = 1; c <= 12; c++) ws.width(c, 9);
    download(await b.toBlob(), nomFic() + '.xlsx');
  }
  ctx.actions([
    { label: ' Excel', onClick: excel },
    { label: ' Word', onClick: () => exporter('docx') },
    { label: ' PDF', onClick: () => exporter('pdf') },
    { label: 'Rétablir les chiffres calculés', onClick: async () => { corr = {}; await db.setting(cleReg(annee, portee), {}); dessiner(); toast('Chiffres recalculés d’après les fiches.', 'ok'); } }]);
  ctx.el.append(h('div', { class: 'tbl-tools no-print' }, selAnnee, selPortee), zone);
  if (!records.length && !schools.length) ctx.el.append(h('p', { class: 'hint' }, 'Aucune école dans votre périmètre.'));
  await charger();
}
