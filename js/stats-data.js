/* République du Bénin — MEMP — Statistiques de la circonscription scolaire : apprenants, personnel, classes, CEP.
   Module sans dépendance DOM : lecture des fichiers Excel de la CS (points des apprenants publics et privés, personnel,
   classes autorisées / ouvertes, point du personnel), rattachement aux écoles et aux zones, agrégations, écarts types,
   prévisions CEP. Conception : Maître Aimé FACHOLA — Tél. +229 01 96 51 03 33 */

export const CLS = ['CI', 'CP', 'CE1', 'CE2', 'CM1', 'CM2'];
export const EMS = ['pet', 'gra'];
export const LIB = { CI: 'CI', CP: 'CP', CE1: 'CE1', CE2: 'CE2', CM1: 'CM1', CM2: 'CM2', pet: 'Petits', gra: 'Grands' };
export const STAT = [['FE', 'FE'], ['ACDPE', 'ACDPE'], ['AME', 'AME'], ['AUT', 'Autres']];
export const SECT = { pub: 'Public', pri: 'Privé' };

const maj = (s) => String(s == null ? '' : s).toUpperCase().replace(/Œ/g, 'OE').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const nk = (s) => maj(s).replace(/[^A-Z0-9]+/g, '');
const N = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
const txt = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const estTotal = (s) => /^(TOTAL|ENSEMBLE)\b/i.test(txt(s));

/* ------------------------------------------------------------------ noms et rattachement */
const PREFIXES = /^(EPPU|EPP|EPV|EPPR|EP|EM)\s+/i;
export const niveauDe = (nom) => (/^EM\s/i.test(txt(nom)) ? 'EM' : 'EP');
/** Noyau du nom : sans préfixe (EPP, EPV, EM…) ni mention « (Ex …) » / « Ex POBE/C » */
export function noyau(nom) {
  let t = maj(txt(nom)).replace(PREFIXES, '');
  t = t.replace(/\(.*?\)/g, ' ').replace(/\bEX\b.*$/, ' ');
  const k = nk(t); return ALIAS[k] || k;
}
const ALIAS = { IGBOOCHO: 'IGBOOTCHO' };   // coquilles connues d'un fichier à l'autre
/** Noyaux possibles d'une école du référentiel : nom principal et anciens noms « (Ex OTETAN/A) » */
export function noyauxRef(nom) {
  const t = maj(txt(nom)), out = new Set([noyau(nom)]);
  for (const m of t.matchAll(/\(?\bEX\.?\s+([^)]+)\)?/g)) out.add(nk(m[1]));
  return [...out].filter(Boolean);
}
export const cleDe = (nom, sect) => (sect || 'pub') + ':' + niveauDe(nom) + ':' + noyau(nom);

const MOTS_VIDES = new Set(['LA', 'LE', 'LES', 'L', 'DU', 'DE', 'DES', 'D', 'ET', 'EPV', 'EPP', 'EM', 'EPPU', 'ECOLE', 'ECOLES']);
const SYN = { CORUR: 'COEUR', STE: 'SAINTE', ST: 'SAINT', IMAN: 'IMAM', CELESE: 'CELESTE' };
const mots = (nom) => new Set(maj(txt(nom)).replace(/[^A-Z0-9]+/g, ' ').split(' ').map(w => SYN[w] || w).filter(w => w.length > 1 && !MOTS_VIDES.has(w)));
/** Rattache une entrée de statistiques à une école du référentiel (même secteur et même niveau). null si aucune ou ambiguë */
export function rattacher(e, schools) {
  const sect = e.sect, niv = e.niv, cand = schools.filter(s => (/priv/i.test(s.secteur || '') ? 'pri' : 'pub') === sect && (s.cycle === 'Maternelle' ? 'EM' : 'EP') === niv);
  const c0 = noyau(e.nom);
  for (const c of [c0, c0 + 'A']) {
    const t = cand.filter(s => noyauxRef(s.nom).includes(c));
    if (t.length === 1) return t[0];
  }
  if (c0.length >= 5) {
    const t = cand.filter(s => noyauxRef(s.nom).some(x => x.length >= 5 && (x.startsWith(c0) || c0.startsWith(x))));
    if (t.length === 1) return t[0];
  }
  // approche par les mots significatifs (noms écrits différemment d'un fichier à l'autre)
  const A = mots(e.nom); if (!A.size) return null;
  const sc = cand.map(s => { const B = mots(s.nom); let i = 0; for (const w of A) if (B.has(w)) i++; return { s, j: i / (A.size + B.size - i), i }; }).filter(x => x.i > 0 && x.j >= 0.3).sort((a, b) => b.j - a.j);
  if (sc.length && (sc.length === 1 || sc[0].j > sc[1].j)) return sc[0].s;
  return null;
}

