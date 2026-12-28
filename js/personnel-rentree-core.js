/* Fusion du personnel des rapports de rentrée 2026-2027 (CS Pobè, zones 1 et 3) dans la liste du personnel de l'application.
   Règles : on n'écrase jamais une valeur déjà saisie ; on complète les champs vides (sexe, matricule, grade, diplômes, indice,
   cours tenus, année de naissance) ; un agent absent de l'école est ajouté ; la même personne n'est jamais ajoutée deux fois. */
const N = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/Œ/g, 'OE').replace(/\bSTE\b/g, 'SAINTE');
const T = (s) => N(s).replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(x => x && x !== 'EPSE' && x !== 'EPOUSE' && x !== 'EP');
const STOP = /\b(EPP|EPM|EPV|EP|EM|EMC|EMPP|CSP|ECOLE|MATERNELLE|PUBLIQUE|LE|LA|LES|L|DE|DU|D|DES|ET)\b/g;
export const cleEcole = (nom, maternelle) => (maternelle ? 'M:' : 'P:') + N(nom).replace(/'/g, ' ').replace(STOP, ' ').replace(/[^A-Z0-9/]+/g, '');
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);
const pre = (x, y) => x === y || (x.length >= 3 && y.length >= 3 && (x.startsWith(y) || y.startsWith(x)));
/** rec = {nom, pre} de la fiche ; full = « nom et prénoms » de l'agent déjà enregistré */
export function memePersonne(rec, full) {
  const R = T(rec.nom), P = T(full); if (!R.length || !P.length) return false;
  if (!R.every(r => P.some(p => pre(r, p)))) return false;
  const autres = P.filter(p => !R.some(r => pre(r, p))), G = T(rec.pre || '');
  const longs = G.filter(g => g.length >= 3);
  if (longs.length && autres.some(a => a.length >= 3)) return longs.some(g => autres.some(a => pre(g, a)));
  const ini = G.map(g => g[0]); if (ini.length && autres.length) return ini.some(i => autres.some(a => a[0] === i));
  return true;
}
const memeMatricule = (rec, mat, full) => !!rec.mat && !!mat && String(rec.mat).trim() === String(mat).trim() && sim(T(rec.nom + ' ' + (rec.pre || '')).join(''), T(full).join('')) >= 0.6;
const vide = (v) => v === undefined || v === null || v === '';
export const CLASSES = (r) => (r.cl || []).join(', ');
/** A = adaptateur de l'application : ecoles(), ajouterEcole(nv, x), cleDe(ecole), ecoleId(p), plein(p), mat(p), completer(p, rec, ecole), creer(rec, ecole), deplacer(p, ecole), retirer(liste, ids)
    Règles : les écoles absentes de l'application sont créées ; un agent muté (même matricule, autre école) est déplacé vers son école de la fiche ;
    dans une école qui a remis sa fiche, l'agent qui ne figure pas sur la fiche est retiré (copie conservée dans le rapport) ; rien n'est retiré dans une école sans fiche. */
