/* République du Bénin — MEMP — Personnel des rapports de rentrée 2026-2027 (CS Pobè, zones 1 et 3) : fusion dans la liste du personnel,
   une seule fois par version du fichier, sans doublon ni écrasement. Les fiches de rentrée, de recensement et de fin d'année
   (personnel, sexe, diplômes, classes tenues) se remplissent ensuite d'après cette liste. */
import { db } from './db.js';
import { uid, nowISO } from './util.js';
import { fusionner, memePersonne, cleEcole, rempli, CLASSES } from './personnel-rentree-core.js';
const VERSION = 'rentree-2026-1';
const STATUT = (s, ecole) => (ecole.s === 'Privé' ? 'Privé' : s === 'Privé' ? 'Privé' : s || '');
export async function majPersonnelRentree() {
  if (await db.setting('personnel-rentree')) { if ((await db.setting('personnel-rentree')).v === VERSION) return null; }
  const schools = await db.all('schools'); if (!schools.length) return null;
  let D; try { D = await (await fetch('data/personnel-rentree-2026.json')).json(); } catch (e) { return null; }
  const liste = await db.all('personnel'), avant = JSON.stringify(liste.map(p => p.id));
  const A = {
    ecoles: () => schools, cleDe: (s) => cleEcole(s.nom, s.cycle === 'Maternelle'),
    ecoleId: (p) => p.schoolId, plein: (p) => `${p.nom || ''} ${p.prenoms || ''}`, mat: (p) => p.matricule,
    completer(p, r, e) {
      let ch = false, sexe = false, conflit = null;
      if (r.sx) { if (!p.sexe) { p.sexe = r.sx; ch = sexe = true; } else if (p.sexe !== r.sx) conflit = `${p.nom} ${p.prenoms || ''} (${e.nom}) : ${p.sexe} (liste) / ${r.sx} (fiche de rentrée)`; }
      const m = [['matricule', r.mat], ['grade', r.gr], ['diplome_academique', r.da], ['diplome_pro', r.dp], ['indice_reel', r.ix], ['cours_tenus', CLASSES(r)], ['qualite', r.q], ['annee_naissance', r.an]];
      for (const [k, v] of m) if (rempli(p, k, v)) ch = true;
      if (!p.statut && r.st) { p.statut = STATUT(r.st, D.ecoles[r.e]); ch = true; }
      if (ch) { p.maj_rentree = VERSION; }
      return { change: ch, sexe, conflit };
    },
    creer: (r, e) => ({ id: uid(), nom: r.nom, prenoms: r.pre || '', sexe: r.sx || '', fonction: r.fn === 'D' ? 'Directeur' : 'Adjoint', statut: STATUT(r.st, D.ecoles[r.e]), grade: r.gr || '',
      matricule: r.mat || '', diplome_academique: r.da || '', diplome_pro: r.dp || '', indice_reel: r.ix || '', cours_tenus: CLASSES(r), qualite: r.q || '', annee_naissance: r.an || '',
      schoolId: e.id, ecole: e.nom, codeZone: e.codeZone || '', numZone: e.numZone || '', codeCs: e.codeCs || '', arrondissement: e.arrondissement || '', source: 'rapport-rentree-2026', maj_rentree: VERSION, created: nowISO() }),
  };
  const st = fusionner(liste, D, A);
  if (st.ignore) return st;
  await db.putMany('personnel', liste);
  await db.setting('personnel-rentree', { v: VERSION, date: nowISO(), ajoutes: st.ajoutes, completes: st.completes, sexes: st.sexes, conflits: st.conflitsSexe, absents: [...new Set(st.absents)] });
  return st;
}