/* ------------------------------------------------------------------ lecture des feuilles Excel */
const cellule = (r, i) => (r && r[i] != null ? r[i] : '');
const ligneTexte = (r) => (r || []).map(txt).join(' ');

function entree(M, nom, sect) {
  nom = txt(nom); const k = cleDe(nom, sect);
  if (!M.has(k)) M.set(k, { k, nom, sect, niv: niveauDe(nom) });
  return M.get(k);
}

/** Point des apprenants (public ou privé) : blocs « inscrits » et « présents », colonnes CI … CM2, TOTAL, par sexe */
function lireApprenants(rows, M, sectDefaut) {
  const titre = rows.slice(0, 14).map(ligneTexte).join(' ');
  const sect = /PRIV/i.test(titre) ? 'pri' : sectDefaut;
  const ri = rows.findIndex(r => (r || []).filter(c => /^(CI|CP|CE1|CE2|CM1|CM2)$/i.test(txt(c))).length >= 5);
  if (ri < 0) return 0;
  // blocs : libellés « EFFECTIF INSCRIT / PRESENT » situés au-dessus
  const blocs = [];
  for (let r = Math.max(0, ri - 3); r < ri; r++) (rows[r] || []).forEach((c, i) => { const t = maj(c); if (/INSCRIT/.test(t)) blocs.push([i, 'ins']); else if (/PRESENT/.test(t)) blocs.push([i, 'pre']); });
  blocs.sort((a, b) => a[0] - b[0]);
  const colonnes = [];
  (rows[ri] || []).forEach((c, i) => {
    const t = txt(c).toUpperCase(); if (!/^(CI|CP|CE1|CE2|CM1|CM2)$/.test(t)) return;
    let b = 'ins'; for (const [p, n] of blocs) if (p <= i) b = n;
    colonnes.push({ c: i, lvl: t, b });
  });
  const totauxCol = [];
  (rows[ri] || []).forEach((c, i) => { if (/^TOTAL$/i.test(txt(c))) { let b = 'ins'; for (const [p, nn] of blocs) if (p <= i) b = nn; totauxCol.push({ c: i, b }); } });
  let n = 0;
  for (let r = ri + 2; r < rows.length; r++) {
    const row = rows[r] || [], nom = txt(cellule(row, 1)); if (!nom) continue;
    if (estTotal(nom)) break;
    const e = entree(M, nom, sect), em = e.niv === 'EM';
    e.ins = e.ins || {}; e.pre = e.pre || {};
    const tot = totauxCol.map(c => [N(cellule(row, c.c)), N(cellule(row, c.c + 1)), c.b]);
    for (const col of colonnes) {
      const g = N(cellule(row, col.c)), f = N(cellule(row, col.c + 1));
      const lvl = em ? (col.lvl === 'CI' ? 'pet' : col.lvl === 'CP' ? 'gra' : null) : col.lvl; if (!lvl) continue;
      (col.b === 'pre' ? e.pre : e.ins)[lvl] = [g, f];
    }
    if (!blocs.some(b => b[1] === 'pre')) delete e.pre;
    for (const [tg, tf, b] of tot) { const d = (b === 'pre' ? e.pre : e.ins), s = niveaux(e).reduce((a, l) => [a[0] + (d[l] ? d[l][0] : 0), a[1] + (d[l] ? d[l][1] : 0)], [0, 0]); if ((tg || tf) && (tg !== s[0] || tf !== s[1])) (M.alertes = M.alertes || []).push(e.nom + (b === 'pre' ? ' (présents)' : '') + ' : total du fichier ' + tg + ' G / ' + tf + ' F, somme des cours ' + s[0] + ' G / ' + s[1] + ' F — somme des cours retenue'); }
    n++;
  }
  return n;
}