export function fusionner(liste, D, A) {
  const st = { ecolesTrouvees: 0, ecolesCreees: [], ajoutes: 0, completes: 0, sexes: 0, deplaces: [], retires: [], sansEcole: 0, ignores: 0, conflitsSexe: [], absents: [] };
  const idx = new Map(); for (const e of A.ecoles()) idx.set(A.cleDe(e), e);
  const trouver = (x) => { for (const n of [x.n].concat(x.al || [])) { const e = n && idx.get(cleEcole(n, x.o === 'M')); if (e) return e; } return null; };
  let ecs = D.ecoles.map(trouver);
  st.ecolesTrouvees = new Set(ecs.filter(Boolean).map(e => e.id)).size;
  if (st.ecolesTrouvees < 20) { st.ignore = true; return st; }
  D.ecoles.forEach((x, i) => { if (!ecs[i] && x.nv) { const e = A.ajouterEcole(x.nv, x); idx.set(A.cleDe(e), e); ecs[i] = e; st.ecolesCreees.push(e.nom); } });
  const garde = new Set(), avecFiche = new Set();
  for (const rec of D.pers) {
    const ecole = ecs[rec.e];
    if (!ecole) { if (!rec.inc) { st.sansEcole++; st.absents.push(D.ecoles[rec.e].f); } continue; }
    avecFiche.add(ecole.id);
    if (rec.ret) { st.ignores++; continue; }
    if (rec.inc) { st.ignores++; continue; }
    const ici = liste.filter(p => A.ecoleId(p) === ecole.id && !garde.has(p));
    const plein = (p) => A.plein(p);
    let p = ici.find(x => memeMatricule(rec, A.mat(x), plein(x))) || ici.find(x => memePersonne(rec, plein(x)));
    if (!p && rec.mat) { const ail = liste.find(x => !garde.has(x) && memeMatricule(rec, A.mat(x), plein(x))); if (ail) { st.deplaces.push(`${A.plein(ail).trim()} : ${ail.ecole || ''} -> ${ecole.nom}`); A.deplacer(ail, ecole); p = ail; } }
    if (p) { garde.add(p); const r = A.completer(p, rec, ecole); if (r.change) st.completes++; if (r.sexe) st.sexes++; if (r.conflit) st.conflitsSexe.push(r.conflit); }
    else { const n = A.creer(rec, ecole); liste.push(n); garde.add(n); st.ajoutes++; }
  }
  const sansLigne = new Set(); for (const id of avecFiche) { if (!D.pers.some(r => ecs[r.e] && ecs[r.e].id === id && !r.inc && !r.ret)) sansLigne.add(id); }
  const sort = liste.filter(p => avecFiche.has(A.ecoleId(p)) && !sansLigne.has(A.ecoleId(p)) && !garde.has(p));
  for (const p of sort) st.retires.push(JSON.parse(JSON.stringify(p)));
  if (sort.length) { const set = new Set(sort); for (let i = liste.length - 1; i >= 0; i--) if (set.has(liste[i])) liste.splice(i, 1); }
  /* mouvements décidés par la circonscription (décès, affectations, départs) */
  const ec1 = (n) => n && idx.get(cleEcole(n, false));
  st.mouvements = [];
  for (const m of D.mouv || []) {
    const cible = m.vers || m.ecole, ec = ec1(cible), de = m.de && ec1(m.de), rec = { nom: m.nom, pre: m.pre };
    const trouves = liste.filter(x => memePersonne(rec, A.plein(x)) && (!m.de || (de && A.ecoleId(x) === de.id)) && (m.t !== 'retirer' || !m.ecole || (ec && A.ecoleId(x) === ec.id)));
    if (m.t === 'retirer') { for (const x of trouves) { st.retires.push(JSON.parse(JSON.stringify(x))); liste.splice(liste.indexOf(x), 1); st.mouvements.push(`retiré : ${A.plein(x).trim()} (${m.motif})`); } }
    else if (m.t === 'deplacer') { const x = trouves.find(y => !ec || A.ecoleId(y) !== ec.id); if (x && ec) { A.deplacer(x, ec); if (m.fn === 'A') x.fonction = A.fonctionAdjoint(); st.mouvements.push(`déplacé : ${A.plein(x).trim()} -> ${ec.nom} (${m.motif})`); } }
    else if (m.t === 'ajouter' && ec && !liste.some(y => A.ecoleId(y) === ec.id && memePersonne(rec, A.plein(y)))) { liste.push(A.creer({ nom: m.nom, pre: m.pre, fn: m.fn || 'A', cl: m.cl || [], sx: m.sx }, ec)); st.ajoutes++; st.mouvements.push(`ajouté : ${m.nom} ${m.pre} -> ${ec.nom} (${m.motif})`); }
  }
  return st;
}
export const rempli = (o, k, v) => { if (!vide(v) && vide(o[k])) { o[k] = v; return true; } return false; };
