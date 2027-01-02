/* République du Bénin — MEMP — Fiches de rentrée 2026-2027 préremplies (CS Pobè, zones 1, 2 et 3) : identification, structure pédagogique,
   effectifs, infrastructures, mobilier et manuels reportés des rapports de rentrée. Une fiche de rentrée « Brouillon » est créée pour chaque
   école qui n'en a pas ; une fiche existante n'est complétée que dans ses cases vides. Les effectifs alimentent aussi la fiche de recensement
   annuel. Les fiches de fin d'année reprennent ensuite ces renseignements. Une seule fois par version du fichier. Conception : Maître Aimé FACHOLA */
import { db } from './db.js';
import { uid, nowISO, hasNum } from './util.js';
import { cleEcole } from './personnel-rentree-core.js';
import { chargerRapports, contexteFiche, appliquer, KIND_DOC } from './rapports.js';
import { effId, newRecord, dataKey } from './effectifs-schema.js';
const VERSION = 'fiches-rentree-2026-1', CL = ['CI', 'CP', 'CE1', 'CE2', 'CM1', 'CM2'];
const rempli = (x) => x !== undefined && x !== null && String(x).trim() !== '';
export async function majFichesRentree() {
  { const dej = await db.setting('fiches-rentree'); if (dej && dej.v === VERSION) return null; }
  const schools = await db.all('schools'); if (!schools.length) return null;
  let J; try { J = await (await fetch('data/fiches-rentree-2026.json')).json(); } catch (e) { return null; }
  const idx = new Map(schools.map(s => [cleEcole(s.nom, s.cycle === 'Maternelle'), s]));
  const trouve = J.ecoles.map(x => { for (const n of [x.n].concat(x.al || [])) { const s = n && idx.get(cleEcole(n, x.o === 'M')); if (s) return s; } return null; });
  if (new Set(trouve.filter(Boolean).map(s => s.id)).size < 20) return null;   // fichier sans rapport avec les écoles de cette installation
  const D = await chargerRapports(), annee = J.annee, fiches = await db.all('fiches');
  const bilan = { v: VERSION, creees: 0, completees: 0, effectifs: 0, ecoles: 0, sansEcole: J.ecoles.filter((x, i) => !trouve[i]).map(x => x.n), date: nowISO() };
  for (let i = 0; i < J.ecoles.length; i++) {
    const x = J.ecoles[i], s = trouve[i]; if (!s) continue; bilan.ecoles++;
    const kind = x.o === 'M' ? 'EM_RENTREE' : 'EP_RENTREE', v = x.v;
    /* fiche de rentrée */
    let f = fiches.find(y => y.schoolId === s.id && y.kind === kind && y.annee === annee), neuve = false;
    if (!f) {
      f = { id: uid(), kind, annee, schoolId: s.id, schoolCode: s.code || '', schoolNom: s.nom, cycle: s.cycle, codeZone: s.codeZone || '', codeCs: s.codeCs || '', departement: s.departement || '',
        data: {}, perso: [], format: 'gescol', valeurs: {}, statut: 'Brouillon', comment: '', history: [{ date: nowISO(), action: 'Création (préremplie d\'après le rapport de rentrée)', by: 'import' }], created: nowISO(), updated: nowISO() };
      neuve = true;
    }
    if (f.format === 'gescol') {
      const over = { ...(f.valeurs || {}) }; let n = 0;
      for (const [k, val] of Object.entries(v)) if (!rempli(over[k])) { over[k] = String(val); n++; }
      if (n || neuve) {
        const ctx = await contexteFiche(D, f, s, null);
        appliquer(D, f, over, ctx.auto);
        if (!neuve) f.history = (f.history || []).concat({ date: nowISO(), action: 'Complétée d\'après le rapport de rentrée (' + n + ' case(s))', by: 'import' });
        f.updated = nowISO(); await db.put('fiches', f); neuve ? bilan.creees++ : bilan.completees++;
      }
    }
    /* fiche des effectifs (recensement annuel) */
    const pre = {};
    if (x.o === 'M') { for (const c of ['pet', 'gra']) for (const g of ['G', 'F']) if (rempli(v[`rep.debut.${c}_${g}`])) pre[dataKey('dir', c, g)] = +v[`rep.debut.${c}_${g}`]; }
    else for (const c of CL) for (const g of ['G', 'F']) {
      for (const [src, dst] of [['nb', 'dir'], ['red', 'redoub'], ['sans_acte', 'sans_acte'], ['transf', 'nouv_autre']]) { const t = v[`eff.${src}.${c}_${g}`]; if (rempli(t)) pre[dataKey(dst, c, g)] = +t; }
    }
    if (Object.keys(pre).length) {
      let r = await db.get('effectifs', effId(s.id, annee)), nv = false;
      if (!r) { r = newRecord(s, annee, null); nv = true; }
      let n = 0; for (const [k, t] of Object.entries(pre)) if (!hasNum(r.data[k])) { r.data[k] = t; n++; }
      if (n) { r.updated = nowISO(); await db.put('effectifs', r); bilan.effectifs++; }
    }
    /* identité de l'école : cases vides seulement */
    let ch = false;
    const maj = (k, val) => { if (rempli(val) && !rempli(s[k])) { s[k] = val; ch = true; } };
    maj('anneeCreation', v.annee_creation); maj('contact', v.telephone || v.contact_directeur);
    if (x.o !== 'M') maj('classesAutorisees', v.classes_autorisees);
    if (ch) await db.put('schools', s);
  }
  await db.setting('fiches-rentree', bilan);
  return bilan;
}