/** Personnel enseignant public par statut et par sexe (FE, ACDPE, AME, autres) */
function lirePersonnelPublic(rows, M) {
  let n = 0;
  for (let r = 2; r < rows.length; r++) {
    const row = rows[r] || [], nom = txt(cellule(row, 0)); if (!nom) continue;
    if (estTotal(nom)) break;
    const e = entree(M, nom, 'pub');
    e.per = { FE: [N(cellule(row, 1)), N(cellule(row, 2))], ACDPE: [N(cellule(row, 3)), N(cellule(row, 4))], AME: [N(cellule(row, 5)), N(cellule(row, 6))], AUT: [N(cellule(row, 7)), N(cellule(row, 8))] };
    n++;
  }
  return n;
}

/** Classes autorisées / ouvertes, classes par cours, salles (définitif, provisoire, sans mur), cantine */
function lireClasses(rows, M) {
  let n = 0;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [], nom = txt(cellule(row, 0)); if (!nom) continue;
    if (estTotal(nom)) break;
    const e = entree(M, nom, 'pub');
    e.cl = { cant: N(cellule(row, 2)), aut: N(cellule(row, 3)), ouv: N(cellule(row, 4)), CI: N(cellule(row, 5)), CP: N(cellule(row, 6)), CE1: N(cellule(row, 7)), CE2: N(cellule(row, 8)), CM1: N(cellule(row, 9)), CM2: N(cellule(row, 10)), def: N(cellule(row, 11)), prov: N(cellule(row, 12)), sm: N(cellule(row, 13)) };
    n++;
  }
  return n;
}

/** Point du personnel de la CS : classes/sections autorisées et ouvertes, enseignants présents, déficit */
function lirePoint(rows, M) {
  const ri = rows.findIndex(r => /PRESENTS/i.test(maj(ligneTexte(r))) && /DEFICIT/i.test(maj(ligneTexte(r))));
  if (ri < 0) return 0;
  let n = 0;
  for (let r = ri + 1; r < rows.length; r++) {
    const row = rows[r] || [], nom = txt(cellule(row, 1)); if (!nom || estTotal(nom)) continue;
    if (!/^(EM|EPP|EPV|EP)\b/i.test(nom)) continue;
    const e = entree(M, nom, 'pub'); e.cl = e.cl || {};
    const aut = N(cellule(row, 2)), ouv = N(cellule(row, 3));
    if (e.cl.aut == null || !e.cl.aut) e.cl.aut = aut; if (!e.cl.ouv) e.cl.ouv = ouv;
    e.pt = { present: N(cellule(row, 4)), deficit: parseInt(cellule(row, 5), 10) || 0, obs: txt(cellule(row, 6)) };
    n++;
  }
  return n;
}

/** Personnel du privé : hommes, femmes, total */
function lirePersonnelPrive(rows, M) {
  const ri = rows.findIndex(r => (r || []).filter(c => /^[HFT]$/i.test(txt(c))).length >= 3);
  if (ri < 0) return 0;
  let n = 0;
  for (let r = ri + 1; r < rows.length; r++) {
    const row = rows[r] || [], nom = txt(cellule(row, 1)); if (!nom) continue;
    if (estTotal(nom)) break;
    const e = entree(M, nom, 'pri'); e.pr = [N(cellule(row, 2)), N(cellule(row, 3))]; n++;
  }
  return n;
}

/** Analyse d'un classeur : sheets = [{ name, rows }] (sortie de readXlsx). Retourne { M: Map, lus: [{ feuille, type, n }], infos: [] } */
export function analyser(sheets) {
  const M = new Map(), lus = [], infos = [];
  for (const sh of sheets) {
    const rows = sh.rows || [], tete = maj(ligneTexte(rows[0])), tout = maj(rows.slice(0, 20).map(ligneTexte).join(' ')), nom = maj(sh.name);
    let type = '', n = 0;
    if (/NBRE D.ENSEIGNANTS FE/.test(tete)) { type = 'Personnel enseignant public (FE, ACDPE, AME, autres)'; n = lirePersonnelPublic(rows, M); }
    else if (/CLASSES AUTORISEES/.test(tete)) { type = 'Classes autorisées et ouvertes, salles, cantines'; n = lireClasses(rows, M); }
    else if (/PRESENTS/.test(tout) && /DEFICIT/.test(tout)) { type = 'Point du personnel (présents, déficit) et classes'; n = lirePoint(rows, M); }
    else if (/POINT DU PERSONNEL DU PRIVE/.test(tout)) { type = 'Personnel du privé'; n = lirePersonnelPrive(rows, M); }
    else if (/POINT DES APPRENANTS/.test(tout)) { type = /PRIV/.test(tout) ? 'Apprenants du privé (inscrits, présents)' : 'Apprenants du public'; n = lireApprenants(rows, M, 'pub'); }
    else if (/SAISIE DES INDICATEURS/.test(nom)) { infos.push('Feuille « ' + sh.name + ' » : modèle de saisie des indicateurs (aucune ligne de données) — ignorée.'); continue; }
    else if (/DONNEES STATISTIQUES|ACTIVITES PEDAGOGIQUES|SYNTHESE TRIMESTRIELLE|PROBLEMES MAJEURS|COMMENTAIRES/.test(nom)) { if (/DONNEES STATISTIQUES/.test(nom)) infos.push('Modèle du bilan trimestriel reconnu : utilisez « Pré-remplir le bilan trimestriel » (3 zones pédagogiques) ci-dessous.'); continue; }
    else { infos.push('Feuille « ' + sh.name + ' » non reconnue — ignorée.'); continue; }
    if (type) lus.push({ feuille: sh.name, type, n });
  }
  return { M, lus, infos, alertes: M.alertes || [] };
}

