/* République du Bénin — MEMP — Personnel des rapports de rentrée 2026-2027 (CS Pobè, zones 1 et 3) : fusion dans la liste du personnel,
   une seule fois par version du fichier, sans doublon ni écrasement. Les fiches de rentrée, de recensement et de fin d'année
   (personnel, sexe, diplômes, classes tenues) se remplissent ensuite d'après cette liste. */
import { db } from './db.js';
import { uid, nowISO } from './util.js';
import { fusionner, memePersonne, cleEcole, rempli, CLASSES } from './personnel-rentree-core.js';
const VERSION = 'rentree-2026-3';
const STATUT = (s, ecole) => (ecole.s === 'Privé' ? 'Privé' : s === 'Privé' ? 'Privé' : s || '');
export async function majPersonnelRentree() {
  { const dej = await db.setting('personnel-rentree'); if (dej && dej.v === VERSION) return null; }
  const schools = await db.all('schools'); if (!schools.length) return null;
  let D; try { D = await (await fetch('data/personnel-rentree-2026.json')).json(); } catch (e) { return null; }
  const liste = await db.all('personnel'), avant = JSON.stringify(liste.map(p => p.id));
  const nouvellesEcoles = [];
  const A = {
    ecoles: () => schools,
    ajouterEcole(nv, x) {
      const n = schools.reduce((m, s) => Math.max(m, +(/^pobe-e(\d+)$/.exec(s.id) || [0, 0])[1]), 0) + 1;
      const e = { id: 'pobe-e' + String(n).padStart(3, '0'), code: '', nom: nv.nom, cycle: nv.cycle, secteur: 'Privé laïc', type: 'Classique', departement: 'PLATEAU', codeCs: 'CSPOBE', nomCs: 'POBE', numZone: nv.z, codeZone: 'CSPOBE-ZP0' + nv.z,
        commune: 'Pobè', arrondissement: nv.arr || '', localite: nv.loc || '', up: nv.up || '', directeur: nv.dir || '', contact: nv.tel || '', anneeCreation: nv.an || '', classesAutorisees: nv.cl || 6, numZoneUp: nv.z, codeZoneUp: 'CSPOBE-ZP0' + nv.z,
        rubrique: '', personnelFichier: { FE: 0, ACDPE: 0, AME: 0, Autres: 0, total: 0 }, source: 'rapport-rentree-2026', created: nowISO() };
      schools.push(e); nouvellesEcoles.push(e); return e;
    },
    fonctionAdjoint: () => 'Adjoint(e)',
    deplacer(p, e) { p.schoolId = e.id; p.ecole = e.nom; p.codeZone = e.codeZone || ''; p.numZone = e.numZone || ''; p.codeCs = e.codeCs || ''; p.arrondissement = e.arrondissement || ''; }, cleDe: (s) => cleEcole(s.nom, s.cycle === 'Maternelle'),
    ecoleId: (p) => p.schoolId, plein: (p) => `${p.nom || ''} ${p.prenoms || ''}`, mat: (p) => p.matricule,
    completer(p, r, e) {
      let ch = false, sexe = false, conflit = null;
      if (r.sx && r.fx && p.sexe !== r.sx) { p.sexe = r.sx; ch = sexe = true; } else if (r.sx) { if (!p.sexe) { p.sexe = r.sx; ch = sexe = true; } else if (p.sexe !== r.sx) conflit = `${p.nom} ${p.prenoms || ''} (${e.nom}) : ${p.sexe} (liste) / ${r.sx} (fiche de rentrée)`; }
      const m = [['matricule', r.mat], ['grade', r.gr], ['diplome_academique', r.da], ['diplome_pro', r.dp], ['indice_reel', r.ix], ['cours_tenus', CLASSES(r)], ['qualite', r.q], ['annee_naissance', r.an]];
      for (const [k, v] of m) if (rempli(p, k, v)) ch = true;
      if (!p.statut && r.st) { p.statut = STATUT(r.st, (D.ecoles[r.e] || {})); ch = true; }
      if (r.q && !p.qualite) { p.qualite = r.q; ch = true; }
      if (ch) { p.maj_rentree = VERSION; }
      return { change: ch, sexe, conflit };
    },
    creer: (r, e) => ({ id: uid(), nom: r.nom, prenoms: r.pre || '', sexe: r.sx || '', fonction: r.fn === 'D' ? 'Directeur' : 'Adjoint', statut: STATUT(r.st, (D.ecoles[r.e] || {})), grade: r.gr || '',
      matricule: r.mat || '', diplome_academique: r.da || '', diplome_pro: r.dp || '', indice_reel: r.ix || '', cours_tenus: CLASSES(r), qualite: r.q || '', annee_naissance: r.an || '',
      schoolId: e.id, ecole: e.nom, codeZone: e.codeZone || '', numZone: e.numZone || '', codeCs: e.codeCs || '', arrondissement: e.arrondissement || '', source: 'rapport-rentree-2026', maj_rentree: VERSION, created: nowISO() }),
  };
  const st = fusionner(liste, D, A);
  if (st.ignore) return st;
  if (nouvellesEcoles.length) await db.putMany('schools', nouvellesEcoles);
  await db.putMany('personnel', liste);
  if (st.retires.length) await db.delMany('personnel', st.retires.map(p => p.id));
  await db.setting('personnel-rentree', { v: VERSION, date: nowISO(), ecolesCreees: st.ecolesCreees, ajoutes: st.ajoutes, completes: st.completes, sexes: st.sexes, deplaces: st.deplaces, mouvements: st.mouvements, retires: st.retires.map(p => ({ id: p.id, nom: p.nom, prenoms: p.prenoms, ecole: p.ecole, fonction: p.fonction, matricule: p.matricule })), conflits: st.conflitsSexe, absents: [...new Set(st.absents)] });
  await db.setting('personnel-rentree-retires', st.retires);
  return st;
}
