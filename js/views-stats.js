/* République du Bénin — MEMP — Application CP / DOSP : Statistiques de la circonscription scolaire.
   Apprenants (public, privé, EP, EM), personnel, classes et sections, tableaux par école, par zone pédagogique (3 zones) et pour la CS,
   écarts types, candidats au CEP de juin et prévision de l'année suivante (modifiables), import des fichiers Excel de la CS,
   mise à jour des données existantes (fiches d'effectifs, écoles), pré-remplissage du bilan trimestriel, exports PDF, Word, Excel.
   Données : magasin « dosp », genre « statscs » (une fiche par circonscription et par année).
   Conception : Maître Aimé FACHOLA — Tél. +229 01 96 51 03 33 */
import { h, uid, nowISO, toast, confirmBox, readAsBuffer, currentSchoolYear } from './util.js';
import { db } from './db.js';
import { scoped, addLog } from './data.js';
import { readXlsx, htmlVersXlsx } from './xlsx.js';
import { canEdit } from './workflow.js';
import * as E from './effectifs-schema.js';
import * as S from './stats-data.js';
import { newBilan } from './bilan-schema.js';
import { extraireTableaux, enFeuilles, versXlsx } from './pdf-tableaux.js';

const ROUTES_ONGLET = { statscs: 'synthese', statspublic: 'public', statsprive: 'prive', statszones: 'zones', statscep: 'cep', statscep28: 'cep28', statsimport: 'import' };
let FORCE = null;   // secteur imposé pendant la construction d'un tableau (exports)
const ST = { onglet: '', annee: '', zone: 'CS', sect: 'all' };
const ROMAIN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const base = (u, cs) => ({ codeCs: cs || u.codeCs || '', codeZone: '', departement: u.departement || '', by: u.username, created: nowISO() });
const TD = 'border:1px solid #444;padding:3px 5px;text-align:center;font-size:10px';
const zlib = (z) => (z ? 'Zone ' + (ROMAIN[+z] || z) : 'Sans zone');

/* ------------------------------------------------------------------ tableaux (même spécification pour l'écran, le PDF, le Word et l'Excel) */
/** cellule d'en-tête : [texte, colspan, rowspan] ; ligne : tableau, ou { c: [...], s: 'tot' | 'sub' | 'grp' } */
function htmlSpec(s) {
  let t = '<h4 style="margin:14px 0 4px;color:#006633">' + esc(s.titre) + '</h4>' + (s.note ? '<p style="font-size:10px;color:#555;margin:0 0 4px">' + esc(s.note) + '</p>' : '')
    + '<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%"><thead>';
  s.head.forEach(r => { t += '<tr>' + r.map(c => '<th style="' + TD + ';background:#006633;color:#fff"' + (c[1] > 1 ? ' colspan="' + c[1] + '"' : '') + (c[2] > 1 ? ' rowspan="' + c[2] + '"' : '') + '>' + esc(c[0]) + '</th>').join('') + '</tr>'; });
  t += '</thead><tbody>';
  const nc = Math.max(...s.head.map(r => r.reduce((a, c) => a + (c[1] || 1), 0)));
  const ligne = (r) => {
    const o = Array.isArray(r) ? { c: r, s: '' } : r;
    if (o.s === 'grp') return '<tr><td colspan="' + nc + '" style="' + TD + ';text-align:left;background:#eaf3ee;font-weight:bold">' + esc(o.c[0]) + '</td></tr>';
    const bg = o.s === 'tot' ? ';background:#d9eadf;font-weight:bold' : o.s === 'sub' ? ';background:#eef6f1;font-weight:bold' : '';
    return '<tr' + (o.s === 'tot' ? ' class="tot"' : '') + '>' + o.c.map((c, i) => '<td style="' + TD + (i === 0 ? ';text-align:left' : '') + bg + '">' + esc(c) + '</td>').join('') + '</tr>';
  };
  s.rows.forEach(r => { t += ligne(r); });
  return t + '</tbody></table></div>';
}
const ent = (cols) => cols.map(c => [c, 1, 2]);
const GFT = ['G', 'F', 'T'];
const gft = (a) => [a[0], a[1], a[0] + a[1]];

function triG(T, ls) { const o = []; for (const l of ls) o.push(...gft(T.cls[l] || [0, 0])); return o; }

/* ------------------------------------------------------------------ module */
export async function render(id, ctx) {
  ST.onglet = ROUTES_ONGLET[id] || ST.onglet || 'synthese';
  return ecran(ctx);
}