/** Écoles sans zone dans le référentiel, rattachées à la zone 3 de Pobè (décision de la CS) */
export const ZONE_3 = ['MARKAZALAMIR', 'LESPREMIERS', 'NONVIDEBOUSSARI2'];
export function corrigerZones(ds) {
  let n = 0;
  for (const e of Object.values(ds.ecoles)) if (!e.zone && ZONE_3.includes(noyau(e.nom))) { e.zone = '3'; n++; }
  return n;
}

/* ------------------------------------------------------------------ jeu de données */
export const vide = () => ({ ecoles: {}, cep: {}, tauxDefaut: [90, 90], tauxPri: null, tz: {}, hist: [] });
/** Fusionne les entrées lues dans le jeu de données (les champs lus remplacent les anciens ; le reste est conservé) */
export function fusionner(ds, M, schools) {
  let nouv = 0, maj_ = 0;
  for (const [k, p] of M) {
    let e = ds.ecoles[k];
    if (!e) { e = ds.ecoles[k] = { k, nom: p.nom, sect: p.sect, niv: p.niv, zone: '', sid: '' }; nouv++; } else maj_++;
    for (const f of ['ins', 'pre', 'per', 'pr', 'pt']) if (p[f]) e[f] = p[f];
    if (p.cl) e.cl = Object.assign({}, e.cl || {}, p.cl);
    if (p.zone && !e.zone) e.zone = String(p.zone);
    if (!e.sid && schools && schools.length) {
      const s = rattacher(e, schools);
      if (s) { e.sid = s.id; if (!e.zone) e.zone = String(s.numZone || ''); }
    }
  }
  return { nouv, maj: maj_ };
}

/* ------------------------------------------------------------------ calculs */
const somme2 = (a, b) => [(a ? a[0] : 0) + (b ? b[0] : 0), (a ? a[1] : 0) + (b ? b[1] : 0)];
export const niveaux = (e) => (e.niv === 'EM' ? EMS : CLS);
export function effectif(e, bloc = 'ins') {
  const d = e[bloc] || {}; let g = 0, f = 0;
  for (const l of niveaux(e)) { const v = d[l]; if (v) { g += v[0]; f += v[1]; } }
  return [g, f];
}
export const aEffectif = (e) => { const [g, f] = effectif(e); return g + f > 0; };
/** Classes ouvertes : valeur du fichier ; à défaut (privé) un cours = une classe quand l'effectif est renseigné (estimation) */
export function classesOuvertes(e) {
  if (e.cl && e.cl.ouv) return { n: e.cl.ouv, est: false };
  const d = e.ins || {}; let n = 0; for (const l of niveaux(e)) if (d[l] && d[l][0] + d[l][1] > 0) n++;
  return { n, est: n > 0 };
}
export function enseignants(e) {
  if (e.per) { let h = 0, f = 0; for (const [k] of STAT) { h += e.per[k][0]; f += e.per[k][1]; } return { h, f, x: 0, t: h + f }; }
  if (e.pr) return { h: e.pr[0], f: e.pr[1], x: 0, t: e.pr[0] + e.pr[1] };
  if (e.pt && e.pt.present) return { h: 0, f: 0, x: e.pt.present, t: e.pt.present };
  return { h: 0, f: 0, x: 0, t: 0 };
}
/** Totaux d'un groupe d'écoles */
export function totaux(list) {
  const T = { n: list.length, aut: 0, ouv: 0, ouvEst: 0, cla: 0, sec: 0, EPT: 0, EMT: 0, cls: {}, G: 0, F: 0, PG: 0, PF: 0, h: 0, f: 0, x: 0, ens: 0, cant: 0, def: 0, prov: 0, sm: 0, fe: [0, 0], acdpe: [0, 0], ame: [0, 0], aut2: [0, 0], deficit: 0, nbEff: 0 };
  for (const l of [...CLS, ...EMS]) T.cls[l] = [0, 0];
  for (const e of list) {
    const d = e.ins || {};
    for (const l of niveaux(e)) if (d[l]) T.cls[l] = somme2(T.cls[l], d[l]);
    const [g, f] = effectif(e); T.G += g; T.F += f; if (e.niv === 'EM') T.EMT += g + f; else T.EPT += g + f; if (g + f > 0) T.nbEff++;
    const [pg, pf] = effectif(e, 'pre'); T.PG += pg; T.PF += pf;
    const c = classesOuvertes(e); T.ouv += c.n; if (e.niv === 'EM') T.sec += c.n; else T.cla += c.n; if (c.est) T.ouvEst += c.n; T.aut += (e.cl && e.cl.aut) || 0;
    const en = enseignants(e); T.h += en.h; T.f += en.f; T.x += en.x; T.ens += en.t;
    if (e.cl) { T.cant += e.cl.cant || 0; T.def += e.cl.def || 0; T.prov += e.cl.prov || 0; T.sm += e.cl.sm || 0; }
    if (e.per) { T.fe = somme2(T.fe, e.per.FE); T.acdpe = somme2(T.acdpe, e.per.ACDPE); T.ame = somme2(T.ame, e.per.AME); T.aut2 = somme2(T.aut2, e.per.AUT); }
    if (e.pt) T.deficit += e.pt.deficit || 0;
  }
  T.T = T.G + T.F; T.PT = T.PG + T.PF;
  return T;
}
export const GROUPES = [
  ['EP:pub', 'Écoles primaires publiques', (e) => e.niv === 'EP' && e.sect === 'pub'],
  ['EP:pri', 'Écoles primaires privées', (e) => e.niv === 'EP' && e.sect === 'pri'],
  ['EM:pub', 'Écoles maternelles publiques', (e) => e.niv === 'EM' && e.sect === 'pub'],
  ['EM:pri', 'Écoles maternelles privées', (e) => e.niv === 'EM' && e.sect === 'pri']];