/** Bloc d'accès rapide du tableau de bord (statistiques de la CS par zone) — null si aucune donnée */
export async function blocAccueil(ctx) {
  const u = ctx.user, sch = await scoped('schools', u), pobe = /pob/i.test((sch[0] && sch[0].nomCs) || '');
  const ds = await chargerDs(u, null, pobe, sch); if (ds && pobe) { await amorcer(u, ds, sch); if (S.corrigerZones(ds)) await sauverDs(u, ds, sch); }
  const go = (r, o) => { if (o) ST.onglet = o; ctx.go(r); };
  const btn = (t, r, o) => h('button', { class: 'btn sm', onclick: () => go(r, o) }, t);
  const L = ds ? S.listeEcoles(ds) : [];
  if (!L.length) return h('div', { class: 'card' }, h('h3', 'Statistiques de la circonscription'), h('p', { class: 'sub' }, 'Aucune donnée statistique : importez les fichiers Excel de la CS (apprenants, personnel, classes).'),
    h('p', {}, btn('Importer / charger les données', 'statsimport', 'import')));
  const T = S.totaux(L), zs = S.zonesDe(ds);
  const stat = (n, l, r, o) => h('div', { class: 'stat', style: { cursor: 'pointer' }, onclick: () => go(r, o) }, h('b', S.fmtN(n)), h('span', l));
  const pubL = L.filter(e => e.sect === 'pub'), priL = L.filter(e => e.sect === 'pri');
  const rows = [...(ZPC ? [] : zs.map(z => [zlib(z), S.totaux(L.filter(e => e.zone === z))])), [CIRC(), T], ['dont écoles publiques', S.totaux(pubL)], ['dont écoles privées', S.totaux(priL)]].map(([lib, t], i, a) => h('tr', { style: i === a.length - 3 ? { fontWeight: 'bold', background: '#d9eadf' } : i > a.length - 3 ? { background: '#eef6f1' } : {} },
    h('td', { style: { textAlign: 'left' } }, lib), h('td', S.fmtN(t.n)), h('td', S.fmtN(t.cla)), h('td', S.fmtN(t.sec)), h('td', S.fmtN(t.G)), h('td', S.fmtN(t.F)), h('td', S.fmtN(t.T)), h('td', S.fmtN(t.ens)), h('td', S.fmtD(t.cla ? t.EPT / t.cla : null))));
  return h('div', { class: 'card' }, h('h3', ZPC ? 'Statistiques de ma zone (' + zlib(ZPC) + ') — apprenants et personnel' : 'Statistiques de la circonscription — apprenants et personnel'),
    h('div', { class: 'cards' }, stat(L.length, 'écoles (EP + EM, public et privé)', 'statscs', 'synthese'), stat(T.T, 'apprenants (' + S.fmtN(T.G) + ' G / ' + S.fmtN(T.F) + ' F)', 'statscs', 'synthese'),
      stat(T.ens, 'enseignants', 'statscs', 'personnel'), stat(S.totalCep(S.lignesCep(ds)).cg + S.totalCep(S.lignesCep(ds)).cf, 'candidats prévus au CEP 2027', 'statscep', 'cep'), stat(S.totalCep(S.lignesCep(ds)).pg + S.totalCep(S.lignesCep(ds)).pf, 'prévus au CEP 2028', 'statscep28', 'cep28')),
    h('div', { class: 'tbl-wrap', style: { overflowX: 'auto' } }, h('table', { class: 'eff' }, h('thead', h('tr', ...['Niveau', 'Écoles', 'Classes (primaire)', 'Sections (maternelle)', 'Garçons', 'Filles', 'Apprenants', 'Enseignants', 'App./classe (primaire)'].map(t => h('th', t)))), h('tbody', rows))),
    h('p', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' } }, btn('Circonscription', 'statscs', 'synthese'), btn('Public', 'statspublic', 'public'), btn('Privé', 'statsprive', 'prive'), btn('Par zone et CS', 'statszones', 'zones'), btn('CEP 2027', 'statscep', 'cep'), btn('Prévision CEP 2028', 'statscep28', 'cep28'), btn('Import / Export', 'statsimport', 'import')));
}

/* ------------------------------------------------------------------ stockage : un jeu de données PAR ZONE pédagogique
   (id statscs-<cs>-<année>-z<n>, codeZone = zone du CP) : un CP ne lit et n'écrit que sa zone ; la CS (CCS, administrateur) réunit les zones. */
let ZPC = null;   // numéro de zone du CP connecté (null pour la CS)
const znum = (z) => String(z || '0');
const CIRC = (maj) => (ZPC ? (maj ? zlib(ZPC).toUpperCase() : zlib(ZPC)) : (maj ? 'CIRCONSCRIPTION SCOLAIRE' : 'Circonscription scolaire'));
function zoneDe(u, schools) {
  if (!u || u.role !== 'CP') return null;
  let z = String(u.numZone || '');
  if (!z) { const s = (schools || []).find(x => x.numZone); z = s ? String(s.numZone) : ''; }
  return z || '?';
}
const codeZoneDe = (u, cs, z, schools) => {
  if (u.role === 'CP') return u.codeZone || '';
  const s = (schools || []).find(x => String(x.numZone) === String(z) && x.codeZone);
  return s ? s.codeZone : (z && z !== '0' ? (cs || 'CS') + '-ZP0' + z : '');
};
const noter = (ds, e) => { ds.hist.push(e); ds._nouv.push(e); };
const idRec = (cs, an, z) => 'statscs-' + (cs || 'cs') + '-' + an + '-z' + znum(z);

/** Réunit les jeux de données par zone en un seul (ce que l'utilisateur a le droit de voir) */
function reunir(recs, an, cs) {
  const ds = { ...S.vide(), annee: an, cs, kind: 'statscs', recs: {}, _nouv: [] }, vus = new Set();
  for (const r of recs) {
    ds.recs[znum(r.zn)] = r; Object.assign(ds.ecoles, r.ecoles || {}); Object.assign(ds.cep, r.cep || {});
    ds.tz[znum(r.zn)] = { d: r.tauxDefaut || null, p: r.tauxPri || null };
    for (const x of r.hist || []) { const c = x.date + '|' + x.action; if (!vus.has(c)) { vus.add(c); ds.hist.push(x); } }
  }
  ds.hist.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return ds;
}
/** Ancien jeu unique (versions 3058 à 3060) : réparti en jeux de zone, puis supprimé */
async function migrer(u, vieux, schools, cs) {
  for (const o of vieux) {
    const par = {};
    for (const e of Object.values(o.ecoles || {})) (par[znum(e.zone)] = par[znum(e.zone)] || []).push(e);
    for (const [z, es] of Object.entries(par)) {
      const id = idRec(cs, o.annee, z), ex = await db.get('dosp', id);
      const r = ex || { id, kind: 'statscs', annee: o.annee, zn: z, ...base(u, cs), codeZone: codeZoneDe(u, cs, z, schools), ecoles: {}, cep: {}, hist: [] };
      for (const e of es) { r.ecoles[e.k] = e; if (o.cep && o.cep[e.k]) r.cep[e.k] = o.cep[e.k]; }
      r.tauxDefaut = o.tauxDefaut || [90, 90]; r.tauxPri = o.tauxPri || null; r.hist = [...(o.hist || []), ...(r.hist || [])]; r.updated = nowISO();
      await db.put('dosp', r);
    }
    await db.del('dosp', o.id);
  }
}
async function chargerDs(u, annee, creer = true, schools = null) {
  schools = schools || await scoped('schools', u);
  const cs = u.codeCs || (schools[0] && schools[0].codeCs) || '';
  let toutes = (await db.all('dosp')).filter(r => r.kind === 'statscs' && (r.codeCs || '') === cs);
  const vieux = toutes.filter(r => r.zn === undefined);
  if (vieux.length && u.role !== 'CP') { await migrer(u, vieux, schools, cs); toutes = (await db.all('dosp')).filter(r => r.kind === 'statscs' && (r.codeCs || '') === cs); }
  const an = annee || ST.annee || (toutes.slice().sort((a, b) => String(b.annee).localeCompare(String(a.annee)))[0] || {}).annee || currentSchoolYear();
  const recs = toutes.filter(r => r.annee === an && r.zn !== undefined);
  ZPC = zoneDe(u, schools);
  if (!recs.length && !creer) return null;
  return reunir(recs, an, cs);
}
/** Enregistre le jeu de données : un enregistrement par zone (un CP n'écrit que le sien) */
async function sauverDs(u, ds, schools) {
  const zp = zoneDe(u, schools), zones = new Set([...Object.keys(ds.recs), ...Object.values(ds.ecoles).map(e => znum(e.zone))]);
  if (zp) { zones.clear(); zones.add(zp); }
  const now = nowISO();
  for (const z of zones) {
    const r = ds.recs[z] = ds.recs[z] || { id: idRec(ds.cs, ds.annee, z), kind: 'statscs', annee: ds.annee, zn: z, ...base(u, ds.cs), codeZone: codeZoneDe(u, ds.cs, z, schools) };
    const es = Object.values(ds.ecoles).filter(e => znum(e.zone) === z);
    r.ecoles = Object.fromEntries(es.map(e => [e.k, e])); r.cep = Object.fromEntries(es.filter(e => ds.cep[e.k]).map(e => [e.k, ds.cep[e.k]]));
    const tz = ds.tz[z] || {}; r.tauxDefaut = tz.d || ds.tauxDefaut; r.tauxPri = tz.p || null;
    r.hist = [...(r.hist || []), ...ds._nouv]; r.updated = now; r.vierge = !es.length && !!ds.vierge;
    await db.put('dosp', r);
  }
  ds._nouv = []; ds.updated = now;
}
/** Première ouverture dans la CS de Pobè : chaque zone absente reçoit les données des fichiers Excel de 2026-2027 fournies avec l'application */
async function amorcer(u, ds, schools) {
  if (!ds || ds.annee !== '2026-2027' || !/pob/i.test((schools[0] && schools[0].nomCs) || '')) return false;
  const zp = zoneDe(u, schools);
  try {
    const j = await (await fetch('data/stats-pobe-2026-2027.json')).json();
    const choisies = Object.entries(j.ecoles || {}).filter(([k, e]) => !ds.recs[znum(e.zone)] && (!zp || znum(e.zone) === zp));
    if (zp && zp !== '?' && !ds.recs[zp] && !choisies.length) return false;
    if (!choisies.length) return false;
    S.fusionner(ds, new Map(choisies), schools); noter(ds, { date: nowISO(), by: u.username, action: 'Données intégrées : ' + (j.source || 'fichier'), n: choisies.length });
    await sauverDs(u, ds, schools); return true;
  } catch (e) { return false; }
}

async function ecran(ctx) {
  const u = ctx.user;
  ctx.title(u.role === 'CP' ? 'Statistiques de ma zone' : 'Statistiques de la circonscription', 'Bilan de la circonscription, public et privé séparés, zones pédagogiques, CEP 2027 et prévision CEP 2028 — import et export Excel, Word, PDF');
  const holder = h('div'); ctx.el.append(holder);
  let ds = null, schools = [], rapport = null, pdfRes = null;
  const ANNEES = [];

  async function charger() {
    schools = await scoped('schools', u);
    const cs = u.codeCs || (schools[0] && schools[0].codeCs) || '';
    const tous = (await db.all('dosp')).filter(r => r.kind === 'statscs' && (r.codeCs || '') === cs);
    ZPC = zoneDe(u, schools);
    ANNEES.length = 0; ANNEES.push(...new Set([currentSchoolYear(), ...tous.map(r => r.annee)])); ANNEES.sort().reverse();
    if (!ST.annee || !ANNEES.includes(ST.annee)) ST.annee = ANNEES.includes('2026-2027') && tous.some(r => r.annee === '2026-2027') ? '2026-2027' : ANNEES[0];
    ds = await chargerDs(u, ST.annee, true, schools);
    await amorcer(u, ds, schools);
    if (S.corrigerZones(ds)) await sauver();
    if (ZPC && ZPC !== '?') ST.zone = ZPC;
  }
  const sauver = async () => sauverDs(u, ds, schools);
  /** un CP ne garde que les écoles de sa zone (les autres lignes des fichiers de la CS sont ignorées) */
  function horsZone() {
    if (!ZPC) return 0; let n = 0;
    for (const [k, e] of Object.entries(ds.ecoles)) if (znum(e.zone) !== ZPC) { delete ds.ecoles[k]; delete ds.cep[k]; n++; }
    return n;
  }
  async function integrerJson(j, silencieux) {
    const M = new Map(Object.entries(j.ecoles || {}));
    const r = S.fusionner(ds, M, schools); horsZone(); noter(ds, { date: nowISO(), by: u.username, action: 'Données intégrées : ' + (j.source || 'fichier'), n: M.size });
    await sauver(); if (!silencieux) toast(r.nouv + ' école(s) ajoutée(s), ' + r.maj + ' mise(s) à jour.');
  }

  /* ---------- sélection (zone, secteur) ---------- */
  /** secteur effectif : onglets Public / Privé = leur secteur ; onglet Circonscription = tous ; ailleurs, le sélecteur */
  const secteur = () => FORCE || (ST.onglet === 'public' ? 'pub' : ST.onglet === 'prive' ? 'pri' : ST.onglet === 'synthese' ? 'all' : ST.sect);
  const filtre = (e) => (ST.zone === 'CS' || e.zone === ST.zone) && (secteur() === 'all' || e.sect === secteur());
  const liste = () => S.listeEcoles(ds).filter(filtre);
  const listeS = (sect) => S.listeEcoles(ds).filter(e => sect === 'all' || e.sect === sect);
  const libPerim = () => (ST.zone === 'CS' ? CIRC() : zlib(ST.zone)) + (secteur() === 'all' ? ' — public et privé' : ' — ' + S.SECT[secteur()]);

  /* ---------- spécifications ---------- */
  function specBilan(L) {
    const sc = secteur();
    const ligne = (lib, l, s = '') => { const T = S.totaux(l); return { s, c: [lib + (T.ouvEst ? ' *' : ''), T.n, T.cla || '', T.sec || '', T.G, T.F, T.T, S.fmtP(S.pct(T.F, T.T)), T.ens, T.cla ? S.fmtD(T.EPT / T.cla) : '', T.sec ? S.fmtD(T.EMT / T.sec) : '', S.fmtD(T.ens ? T.T / T.ens : null)] }; };
    const g = (k) => L.filter(S.GROUPES.find(x => x[0] === k)[2]);
    const ep = L.filter(e => e.niv === 'EP'), em = L.filter(e => e.niv === 'EM');
    return { titre: 'Bilan des écoles et des apprenants — ' + libPerim(), note: (sc === 'pub' ? '' : '* classes et sections du privé estimées (un cours renseigné = une classe ou une section) : le fichier du privé ne les donne pas. ') + 'Les sections de la maternelle (petits, grands) sont comptées à part des classes du primaire.',
      head: [ent(['Catégorie', 'Écoles', 'Classes ouvertes (primaire)', 'Sections ouvertes (maternelle)', 'Garçons', 'Filles', 'Total apprenants', '% de filles', 'Enseignants', 'Apprenants par classe (primaire)', 'Apprenants par section (maternelle)', 'Apprenants par enseignant'])],
      rows: [...(sc !== 'pri' ? [ligne('Écoles primaires publiques', g('EP:pub'))] : []), ...(sc !== 'pub' ? [ligne('Écoles primaires privées', g('EP:pri'))] : []), ligne('TOTAL ÉCOLES PRIMAIRES', ep, 'sub'),
        ...(sc !== 'pri' ? [ligne('Écoles maternelles publiques', g('EM:pub'))] : []), ...(sc !== 'pub' ? [ligne('Écoles maternelles privées', g('EM:pri'))] : []), ligne('TOTAL ÉCOLES MATERNELLES', em, 'sub'), ligne(sc === 'all' ? 'ENSEMBLE EP + EM' : 'ENSEMBLE EP + EM — ' + S.SECT[sc].toLowerCase(), L, 'tot')] };
  }
  function specCours(L) {
    const sc = secteur();
    const lig = (lib, l, s) => ({ s, c: [lib].concat(triG(S.totaux(l), S.CLS), gft([S.totaux(l).G, S.totaux(l).F])) });
    const g = (k) => L.filter(S.GROUPES.find(x => x[0] === k)[2]), ep = L.filter(e => e.niv === 'EP');
    const lm = (lib, l, s) => { const T = S.totaux(l); return { s, c: [lib].concat(triG(T, S.EMS), gft([T.G, T.F])) }; };
    return [{ titre: 'Effectifs des apprenants par cours — écoles primaires — ' + libPerim(), head: [[['Catégorie', 1, 2]].concat(S.CLS.map(c => [c, 3, 1]), [['TOTAL', 3, 1]]), [].concat(...Array(7).fill(GFT)).map(x => [x, 1, 1])],
      rows: [...(sc !== 'pri' ? [lig('Écoles primaires publiques', g('EP:pub'), '')] : []), ...(sc !== 'pub' ? [lig('Écoles primaires privées', g('EP:pri'), '')] : []), lig('TOTAL ÉCOLES PRIMAIRES', ep, 'tot')] },
    { titre: 'Effectifs des enfants par section — écoles maternelles — ' + libPerim(), head: [[['Catégorie', 1, 2], ['Section des petits', 3, 1], ['Section des grands', 3, 1], ['TOTAL', 3, 1]], [].concat(...Array(3).fill(GFT)).map(x => [x, 1, 1])],
      rows: [...(sc !== 'pri' ? [lm('Écoles maternelles publiques', g('EM:pub'), '')] : []), ...(sc !== 'pub' ? [lm('Écoles maternelles privées', g('EM:pri'), '')] : []), lm('TOTAL ÉCOLES MATERNELLES', L.filter(e => e.niv === 'EM'), 'tot')] }];
  }
  function specZones() {
    const tous = listeS(secteur()), zs = [...S.zonesDe(ds)];
    if (tous.some(e => !e.zone)) zs.push('');
    const ligne = (lib, l, s) => { const em = S.totaux(l.filter(e => e.niv === 'EM')), ep = S.totaux(l.filter(e => e.niv === 'EP')), T = S.totaux(l);
      return { s, c: [lib, em.n, ep.n, em.sec, ep.cla, em.G, em.F, em.T, ep.G, ep.F, ep.T, T.G, T.F, T.T, S.fmtP(S.pct(T.F, T.T)), em.ens, ep.ens, T.ens] }; };
    return { titre: 'Synthèse par zone pédagogique et pour la circonscription scolaire' + (secteur() === 'all' ? ' — public et privé' : ' — ' + S.SECT[secteur()]),
      head: [[['Niveau', 1, 2], ['Écoles', 2, 1], ['Sections (EM) et classes (EP)', 2, 1], ['Maternelles', 3, 1], ['Primaires', 3, 1], ['Ensemble des apprenants', 3, 1], ['% filles', 1, 2], ['Enseignants', 3, 1]],
        ['EM', 'EP', 'Sections EM', 'Classes EP', 'G', 'F', 'T', 'G', 'F', 'T', 'G', 'F', 'T', 'EM', 'EP', 'Total'].map(x => [x, 1, 1])],
      rows: [...zs.map(z => ligne(zlib(z), tous.filter(e => e.zone === z), '')), ligne('TOTAL ' + CIRC(true), tous, 'tot')] };
  }
  function specZonesCat() {
    const tous = listeS(secteur()), zs = [...S.zonesDe(ds)], GR = S.GROUPES.filter(([k]) => secteur() === 'all' || k.endsWith(secteur()));
    const rows = [];
    for (const z of zs) {
      rows.push({ s: 'grp', c: [zlib(z)] });
      for (const [k, lib, fn] of GR) { const T = S.totaux(tous.filter(e => e.zone === z && fn(e))); rows.push([lib, T.n, T.ouv, T.G, T.F, T.T, T.ens, S.fmtD(T.ouv ? T.T / T.ouv : null)]); }
    }
    rows.push({ s: 'grp', c: [CIRC()] });
    for (const [k, lib, fn] of GR) { const T = S.totaux(tous.filter(fn)); rows.push({ s: 'sub', c: [lib, T.n, T.ouv, T.G, T.F, T.T, T.ens, S.fmtD(T.ouv ? T.T / T.ouv : null)] }); }
    const T = S.totaux(tous); rows.push({ s: 'tot', c: ['ENSEMBLE', T.n, S.clSec(T), T.G, T.F, T.T, T.ens, ''] });
    return { titre: 'Zones pédagogiques : détail par catégorie d’école', head: [ent(['Zone / catégorie', 'Écoles', 'Classes (primaire) ou sections (maternelle)', 'Garçons', 'Filles', 'Apprenants', 'Enseignants', 'Apprenants par classe ou par section'])], rows };
  }
  function specEcarts() {
    const tous = listeS(secteur()).filter(e => e.niv === 'EP'), zs = S.zonesDe(ds);
    const perims = [[CIRC(), tous], ...zs.map(z => [zlib(z), tous.filter(e => e.zone === z)])];
    const rows = [];
    const noms = S.indicateurs(tous).map(x => x[0]);
    noms.forEach((nom, i) => {
      rows.push({ s: 'grp', c: [nom] });
      for (const [lib, l] of perims) { const d = S.indicateurs(l)[i][1], cv = d.moy ? 100 * d.et / d.moy : null; rows.push([lib, d.n, S.fmtD(d.moy), S.fmtD(d.et), S.fmtD(d.min), S.fmtD(d.max), S.fmtP(cv === null ? null : Math.round(cv * 10) / 10)]); }
    });
    return { titre: 'Écoles primaires : moyennes et écarts types — ' + (secteur() === 'all' ? 'public et privé' : S.SECT[secteur()]), note: 'Écart type de population calculé sur les écoles ayant des effectifs ; coefficient de variation = écart type ÷ moyenne.',
      head: [ent(['Indicateur / périmètre', 'Écoles', 'Moyenne', 'Écart type', 'Minimum', 'Maximum', 'Coefficient de variation'])], rows };
  }
  function specEcolesEP(L) {
    const ls = L.filter(e => e.niv === 'EP'); let n = 0;
    const rows = ls.map(e => { const d = e.ins || {}, T = S.effectif(e), c = S.classesOuvertes(e); const o = [++n, e.nom, e.zone ? ROMAIN[+e.zone] || e.zone : '', e.sect === 'pri' ? 'Privé' : 'Public', c.n + (c.est ? '*' : '')];
      for (const l of S.CLS) o.push(...gft(d[l] || [0, 0])); o.push(...gft(T)); return o; });
    const T = S.totaux(ls); rows.push({ s: 'tot', c: ['', 'TOTAL', '', '', T.ouv].concat(triG(T, S.CLS), gft([T.G, T.F])) });
    return { titre: 'Écoles primaires : effectifs par cours — ' + libPerim(), head: [[['N°', 1, 2], ['École', 1, 2], ['Zone', 1, 2], ['Secteur', 1, 2], ['Classes', 1, 2]].concat(S.CLS.map(c => [c, 3, 1]), [['TOTAL', 3, 1]]), [].concat(...Array(7).fill(GFT)).map(x => [x, 1, 1])], rows };
  }
  function specEcolesEM(L) {
    const ls = L.filter(e => e.niv === 'EM'); let n = 0;
    const rows = ls.map(e => { const d = e.ins || {}, c = S.classesOuvertes(e); return [++n, e.nom, e.zone ? ROMAIN[+e.zone] || e.zone : '', e.sect === 'pri' ? 'Privé' : 'Public', c.n + (c.est ? '*' : ''), ...gft(d.pet || [0, 0]), ...gft(d.gra || [0, 0]), ...gft(S.effectif(e))]; });
    const T = S.totaux(ls); rows.push({ s: 'tot', c: ['', 'TOTAL', '', '', T.ouv].concat(triG(T, S.EMS), gft([T.G, T.F])) });
    return { titre: 'Écoles maternelles : effectifs par section — ' + libPerim(), head: [[['N°', 1, 2], ['École', 1, 2], ['Zone', 1, 2], ['Secteur', 1, 2], ['Sections', 1, 2], ['Petits', 3, 1], ['Grands', 3, 1], ['TOTAL', 3, 1]], [].concat(...Array(3).fill(GFT)).map(x => [x, 1, 1])], rows };
  }
  function specClasses(L) {
    let n = 0; const ls = L.filter(e => e.sect === 'pub' && e.niv === 'EP');
    const rows = ls.map(e => { const c = e.cl || {}; return [++n, e.nom, zl(e), c.aut || 0, c.ouv || 0, ...S.CLS.map(l => c[l] || 0), c.def || '', c.prov || '', c.sm || '', c.cant ? 'Oui' : (e.cl ? 'Non' : '')]; });
    const T = S.totaux(ls);
    const cl = (l) => ls.reduce((a, e) => a + (e.cl ? (e.cl[l] || 0) : 0), 0);
    rows.push({ s: 'tot', c: ['', 'TOTAL', '', T.aut, T.cla, ...S.CLS.map(cl), T.def, T.prov, T.sm, T.cant] });
    return { titre: 'Classes des écoles primaires publiques : autorisées, ouvertes, par cours, salles — ' + libPerim(), note: 'Source : fichiers « classes autorisées / ouvertes » et « point du personnel ». Les sections des maternelles sont dans le tableau suivant. Les cases vides du fichier restent à compléter.',
      head: [[['N°', 1, 2], ['École', 1, 2], ['Zone', 1, 2], ['Classes autorisées', 1, 2], ['Classes ouvertes', 1, 2], ['Classes ouvertes par cours', 6, 1], ['Salles (matériaux)', 3, 1], ['Cantine', 1, 2]], [...S.CLS, 'Définitifs', 'Provisoires', 'Sans mur ni toit'].map(x => [x, 1, 1])], rows };
  }
  function specSections(L) {
    let n = 0; const ls = L.filter(e => e.sect === 'pub' && e.niv === 'EM'); if (!ls.length) return [];
    const rows = ls.map(e => { const c = e.cl || {}, d = e.ins || {}; return [++n, e.nom, zl(e), c.aut || 0, c.ouv || 0, ...gft(d.pet || [0, 0]), ...gft(d.gra || [0, 0]), ...gft(S.effectif(e))]; });
    const T = S.totaux(ls); rows.push({ s: 'tot', c: ['', 'TOTAL', '', T.aut, T.sec].concat(triG(T, S.EMS), gft([T.G, T.F])) });
    return [{ titre: 'Sections des écoles maternelles publiques : autorisées, ouvertes et effectifs — ' + libPerim(), note: 'Une section de maternelle (petits, grands) ne se compte pas comme une classe du primaire.',
      head: [[['N°', 1, 2], ['École', 1, 2], ['Zone', 1, 2], ['Sections autorisées', 1, 2], ['Sections ouvertes', 1, 2], ['Petits', 3, 1], ['Grands', 3, 1], ['TOTAL', 3, 1]], [].concat(...Array(3).fill(GFT)).map(x => [x, 1, 1])], rows }];
  }
  function specPersonnel(L) {
    let n = 0; const ls = L.filter(e => e.niv === 'EP' && e.sect === 'pub');
    const rows = ls.map(e => { const p = e.per || { FE: [0, 0], ACDPE: [0, 0], AME: [0, 0], AUT: [0, 0] }, t = S.enseignants(e), pt = e.pt || {}; return [++n, e.nom, e.zone ? ROMAIN[+e.zone] || e.zone : '', ...S.STAT.flatMap(([k]) => p[k]), t.t, pt.present ?? '', pt.deficit ?? '']; });
    const T = S.totaux(ls); rows.push({ s: 'tot', c: ['', 'TOTAL', '', ...[T.fe, T.acdpe, T.ame, T.aut2].flat(), T.ens, ls.reduce((a, e) => a + ((e.pt && e.pt.present) || 0), 0), T.deficit] });
    const pri = L.filter(e => e.sect === 'pri'); let m = 0;
    const rows2 = pri.map(e => { const p = e.pr || [0, 0]; return [++m, e.nom, e.niv, e.zone ? ROMAIN[+e.zone] || e.zone : '', p[0], p[1], p[0] + p[1]]; });
    const P = S.totaux(pri); rows2.push({ s: 'tot', c: ['', 'TOTAL', '', '', P.h, P.f, P.ens] });
    const em = L.filter(e => e.niv === 'EM' && e.sect === 'pub'); let q = 0;
    const rows3 = em.map(e => { const pt = e.pt || {}; return [++q, e.nom, e.zone ? ROMAIN[+e.zone] || e.zone : '', (e.cl && e.cl.aut) || 0, (e.cl && e.cl.ouv) || 0, pt.present ?? '', pt.deficit ?? '', pt.obs || '']; });
    const Q = S.totaux(em); rows3.push({ s: 'tot', c: ['', 'TOTAL', '', Q.aut, Q.ouv, Q.ens, Q.deficit, ''] });
    const out = ls.length ? [{ titre: 'Personnel enseignant des écoles primaires publiques — ' + libPerim(), note: 'Déficit négatif = enseignants manquants (point du personnel du 08/10/2026).',
      head: [[['N°', 1, 2], ['École', 1, 2], ['Zone', 1, 2], ['FE', 2, 1], ['ACDPE', 2, 1], ['AME', 2, 1], ['Autres', 2, 1], ['Total', 1, 2], ['Présents (point)', 1, 2], ['Déficit', 1, 2]], ['M', 'F', 'M', 'F', 'M', 'F', 'M', 'F'].map(x => [x, 1, 1])], rows }] : [];
    if (pri.length) out.push({ titre: 'Personnel des écoles privées — ' + libPerim(), head: [ent(['N°', 'École', 'Niveau', 'Zone', 'Hommes', 'Femmes', 'Total'])], rows: rows2 });
    if (em.length) out.push({ titre: 'Écoles maternelles publiques : sections et enseignants — ' + libPerim(), head: [ent(['N°', 'École', 'Zone', 'Sections autorisées', 'Sections ouvertes', 'Éducateurs présents', 'Déficit', 'Observation'])], rows: rows3 });
    return out;
  }
  const lignesCep = () => S.lignesCep(ds, filtre);
  const zl = (e) => (e.zone ? ROMAIN[+e.zone] || e.zone : '');
  /** lignes d'école groupées par secteur (public, privé) avec sous-totaux, puis total */
  function groupes(L, ligne, tot, nbc) {
    const rows = []; let n = 0; const sects = secteur() === 'all' ? ['pub', 'pri'] : [secteur()];
    for (const s of sects) {
      const Ls = L.filter(l => l.e.sect === s); if (!Ls.length) continue;
      if (sects.length > 1) rows.push({ s: 'grp', c: ['Écoles ' + (s === 'pub' ? 'publiques' : 'privées')] });
      for (const l of Ls) rows.push(ligne(l, ++n));
      if (sects.length > 1) rows.push({ s: 'sub', c: tot('Total ' + (s === 'pub' ? 'public' : 'privé'), Ls) });
    }
    rows.push({ s: 'tot', c: tot('TOTAL' + (secteur() === 'all' ? ' ' + CIRC(true) : ' ' + S.SECT[secteur()].toUpperCase()), L) });
    return rows;
  }
  /** synthèse par zone des candidats : public, privé, ensemble */
  function specCepZones(mode) {
    const toutes = S.lignesCep(ds, (e) => secteur() === 'all' || e.sect === secteur()), zs = [...S.zonesDe(ds)];
    if (toutes.some(l => !l.e.zone)) zs.push('');
    const v = (l) => (mode === 28 ? [l.pg, l.pf] : [l.cg, l.cf]);
    const som = (Ls) => Ls.reduce((a, l) => { const [g, f] = v(l); return [a[0] + g, a[1] + f]; }, [0, 0]);
    const ligne = (lib, Ls, s) => { const p = som(Ls.filter(l => l.e.sect === 'pub')), q = som(Ls.filter(l => l.e.sect === 'pri')), t = som(Ls); return { s, c: [lib, Ls.filter(l => v(l)[0] + v(l)[1] > 0).length, ...gft(p), ...gft(q), ...gft(t)] }; };
    return { titre: mode === 28 ? 'Prévision du CEP de juin 2028 : synthèse par zone pédagogique' : 'Candidats au CEP de juin 2027 : synthèse par zone pédagogique',
      head: [[['Zone', 1, 2], ['Écoles', 1, 2], ['Public', 3, 1], ['Privé', 3, 1], ['Ensemble', 3, 1]], [...GFT, ...GFT, ...GFT].map(x => [x, 1, 1])],
      rows: [...zs.map(z => ligne(zlib(z), toutes.filter(l => (l.e.zone || '') === z), '')), ligne(CIRC(true), toutes, 'tot')] };
  }
  function specCep() {
    const L = lignesCep();
    const rows = groupes(L, (l, n) => [n, l.e.nom, zl(l.e), ...gft(l.cm2), l.cg, l.cf, l.cg + l.cf], (lib, Ls) => { const T = S.totalCep(Ls); return [lib, '', '', T.m2g, T.m2f, T.m2g + T.m2f, T.cg, T.cf, T.cg + T.cf]; });
    return { titre: 'Candidats au CEP de juin 2027 (élèves du CM2 de 2026-2027) — ' + libPerim(), note: 'Candidats prévus = effectif du CM2 par sexe (modifiable dans l’application).',
      head: [[['N°', 1, 2], ['École', 1, 2], ['Zone', 1, 2], ['CM2 en 2026-2027', 3, 1], ['Candidats prévus au CEP 2027', 3, 1]], [...GFT, ...GFT].map(x => [x, 1, 1])], rows };
  }
  function specCep28() {
    const L = lignesCep();
    const rows = groupes(L, (l, n) => [n, l.e.nom, zl(l.e), ...gft(l.cm1), l.tg, l.tf, l.pg, l.pf, l.pg + l.pf], (lib, Ls) => { const T = S.totalCep(Ls); return [lib, '', '', T.m1g, T.m1f, T.m1g + T.m1f, S.fmtP(S.pct(T.pg, T.m1g)), S.fmtP(S.pct(T.pf, T.m1f)), T.pg, T.pf, T.pg + T.pf]; });
    return { titre: 'Prévision du CEP de juin 2028 (CM1 de 2026-2027 devenant CM2 en 2027-2028) — ' + libPerim(), note: 'Effectif prévu = effectif du CM1 par sexe × taux de passage (modifiable : taux par défaut du public et du privé, ou école par école).',
      head: [[['N°', 1, 2], ['École', 1, 2], ['Zone', 1, 2], ['CM1 en 2026-2027', 3, 1], ['Taux de passage (%)', 2, 1], ['Candidats prévus au CEP 2028', 3, 1]], [...GFT, 'G', 'F', ...GFT].map(x => [x, 1, 1])], rows };
  }
  /** comparaison public / privé par zone (circonscription) */
  function specPartPrive() {
    const tous = S.listeEcoles(ds), zs = [...S.zonesDe(ds)]; if (tous.some(e => !e.zone)) zs.push('');
    const ligne = (lib, l, s) => { const p = S.totaux(l.filter(e => e.sect === 'pub')), q = S.totaux(l.filter(e => e.sect === 'pri')), T = S.totaux(l);
      return { s, c: [lib, p.n, q.n, p.cla, q.cla + (q.ouvEst ? ' *' : ''), p.sec, q.sec, p.G, p.F, p.T, q.G, q.F, q.T, T.T, S.fmtP(S.pct(q.T, T.T)), p.ens, q.ens] }; };
    return { titre: 'Public et privé : comparaison par zone pédagogique', note: '* classes du privé estimées. La part du privé est calculée sur le nombre d’apprenants.',
      head: [[['Zone', 1, 2], ['Écoles', 2, 1], ['Classes (primaire)', 2, 1], ['Sections (maternelle)', 2, 1], ['Apprenants du public', 3, 1], ['Apprenants du privé', 3, 1], ['Total apprenants', 1, 2], ['Part du privé', 1, 2], ['Enseignants', 2, 1]],
        ['Public', 'Privé', 'Public', 'Privé', 'Public', 'Privé', 'G', 'F', 'T', 'G', 'F', 'T', 'Public', 'Privé'].map(x => [x, 1, 1])],
      rows: [...zs.map(z => ligne(zlib(z), tous.filter(e => (e.zone || '') === z), '')), ligne(CIRC(true), tous, 'tot')] };
  }
  /** Tableau « 1. Données statistiques » du bilan trimestriel : 3 zones pédagogiques et total CS */
  function ups(z) { const s = schools.filter(x => String(x.numZone) === String(z)); return { ep: new Set(s.filter(x => x.cycle === 'Primaire' && x.up).map(x => x.up)).size, em: new Set(s.filter(x => x.cycle === 'Maternelle' && x.up).map(x => x.up)).size }; }
  function specBilanT1() {
    const tous = S.listeEcoles(ds), zs = ['1', '2', '3'];
    const ligne = (lib, l, up, s) => { const c = S.casesBilan(l, up), g = (k) => (c[k] === undefined || c[k] === '' ? '' : +c[k]), emok = !c._nr;
      const te = g('em_e') + g('ep_e'), tc = g('em_s') + g('ep_c');
      const emh = emok ? g('emh') : '', emf = emok ? g('emf') : '', emt = emok ? g('emh') + g('emf') : '';
      return { s, c: [lib, g('em_e'), g('em_s'), g('ep_e'), g('ep_c'), te, tc, emh, emf, emt, g('eph'), g('epf'), g('eph') + g('epf'), emok ? g('emh') + g('eph') : '', emok ? g('emf') + g('epf') : '', emok ? g('emh') + g('emf') + g('eph') + g('epf') : '', up ? up.ep : '', up ? up.em : '', up ? up.ep + up.em : ''] }; };
    const rows = [{ c: ['1. CRP (CCS)', 'Cf. total de la CS'].concat(Array(17).fill('')), s: '' }, ...zs.map((z, i) => ligne('CP Zone ' + (i + 1), tous.filter(e => e.zone === z), ups(z), '')),
      ligne('TOTAL CS', tous.filter(e => zs.includes(e.zone)), { ep: zs.reduce((a, z) => a + ups(z).ep, 0), em: zs.reduce((a, z) => a + ups(z).em, 0) }, 'tot')];
    return { titre: '1. Données statistiques sur le réseau d’animation pédagogique — Bilan trimestriel ' + ST.annee,
      note: 'Écoles publiques et privées ; sections / classes ouvertes (privé : estimées) ; effectifs des enseignants (sexe des éducateurs du public non précisé : cases à compléter à la main).',
      head: [[['Acteurs du réseau d’animation pédagogique', 1, 3], ['Taille physique du réseau (écoles et classes)', 6, 1], ['Effectif des enseignants', 9, 1], ['Unités pédagogiques', 3, 2]], [['Écoles maternelles', 2, 1], ['Écoles primaires', 2, 1], ['Total', 2, 1], ['Écoles maternelles', 3, 1], ['Écoles primaires', 3, 1], ['Total EM + EP', 3, 1]],
        ['Écoles', 'Sections', 'Écoles', 'Classes', 'Écoles', 'Classes', 'H', 'F', 'T', 'H', 'F', 'T', 'H', 'F', 'T', 'EP', 'EM', 'T'].map(x => [x, 1, 1])], rows };
  }

  /* ---------- exports ---------- */
  const nomCs = () => ((schools[0] && schools[0].nomCs) ? 'Circonscription scolaire de ' + schools[0].nomCs : 'Circonscription scolaire');
  /** tableaux d'un secteur (public, privé) ou de la circonscription (all) pour toute la circonscription */
  function specsSecteur(sect) {
    const z0 = ST.zone, f0 = FORCE; ST.zone = 'CS'; FORCE = sect;
    try {
      const L = liste(), s = [specBilan(L), ...specCours(L), specZones(), specZonesCat(), specEcarts(), specEcolesEP(L), specEcolesEM(L)];
      if (sect !== 'pri') s.push(specClasses(L), ...specSections(L));
      s.push(...specPersonnel(L)); return s;
    } finally { ST.zone = z0; FORCE = f0; }
  }
  const CLES = { synthese: 'BILAN DE LA CIRCONSCRIPTION (PUBLIC ET PRIVÉ)', public: 'STATISTIQUES DES ÉCOLES PUBLIQUES', prive: 'STATISTIQUES DES ÉCOLES PRIVÉES', zones: 'STATISTIQUES PAR ZONE PÉDAGOGIQUE ET CS', ecoles: 'STATISTIQUES PAR ÉCOLE', classes: 'CLASSES ET SECTIONS', personnel: 'PERSONNEL ENSEIGNANT',
    cep: 'CANDIDATS AU CEP DE JUIN 2027', cep28: 'PRÉVISION DU CEP DE JUIN 2028', bilan: 'BILAN TRIMESTRIEL — DONNÉES STATISTIQUES', tout: 'DOSSIER STATISTIQUE COMPLET' };
  function docHtml(cle) {
    const L = liste();
    const circ = () => { const z0 = ST.zone, f0 = FORCE; ST.zone = 'CS'; FORCE = 'all'; try { const A = liste(); return [specBilan(A), specPartPrive(), ...specCours(A), specZones(), specZonesCat(), specEcarts()]; } finally { ST.zone = z0; FORCE = f0; } };
    const cepAvec = (fn) => { const z0 = ST.zone, f0 = FORCE; ST.zone = 'CS'; FORCE = 'all'; try { return fn(); } finally { ST.zone = z0; FORCE = f0; } };
    const specs = cle === 'synthese' ? circ() : cle === 'public' ? specsSecteur('pub') : cle === 'prive' ? specsSecteur('pri')
      : cle === 'zones' ? [specZones(), specZonesCat(), specBilan(listeS(secteur()))]
      : cle === 'ecoles' ? [specEcolesEP(L), specEcolesEM(L)] : cle === 'classes' ? [specClasses(L), ...specSections(L)] : cle === 'personnel' ? specPersonnel(L)
      : cle === 'cep' ? [specCepZones(27), specCep()] : cle === 'cep28' ? [specCepZones(28), specCep28()]
      : cle === 'bilan' ? [specBilanT1()]
      : [...circ(), ...cepAvec(() => [specCepZones(27), specCep(), specCepZones(28), specCep28()]), { titre: 'PARTIE PUBLIC', head: [[['', 1, 1]]], rows: [] }, ...specsSecteur('pub'), { titre: 'PARTIE PRIVÉ', head: [[['', 1, 1]]], rows: [] }, ...specsSecteur('pri')];
    const titre = (CLES[cle] || 'STATISTIQUES') + ' — ' + ST.annee;
    return { titre, html: '<div><style>@page{size:A4 landscape;margin:10mm}</style><h3 style="text-align:center">RÉPUBLIQUE DU BÉNIN — MEMP</h3><p style="text-align:center">' + esc(nomCs()) + '</p><h3 style="text-align:center;color:#006633">' + esc(titre) + '</h3>'
      + specs.map(htmlSpec).join('') + '<p style="font-size:10px;color:#666">Conçu par Maître Aimé FACHOLA · Tél. +229 01 96 51 03 33</p></div>' };
  }
  function enregistrer(blob, nom) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  async function exporter(mode, cle) {
    const d = docHtml(cle), nom = 'Statistiques_' + cle + '_' + ST.annee;
    try {
      if (mode === 'xlsx') enregistrer(await htmlVersXlsx('<html><head><meta charset="utf-8"></head><body>' + d.html + '</body></html>', cle.slice(0, 28)), nom + '.xlsx');
      else if (window.DocExport) await window.DocExport.telecharger(mode, d.titre, d.html, nom);
      else window.print();
    } catch (e) { console.error(e); toast('Export impossible : ' + (e && e.message || e), 'err'); }
  }

  /* ---------- écrans ---------- */
  const btn = (txt, fn, cls = '') => h('button', { class: 'btn sm ' + cls, onclick: fn }, txt);
  const barre = (cle) => h('p', { class: 'no-print', style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, btn('PDF', () => exporter('pdf', cle)), btn('Word', () => exporter('docx', cle)), btn('Excel', () => exporter('xlsx', cle)));
  const tables = (specs) => h('div', { html: specs.map(htmlSpec).join('') });
  const sel = (k, opts) => h('select', { class: 'search', style: { maxWidth: '230px' }, onchange: (e) => { ST[k] = e.target.value; if (k === 'annee') ds = null; draw(); } }, opts.map(([v, l]) => h('option', { value: v, selected: ST[k] === v }, l)));

  const stat = (n, l) => h('div', { class: 'stat' }, h('b', S.fmtN(n)), h('span', l));
  const cartesCep = (L) => { const a = S.totalCep(L); return [stat(a.cg + a.cf, 'candidats prévus au CEP 2027 (' + a.cg + ' G / ' + a.cf + ' F)'), stat(a.pg + a.pf, 'candidats prévus au CEP 2028 (' + a.pg + ' G / ' + a.pf + ' F)')]; };
  function vueSynthese() {
    const L = liste(), T = S.totaux(L), P = S.totaux(L.filter(e => e.sect === 'pub')), Q = S.totaux(L.filter(e => e.sect === 'pri'));
    return [h('p', { class: 'sub' }, 'Bilan de la circonscription : toutes les écoles, publiques et privées. Le détail du public et celui du privé sont dans les onglets « Public » et « Privé ».'),
      h('div', { class: 'cards' }, stat(T.n, 'écoles'), stat(T.T, 'apprenants (' + S.fmtN(T.G) + ' G / ' + S.fmtN(T.F) + ' F)'), stat(P.T, 'apprenants du public'), stat(Q.T, 'apprenants du privé (' + S.fmtD(S.pct(Q.T, T.T)) + ' %)'), stat(T.cla, 'classes ouvertes (primaire)'), stat(T.sec, 'sections ouvertes (maternelle)'), stat(T.ens, 'enseignants'), ...cartesCep(lignesCep())),
      barre('synthese'), tables([specBilan(L), specPartPrive(), ...specCours(L), specEcarts()])];
  }
  function vueSecteur() {
    const L = liste(), T = S.totaux(L), pri = secteur() === 'pri';
    return [h('p', { class: 'sub' }, pri ? 'Écoles privées à part : leurs effectifs, leur personnel et leur synthèse par zone. Le nombre de classes du privé est estimé (un cours renseigné = une classe) car le fichier ne le donne pas.' : 'Écoles publiques : effectifs, classes, personnel et synthèse par zone.'),
      h('div', { class: 'cards' }, stat(T.n, pri ? 'écoles privées' : 'écoles publiques'), stat(T.T, 'apprenants (' + S.fmtN(T.G) + ' G / ' + S.fmtN(T.F) + ' F)'), stat(T.cla, 'classes du primaire' + (pri ? ' (estimées)' : '')), stat(T.sec, 'sections de la maternelle' + (pri ? ' (estimées)' : '')), stat(T.ens, 'enseignants'), ...cartesCep(lignesCep())),
      barre(pri ? 'prive' : 'public'), tables([specBilan(L), specZones(), specZonesCat(), ...specCours(L), specEcarts(), specCepZones(27), specCepZones(28)]), tables([specEcolesEP(L), specEcolesEM(L), ...specPersonnel(L)])];
  }
  function vueZones() {
    return [h('p', { class: 'sub' }, 'La circonscription compte 3 zones pédagogiques. Chaque école est rattachée à sa zone (modifiable dans l’onglet « Par école »).'), barre('zones'), tables([specZones(), specZonesCat()])];
  }
  function vueEcoles() {
    const L = liste(), sans = L.filter(e => !e.zone);
    const zsel = (e) => h('select', { onchange: async (ev) => { e.zone = ev.target.value; await sauver(); draw(); } }, h('option', { value: '' }, '—'), ['1', '2', '3'].map(z => h('option', { value: z, selected: e.zone === z }, ROMAIN[+z])));
    return [barre('ecoles'), sans.length ? h('div', { class: 'card', style: { borderColor: '#c60' } }, h('b', sans.length + ' école(s) sans zone : choisissez la zone'), h('div', {}, sans.map(e => h('p', {}, e.nom + ' (' + (e.sect === 'pri' ? 'privé' : 'public') + ') ', zsel(e))))) : null,
      tables([specEcolesEP(L), specEcolesEM(L)])];
  }
  function vueCep(mode) {
    const L = lignesCep(), T = S.totalCep(L), m28 = mode === 28;
    const champ = (e, k, val, base_, w = '54px') => h('input', { type: 'number', min: '0', style: { width: w }, value: val, title: 'Valeur du fichier : ' + base_,
      onchange: async (ev) => { const o = ds.cep[e.k] = ds.cep[e.k] || {}; if (ev.target.value === '') delete o[k]; else o[k] = +ev.target.value; await sauver(); draw(); } });
    const tdc = (x) => h('td', {}, x), rz = (l) => (l.e.zone ? ROMAIN[+l.e.zone] || l.e.zone : '—');
    const efface = (l, ks) => btn('Valeurs du fichier', async () => { for (const k of ks) if (ds.cep[l.e.k]) delete ds.cep[l.e.k][k]; await sauver(); draw(); });
    const rows = L.map((l, i) => h('tr', { style: (m28 ? l.tg !== S.tauxDe(ds, l.e.sect, l.e.zone)[0] || l.tf !== S.tauxDe(ds, l.e.sect, l.e.zone)[1] : l.cg !== l.cm2[0] || l.cf !== l.cm2[1]) ? { background: '#fffbe6' } : {} },
      h('td', L.slice(0, i).filter(x => (x.e.sect === 'pri') === (l.e.sect === 'pri')).length + 1), h('td', { style: { textAlign: 'left' } }, l.e.nom), h('td', l.e.sect === 'pri' ? 'Privé' : 'Public'), h('td', rz(l)),
      ...(m28 ? [h('td', l.cm1[0] + ' / ' + l.cm1[1]), tdc(champ(l.e, 'tg', l.tg, S.tauxDe(ds, l.e.sect, l.e.zone)[0], '50px')), tdc(champ(l.e, 'tf', l.tf, S.tauxDe(ds, l.e.sect, l.e.zone)[1], '50px')), h('td', l.pg), h('td', l.pf), h('td', l.pg + l.pf), h('td', efface(l, ['tg', 'tf']))]
        : [h('td', l.cm2[0] + ' / ' + l.cm2[1]), tdc(champ(l.e, 'cg', l.cg, l.cm2[0])), tdc(champ(l.e, 'cf', l.cf, l.cm2[1])), h('td', l.cg + l.cf), h('td', efface(l, ['cg', 'cf']))])));
    const sous = (lib, Ls) => { const a = S.totalCep(Ls); return m28 ? lib + ' : ' + (a.pg + a.pf) + ' (' + a.pg + ' G / ' + a.pf + ' F)' : lib + ' : ' + (a.cg + a.cf) + ' (' + a.cg + ' G / ' + a.cf + ' F)'; };
    const tr = (lib, Ls, bold) => { const a = S.totalCep(Ls); return h('tr', { style: { fontWeight: 'bold', background: bold ? '#d9eadf' : '#eef6f1' } }, h('td', ''), h('td', { style: { textAlign: 'left' } }, lib), h('td', ''), h('td', ''),
      ...(m28 ? [h('td', a.m1g + ' / ' + a.m1f), h('td', S.fmtP(S.pct(a.pg, a.m1g))), h('td', S.fmtP(S.pct(a.pf, a.m1f))), h('td', a.pg), h('td', a.pf), h('td', a.pg + a.pf), h('td', '')] : [h('td', a.m2g + ' / ' + a.m2f), h('td', a.cg), h('td', a.cf), h('td', a.cg + a.cf), h('td', '')])); };
    const entete = (lib, Ls) => h('tr', { style: { fontWeight: 'bold', background: '#cfe3f5' } }, h('td', { colspan: m28 ? 11 : 9, style: { textAlign: 'left' } }, lib + ' — ' + Ls.length + ' école(s)'));
    const cibles = ZPC ? [ZPC] : ST.zone === 'CS' ? [...S.zonesDe(ds)] : [ST.zone];
    const taux = (sect, lib) => { const td = S.tauxDe(ds, sect, cibles[0]);
      const g = h('input', { type: 'number', min: '0', max: '100', style: { width: '56px' }, value: td[0] }), f = h('input', { type: 'number', min: '0', max: '100', style: { width: '56px' }, value: td[1] });
      return h('p', {}, h('b', lib + ' — taux de passage CM1 → CM2 : '), 'garçons ', g, ' % filles ', f, ' % ', btn('Appliquer aux écoles ' + (sect === 'pri' ? 'privées' : 'publiques') + (cibles.length === 1 ? ' de ' + zlib(cibles[0]) : ' de toutes les zones'), async () => {
        const v = [Math.min(100, +g.value || 0), Math.min(100, +f.value || 0)];
        for (const z of cibles) { const o = ds.tz[znum(z)] = ds.tz[znum(z)] || { d: null, p: null }; if (sect === 'pri') o.p = v; else o.d = v; }
        for (const e of Object.values(ds.ecoles)) if (e.sect === sect && cibles.includes(znum(e.zone)) && ds.cep[e.k]) { delete ds.cep[e.k].tg; delete ds.cep[e.k].tf; }
        await sauver(); draw(); }, 'primary')); };
    const pub = L.filter(l => l.e.sect === 'pub'), pri = L.filter(l => l.e.sect === 'pri');
    return [h('p', { class: 'sub' }, m28 ? 'Prévision du CEP de juin 2028 : les élèves de CM1 de 2026-2027 seront au CM2 en 2027-2028. Effectif prévu = CM1 × taux de passage par sexe, avec des taux propres au public et au privé, modifiables école par école (cases jaunes = taux modifiés).'
      : 'Candidats au CEP de juin 2027 : ce sont les élèves du CM2 de 2026-2027. L’effectif du fichier est repris et reste modifiable par sexe (cases jaunes = valeurs modifiées).'),
      h('div', { class: 'cards' }, stat(m28 ? T.pg + T.pf : T.cg + T.cf, m28 ? 'candidats prévus au CEP 2028 (' + T.pg + ' G / ' + T.pf + ' F)' : 'candidats prévus au CEP 2027 (' + T.cg + ' G / ' + T.cf + ' F)'), stat(T.n, 'écoles concernées'),
        stat(m28 ? S.totalCep(pub).pg + S.totalCep(pub).pf : S.totalCep(pub).cg + S.totalCep(pub).cf, 'dans le public'), stat(m28 ? S.totalCep(pri).pg + S.totalCep(pri).pf : S.totalCep(pri).cg + S.totalCep(pri).cf, 'dans le privé')),
      ...(m28 ? [taux('pub', 'Public'), taux('pri', 'Privé')] : []),
      barre(m28 ? 'cep28' : 'cep'), h('div', { class: 'tbl-wrap', style: { overflowX: 'auto' } }, h('table', { class: 'eff', style: { fontSize: '11px' } },
        h('thead', h('tr', ...(m28 ? ['N°', 'École', 'Secteur', 'Zone', 'CM1 (G / F)', 'Taux G %', 'Taux F %', 'CEP 2028 G', 'CEP 2028 F', 'Total', ''] : ['N°', 'École', 'Secteur', 'Zone', 'CM2 (G / F)', 'Candidats G', 'Candidats F', 'Total', '']).map(t_ => h('th', t_)))),
        h('tbody', rows.length ? [...(pub.length ? [entete('ÉCOLES PUBLIQUES', pub), ...rows.filter((_, i) => L[i].e.sect !== 'pri'), tr('Total public', pub)] : []), ...(pri.length ? [entete('ÉCOLES PRIVÉES', pri), ...rows.filter((_, i) => L[i].e.sect === 'pri'), tr('Total privé', pri)] : []), tr('TOTAL GÉNÉRAL (public + privé)', L, true)] : h('tr', h('td', { colspan: 11 }, 'Aucune école avec des effectifs de CM1 ou de CM2 : importez le point des apprenants.'))))),
      tables([specCepZones(m28 ? 28 : 27)])];
  }

  async function importer(files, pre = []) {
    const lus = [], infos = [], alertes = [], tout = new Map();
    const sources = [];
    for (const f of files) { try { sources.push({ name: f.name, sheets: await readXlsx(await readAsBuffer(f)) }); } catch (e) { infos.push(f.name + ' : fichier illisible (' + e.message + ')'); } }
    sources.push(...pre); files = sources.map(x => ({ name: x.name }));
    for (let q = 0; q < sources.length; q++) {
      const f = { name: sources[q].name }, sheets = sources[q].sheets;
      const r = S.analyser(sheets);
      for (const [k, v] of r.M) { const o = tout.get(k) || { k, nom: v.nom, sect: v.sect, niv: v.niv }; for (const c of ['ins', 'pre', 'per', 'pr', 'pt']) if (v[c]) o[c] = v[c]; if (v.cl) o.cl = Object.assign({}, o.cl || {}, v.cl); tout.set(k, o); }
      r.lus.forEach(x => lus.push({ fichier: f.name, ...x })); infos.push(...r.infos.map(x => f.name + ' : ' + x)); alertes.push(...r.alertes.map(x => f.name + ' : ' + x));
    }
    if (!tout.size) { rapport = { lus, infos, alertes, res: null }; return draw(); }
    const res = S.fusionner(ds, tout, schools); const ignorees = horsZone(); res.ignorees = ignorees; noter(ds, { date: nowISO(), by: u.username, action: 'Import Excel : ' + files.map(f => f.name).join(', ') + (ignorees ? ' (' + ignorees + ' école(s) hors de votre zone ignorée(s))' : ''), n: tout.size - ignorees });
    await sauver(); await addLog(u, { action: 'Import Excel statistiques', target: files.length + ' fichier(s) — ' + res.nouv + ' nouvelle(s) école(s), ' + res.maj + ' mise(s) à jour' });
    rapport = { lus, infos, alertes, res }; toast('Import terminé : ' + (tout.size - res.ignorees) + ' école(s) de ' + (ZPC ? 'votre zone' : 'la circonscription') + ' intégrée(s)' + (res.ignorees ? ' ; ' + res.ignorees + ' école(s) d’autres zones ignorée(s)' : '') + '.'); draw();
  }

  /** Met à jour les données existantes : fiches d'effectifs (direct par cours et par sexe) et fiches école (personnel, classes) */
  async function appliquer() {
    const byId = new Map(schools.map(s => [s.id, s])), cibles = S.listeEcoles(ds).filter(e => e.sid && byId.has(e.sid));
    if (!cibles.length) return toast('Aucune école des statistiques n’est rattachée à une école de l’application.', 'warn');
    if (!(await confirmBox('Mettre à jour ' + cibles.length + ' école(s) de l’application ? Les effectifs par cours et par sexe, le personnel et les classes de ' + ST.annee + ' seront remplacés par ceux des statistiques (fiches verrouillées ou avec répartition par âge : non modifiées).', 'Mettre à jour'))) return;
    let nf = 0, ns = 0; const refus = [];
    for (const e of cibles) {
      const s = byId.get(e.sid);
      if (S.aEffectif(e)) {
        let rec = await db.get('effectifs', E.effId(s.id, ST.annee)); const nouveau = !rec; if (!rec) rec = E.newRecord(s, ST.annee, u);
        const avecAges = Object.entries(rec.data || {}).some(([k, v]) => /^age\./.test(k) && String(v ?? '') !== '');
        if (!nouveau && !canEdit(u, rec)) refus.push(e.nom + ' (fiche ' + rec.statut + ')');
        else if (avecAges) refus.push(e.nom + ' (répartition par âge saisie)');
        else {
          for (const l of S.niveaux(e)) { const v = (e.ins || {})[l]; if (!v) continue; rec.data['dir.' + l + '.G'] = String(v[0]); rec.data['dir.' + l + '.F'] = String(v[1]); }
          rec.updated = nowISO(); (rec.history = rec.history || []).push({ date: nowISO(), action: 'Mise à jour depuis les statistiques de la CS', by: u.username });
          await db.put('effectifs', rec); nf++;
        }
      }
      let chg = false;
      if (e.per) { s.personnelFichier = { FE: e.per.FE[0] + e.per.FE[1], ACDPE: e.per.ACDPE[0] + e.per.ACDPE[1], AME: e.per.AME[0] + e.per.AME[1], Autres: e.per.AUT[0] + e.per.AUT[1], total: S.enseignants(e).t }; chg = true; }
      if (e.cl && e.cl.aut) { s.classesAutorisees = e.cl.aut; chg = true; }
      if (e.cl && e.cl.ouv) { s.classesOuvertes = e.cl.ouv; chg = true; }
      if (e.zone && !s.numZone) { s.numZone = e.zone; chg = true; }
      if (chg) { await db.put('schools', s); ns++; }
    }
    await addLog(u, { action: 'Mise à jour depuis les statistiques de la CS', target: nf + ' fiche(s) d’effectifs, ' + ns + ' école(s) — ' + ST.annee });
    toast(nf + ' fiche(s) d’effectifs et ' + ns + ' fiche(s) école mises à jour.' + (refus.length ? ' Non modifiées : ' + refus.slice(0, 6).join(', ') + (refus.length > 6 ? '…' : '') : ''), refus.length ? 'warn' : 'ok', 7000);
  }

  /** Pré-remplit le tableau 1 du bilan trimestriel (T1) : CS (3 zones) ou zone du CP */
  async function preremplirBilan() {
    const tous = S.listeEcoles(ds), zones = ['1', '2', '3'], niveau = u.role === 'CP' ? 'ZONE' : 'CS';
    if (!['CP', 'CCS', 'ADMIN'].includes(u.role)) return toast('Le bilan est rempli par le CP (zone) ou le CCS (circonscription) : téléchargez le tableau ci-dessous.', 'warn');
    const zoneNum = u.role === 'CP' ? String(ZPC || '') : '';
    if (niveau === 'ZONE' && !zones.includes(zoneNum)) return toast('Votre zone pédagogique n’est pas renseignée (1, 2 ou 3).', 'warn');
    const cle = (b) => [b.niveau, b.periode, b.annee, b.codeCs, b.codeZone].join('|');
    let b = newBilan({ niveau, periode: 'T1', annee: ST.annee, user: u, zones: 3, zoneNum });
    const ex = (await db.all('bilans')).find(x => cle(x) === cle(b));
    if (ex) { if (!(await confirmBox('Un bilan du trimestre 1 existe déjà : remplacer les cases du tableau 1 (données statistiques) par celles des statistiques ?', 'Remplacer'))) return; b = ex; }
    else { b.id = uid(); b.created = nowISO(); b.history = [{ date: nowISO(), action: 'Création (pré-remplie depuis les statistiques)', by: u.username }]; }
    const poser = (acteur, l, up) => { const c = S.casesBilan(l, up); for (const [k, v] of Object.entries(c)) { if (k[0] === '_' || v === '' || v === undefined) continue; if (c._nr && /^em[hf]$/.test(k)) continue; b.data['t1.' + acteur + '.' + k] = v; } };
    if (niveau === 'ZONE') poser(b.actors[0].k, tous.filter(e => e.zone === zoneNum), ups(zoneNum));
    else zones.forEach((z, i) => poser('z' + (i + 1), tous.filter(e => e.zone === z), ups(z)));
    b.updated = nowISO(); await db.put('bilans', b); await addLog(u, { action: 'Bilan pré-rempli depuis les statistiques', target: (niveau === 'CS' ? 'CS' : 'Zone ' + zoneNum) + ' — T1 ' + ST.annee, refId: b.id });
    toast('Tableau 1 du bilan trimestriel rempli ; les autres tableaux restent à saisir. Ouvrez « Bilans trimestriel / annuel ».', 'ok', 6000);
  }

  /** Téléverser un PDF (texte) : extraction des tableaux, aperçu, téléchargement en Excel ou reprise dans les statistiques */
  async function convertirPdf(f) {
    toast('Lecture du PDF « ' + f.name + ' »…', 'ok', 2500);
    try { pdfRes = { nom: f.name, pages: await extraireTableaux(await readAsBuffer(f)) }; toast('PDF converti : ' + pdfRes.pages.reduce((a, p) => a + p.rows.length, 0) + ' ligne(s) sur ' + pdfRes.pages.length + ' page(s).', 'ok'); }
    catch (e) { pdfRes = null; toast('Conversion impossible : ' + e.message, 'warn', 8000); }
    draw();
  }
  function vuePdf() {
    const inp = h('input', { type: 'file', accept: '.pdf,application/pdf', style: { display: 'none' }, onchange: (e) => { if (e.target.files[0]) convertirPdf(e.target.files[0]); } });
    const base_ = (pdfRes ? pdfRes.nom : 'tableaux').replace(/\.pdf$/i, '');
    return h('div', { class: 'card' }, h('h3', 'Téléverser un PDF et le convertir en Excel'),
      h('p', { class: 'sub' }, 'Pour un PDF « texte » (liste, relevé, tableau de la CS) : les tableaux sont lus dans votre appareil, page par page. Vérifiez l’aperçu, puis téléchargez-les en Excel ou reprenez-les dans les statistiques. Un PDF scanné (image) ne peut pas être converti.'),
      h('p', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, inp, btn('Choisir un PDF…', () => inp.click(), 'primary'),
        pdfRes ? btn('Télécharger en Excel', async () => { try { enregistrer(await versXlsx(pdfRes.pages), base_ + '.xlsx'); } catch (e) { toast(e.message, 'warn'); } }) : null,
        pdfRes ? btn('Reprendre dans les statistiques', async () => { await importer([], [{ name: pdfRes.nom, sheets: enFeuilles(pdfRes.pages) }]); }) : null),
      pdfRes ? h('div', {}, h('p', { class: 'sub' }, pdfRes.nom + ' : ' + pdfRes.pages.length + ' page(s). Aperçu des premières lignes :'),
        ...pdfRes.pages.slice(0, 3).map(p => h('details', { open: p.page === 1 }, h('summary', 'Page ' + p.page + ' — ' + p.rows.length + ' ligne(s)'),
          h('div', { style: { overflowX: 'auto' } }, h('table', { style: { borderCollapse: 'collapse', fontSize: '10px' } }, h('tbody', p.rows.slice(0, 12).map(r => h('tr', r.map(c => h('td', { style: TD }, String(c)))))))))) ) : null);
  }

  function vueImport() {
    const input = h('input', { type: 'file', accept: '.xlsx', multiple: true, style: { display: 'none' }, onchange: (e) => { if (e.target.files.length) importer([...e.target.files]); } });
    const L = S.listeEcoles(ds), T = S.totaux(L), sansSid = L.filter(e => !e.sid).length;
    return [h('div', { class: 'card' }, h('h3', 'Importer les fichiers Excel de la circonscription'),
      h('p', { class: 'sub' }, 'Choisissez un ou plusieurs fichiers : point des apprenants du public, statistiques du personnel et des apprenants du privé, classes autorisées / ouvertes, point du personnel. Chaque feuille est reconnue automatiquement ; les écoles sont rattachées à leur zone et fusionnées avec les données déjà présentes.'),
      h('p', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, input, btn('Choisir les fichiers Excel…', () => input.click(), 'primary'),
        btn('Mettre à jour les fiches d’effectifs et les écoles', appliquer), btn('Pré-remplir le bilan trimestriel (T1)', preremplirBilan)),
      rapport ? h('div', { class: 'card' }, h('h4', 'Dernier import'), rapport.lus.length ? h('ul', rapport.lus.map(x => h('li', x.fichier + ' › ' + x.feuille + ' : ' + x.type + ' — ' + x.n + ' ligne(s)'))) : h('p', 'Aucune feuille reconnue.'),
        rapport.res ? h('p', (rapport.res.nouv + rapport.res.maj - (rapport.res.ignorees || 0)) + ' école(s) intégrée(s)' + (rapport.res.ignorees ? ' — ' + rapport.res.ignorees + ' école(s) hors de votre zone ignorée(s).' : '.')) : null,
        ...rapport.infos.map(x => h('p', { class: 'sub' }, x)), rapport.alertes.length ? h('details', h('summary', { style: { color: '#c60' } }, rapport.alertes.length + ' total(s) du fichier différent(s) de la somme des cours'), h('ul', rapport.alertes.map(x => h('li', x)))) : null) : null,
      h('p', { class: 'sub' }, L.length + ' école(s) en mémoire pour ' + ST.annee + ' — ' + S.fmtN(T.T) + ' apprenants — ' + sansSid + ' école(s) non rattachée(s) au référentiel des écoles de l’application (mise à jour des fiches impossible pour celles-ci).'),
      h('p', { class: 'sub' }, 'Un fichier PDF se convertit d’abord en Excel (cadre ci-dessous) ; les exports PDF et Word servent à l’impression.')),
    vuePdf(),
    h('div', { class: 'card' }, h('h3', 'Exporter'), h('p', { class: 'sub' }, 'Dossier statistique complet (synthèse, zones, écarts types, écoles, classes, personnel, CEP), ou le seul tableau « 1. Données statistiques » du bilan trimestriel (3 zones).'),
      h('p', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, h('b', 'Dossier complet : '), btn('PDF', () => exporter('pdf', 'tout')), btn('Word', () => exporter('docx', 'tout')), btn('Excel', () => exporter('xlsx', 'tout'))),
      h('p', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, h('b', 'Bilan trimestriel, tableau 1 : '), btn('PDF', () => exporter('pdf', 'bilan')), btn('Word', () => exporter('docx', 'bilan')), btn('Excel', () => exporter('xlsx', 'bilan'))),
      tables([specBilanT1()])),
    h('div', { class: 'card' }, h('h3', 'Journal'), L.length ? h('ul', ds.hist.slice(-8).reverse().map(x => h('li', new Date(x.date).toLocaleString('fr-FR') + ' — ' + x.action + ' (' + x.n + ')'))) : h('p', { class: 'sub' }, 'Aucun import.'),
      btn('Vider les statistiques de cette année', async () => { if (!(await confirmBox('Supprimer toutes les statistiques de ' + ST.annee + ' ? (les fiches d’effectifs ne sont pas touchées)', 'Supprimer', true))) return; ds.ecoles = {}; ds.cep = {}; ds.vierge = true; noter(ds, { date: nowISO(), by: u.username, action: 'Statistiques vidées', n: 0 }); await sauver(); rapport = null; draw(); }))];
  }

  async function draw() {
    if (!ds) await charger();
    const zs = S.zonesDe(ds), tabs = [['synthese', ZPC ? 'Ma zone (public + privé)' : 'Circonscription (public + privé)'], ['public', 'Public'], ['prive', 'Privé'], ...(ZPC ? [] : [['zones', 'Par zone et CS']]), ['ecoles', 'Par école'], ['classes', 'Classes et sections'], ['personnel', 'Personnel'], ['cep', 'CEP 2027'], ['cep28', 'Prévision CEP 2028'], ['import', 'Import / Export']];
    const L = liste();
    const corps = ST.onglet === 'synthese' ? vueSynthese() : ST.onglet === 'public' || ST.onglet === 'prive' ? vueSecteur() : ST.onglet === 'zones' ? vueZones() : ST.onglet === 'ecoles' ? vueEcoles()
      : ST.onglet === 'classes' ? [barre('classes'), tables([specClasses(L), ...specSections(L)])] : ST.onglet === 'personnel' ? [barre('personnel'), tables(specPersonnel(L))] : ST.onglet === 'cep' ? vueCep(27) : ST.onglet === 'cep28' ? vueCep(28) : vueImport();
    holder.replaceChildren(...[
      h('div', { class: 'tbl-tools no-print' }, sel('annee', ANNEES.map(y => [y, 'Année ' + y])), ZPC || ST.onglet === 'import' || ST.onglet === 'zones' || ST.onglet === 'synthese' ? null : sel('zone', [['CS', 'Circonscription scolaire'], ...zs.map(z => [z, zlib(z)])]),
        ['zones', 'ecoles', 'classes', 'personnel', 'cep', 'cep28'].includes(ST.onglet) ? sel('sect', [['all', 'Public et privé'], ['pub', 'Public'], ['pri', 'Privé']]) : null),
      ZPC && ZPC !== '?' ? h('p', { class: 'sub no-print', style: { margin: '4px 0' } }, 'Vous travaillez sur ' + zlib(ZPC) + ' : seules les données de votre zone sont affichées, modifiables et exportables.') : null,
      ZPC === '?' ? h('p', { style: { color: '#c00' } }, 'Votre zone pédagogique n’est pas renseignée dans votre compte : demandez à la CS de la renseigner.') : null,
      ['CP', 'CCS', 'ADMIN'].includes(u.role) && ST.onglet !== 'import' ? h('p', { class: 'no-print', style: { margin: '4px 0' } }, btn('Remplir mon bilan trimestriel (T1) avec ces données', preremplirBilan, 'primary'), ' ', h('span', { class: 'sub' }, 'Le tableau 1 est rempli ; les autres tableaux du bilan restent à saisir.')) : null,
      h('div', { class: 'seg', style: { display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '8px 0' } }, tabs.map(([k, l]) => h('button', { class: 'btn sm' + (k === ST.onglet ? ' primary' : ''), onclick: () => { ST.onglet = k; draw(); } }, l))),
      h('div', { class: 'card' }, ...corps)].filter(Boolean));
    ctx.status(S.listeEcoles(ds).length + ' école(s) — ' + libPerim() + ' — ' + ST.annee);
  }
  await draw();
}