export const listeEcoles = (ds) => Object.values(ds.ecoles).sort((a, b) => a.niv.localeCompare(b.niv) || a.sect.localeCompare(b.sect) || a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
export const zonesDe = (ds) => [...new Set(Object.values(ds.ecoles).map(e => e.zone).filter(Boolean))].sort((a, b) => +a - +b);

/** Moyenne, écart type (population), minimum, maximum */
export function descr(vals) {
  const v = vals.filter(x => x !== null && x !== undefined && Number.isFinite(x));
  if (!v.length) return { n: 0, moy: null, et: null, min: null, max: null };
  const moy = v.reduce((a, b) => a + b, 0) / v.length, et = Math.sqrt(v.reduce((a, b) => a + (b - moy) * (b - moy), 0) / v.length);
  return { n: v.length, moy, et, min: Math.min(...v), max: Math.max(...v) };
}
/** Indicateurs par école (apprenants) pour les écarts types */
export function indicateurs(list) {
  const eff = [], fil = [], parClasse = [], parEns = [];
  for (const e of list) {
    const [g, f] = effectif(e); if (g + f <= 0) continue;
    eff.push(g + f); fil.push(100 * f / (g + f));
    const c = classesOuvertes(e).n; if (c > 0) parClasse.push((g + f) / c);
    const en = enseignants(e).t; if (en > 0) parEns.push((g + f) / en);
  }
  return [['Effectif des apprenants par école', descr(eff)], ['Part des filles (%)', descr(fil)], ['Apprenants par classe ouverte', descr(parClasse)], ['Apprenants par enseignant', descr(parEns)]];
}
export const pct = (a, b) => (b ? Math.round(1000 * a / b) / 10 : null);
export const fmtN = (x) => (x === null || x === undefined ? '' : Number(x).toLocaleString('fr-FR'));
export const fmtD = (x, d = 1) => (x === null || x === undefined ? '—' : Number(x).toFixed(d).replace('.', ','));
export const fmtP = (x) => (x === null || x === undefined ? '—' : String(x).replace('.', ',') + ' %');

/* ------------------------------------------------------------------ CEP et prévisions */
/** Taux de passage CM1 → CM2 par défaut d'un secteur (le privé peut avoir ses propres taux) */
export function tauxDe(ds, sect, zone) {
  const t = ds.tz && ds.tz[zone || '0'];
  if (t) { if (sect === 'pri' && t.p) return t.p; if (t.d) return t.d; }
  return sect === 'pri' && ds.tauxPri ? ds.tauxPri : ds.tauxDefaut;
}
/** Texte « 697 classes + 62 sections » : les sections de la maternelle ne se confondent pas avec les classes du primaire */
export const clSec = (T) => [T.cla ? T.cla + ' classe' + (T.cla > 1 ? 's' : '') : '', T.sec ? T.sec + ' section' + (T.sec > 1 ? 's' : '') : ''].filter(Boolean).join(' + ') || '0';
/** Écoles primaires ayant des élèves au CM2 : CM2 et CM1 par sexe, candidats prévus (modifiables), prévision de l'an prochain */
export function lignesCep(ds, filtre = () => true) {
  const out = [];
  for (const e of listeEcoles(ds)) {
    if (e.niv !== 'EP' || !filtre(e)) continue;
    const cm2 = (e.ins && e.ins.CM2) || [0, 0], cm1 = (e.ins && e.ins.CM1) || [0, 0];
    if (cm2[0] + cm2[1] + cm1[0] + cm1[1] <= 0) continue;
    const o = ds.cep[e.k] || {}, nn = (x, d) => (x === undefined || x === null || x === '' ? d : Math.max(0, Math.round(+x) || 0));
    const cg = nn(o.cg, cm2[0]), cf = nn(o.cf, cm2[1]), td = tauxDe(ds, e.sect, e.zone);
    const tg = o.tg === undefined || o.tg === '' ? td[0] : +o.tg, tf = o.tf === undefined || o.tf === '' ? td[1] : +o.tf;
    out.push({ e, cm2, cm1, cg, cf, tg, tf, pg: Math.round(cm1[0] * tg / 100), pf: Math.round(cm1[1] * tf / 100), modif: o.cg !== undefined || o.cf !== undefined || o.tg !== undefined || o.tf !== undefined });
  }
  return out.sort((a, b) => (a.e.sect === b.e.sect ? 0 : a.e.sect === 'pub' ? -1 : 1));
}
export const totalCep = (L) => L.reduce((a, l) => ({ n: a.n + (l.cg + l.cf > 0 ? 1 : 0), cg: a.cg + l.cg, cf: a.cf + l.cf, m1g: a.m1g + l.cm1[0], m1f: a.m1f + l.cm1[1], pg: a.pg + l.pg, pf: a.pf + l.pf, m2g: a.m2g + l.cm2[0], m2f: a.m2f + l.cm2[1] }), { n: 0, cg: 0, cf: 0, m1g: 0, m1f: 0, pg: 0, pf: 0, m2g: 0, m2f: 0 });

/* ------------------------------------------------------------------ bilan trimestriel : « 1. Données statistiques » (3 zones) */
/** Cases du tableau 1 du bilan (clés de bilan-schema : em_e, em_s, ep_e, ep_c, emh, emf, eph, epf, up_ep, up_em) pour un groupe d'écoles */
export function casesBilan(list, ups = null) {
  const em = list.filter(e => e.niv === 'EM'), ep = list.filter(e => e.niv === 'EP');
  const T = (l) => totaux(l), a = T(em), b = T(ep);
  const c = { em_e: String(em.length), em_s: String(a.ouv), ep_e: String(ep.length), ep_c: String(b.ouv), emh: String(a.h), emf: String(a.f), eph: String(b.h), epf: String(b.f) };
  // enseignants dont le sexe n'est pas renseigné (point du personnel du public) : non répartis
  c._nr = a.x + b.x;
  if (ups) { c.up_ep = String(ups.ep); c.up_em = String(ups.em); }
  return c;
}
