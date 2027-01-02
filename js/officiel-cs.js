/* République du Bénin — MEMP — Données officielles d'une circonscription (application jumelle : CS Pobè, DOSP)
   Bloc « officiel » du jeu de départ (data/seed-*.json) : zones pédagogiques, unités pédagogiques (RUP, co-RUP, écoles),
   et pour chaque école zone, UP, année de création, classes autorisées, personnel par statut (FE, ACDPE, AME, autres)
   et effectifs par cours ou section (G, F).
   · premier lancement et installations existantes : une seule fois par version du bloc, seules les cases VIDES sont remplies
     (une saisie de l'utilisateur n'est jamais écrasée) ;
   · « \uE058 Réinitialiser » : remet les valeurs officielles (une UP, les effectifs d'une école, une zone ou tout), après confirmation.
   Les UP sont rangées comme dans le tableau synoptique du CP (réglage « synocp-up:<code de zone> ») : les deux écrans
   montrent donc les mêmes RUP et co-RUP. Conception : Maître Aimé FACHOLA */
import { db } from './db.js';
import { VARIANT } from './config.js';
import { nowISO, norm, hasNum } from './util.js';
import * as E from './effectifs-schema.js';

let CACHE = null;
/** Bloc officiel (ou null) + écoles du jeu de départ */
export async function officiel() {
  if (CACHE !== null) return CACHE || null;
  CACHE = false;
  if (VARIANT.seed) {
    try { const S = await (await fetch(VARIANT.seed)).json(); if (S.officiel) CACHE = { ...S.officiel, schools: S.schools || [], personnel: S.personnel || [] }; } catch { /* hors ligne sans cache */ }
  }
  return CACHE || null;
}

const vide = (v) => v === undefined || v === null || v === '';
const CHAMPS_ECOLE = ['anneeCreation', 'classesAutorisees', 'personnelFichier'];
export const cleUps = (codeZone) => 'synocp-up:' + codeZone;
export async function upsDeZone(codeZone) { return (await db.setting(cleUps(codeZone))) || []; }
export async function enregistrerUps(codeZone, ups) { await db.setting(cleUps(codeZone), ups); }
/** Toutes les UP enregistrées : [{…, codeZone}] */
export async function toutesUps(zones) {
  const out = [];
  for (const z of zones) for (const u of await upsDeZone(z.code)) out.push({ ...u, codeZone: z.code });
  return out;
}
const memeCycle = (a, b) => !a.cycle || !b.cycle || a.cycle === b.cycle;
/** Même UP : même identifiant, sinon même nom et même cycle (« Akouho » maternelle et « Akouho » primaire sont deux UP) */
export const memeUp = (a, b) => (a.id && b.id ? a.id === b.id : norm(a.up || '') === norm(b.up || '') && memeCycle(a, b));
/** École en activité (une école « ne fonctionnant plus » reste enregistrée mais sort des listes, fiches et totaux) */
export const estActive = (s) => s && s.rubrique !== 'ne_fonctionne_plus';
export const RUBRIQUES = { en_attente_up: "Écoles en attente d'UP", ne_fonctionne_plus: 'Écoles ne fonctionnant plus' };
/** Zone des activités pédagogiques de l'école (zone de son UP), sinon sa zone d'appartenance */
export const zoneUp = (s) => s.codeZoneUp || s.codeZone || '';

/** L'école appartient à l'UP (nom de l'UP sur la fiche de l'école et cycle de l'UP) */
export const ecoleDansUp = (s, x) => !!s.up && norm(s.up) === norm(x.up || '') && (!x.cycle || x.cycle === s.cycle);
const ficheUp = (u) => ({ id: u.id, cycle: u.cycle, numero: u.numero, up: u.up, siege: '', rup: u.rup || '', rup_tel: '', corup: u.corup || '', corup_tel: '', ecoles: u.ecoles || '', jour: '', arrondissement: u.arrondissement || '', officielle: true, ...(u.ajoutee ? { ajoutee: true } : {}) });

/** Applique les données officielles. force=false : cases vides seulement ; force=true : valeurs officielles remises.
    quoi : zones | ecoles | ups | effectifs ; filtres facultatifs schoolIds, upIds, codeZone. Renvoie le nombre de changements. */
export async function appliquer({ force = false, quoi = ['zones', 'ecoles', 'ups', 'effectifs'], schoolIds = null, upIds = null, codeZone = null, user = null } = {}) {
  const O = await officiel(); if (!O) return { n: 0, absent: true };
  const r = { zones: 0, ecoles: 0, ups: 0, effectifs: 0, nouvelles: 0, ignores: [] };
  const garde = (id) => !schoolIds || schoolIds.includes(id);
  if (quoi.includes('zones')) {
    const refs = (await db.all('ref')).filter(x => x.type === 'zone'), maj = [];
    for (const z of O.zones) {
      const x = refs.find(y => y.code === z.code);
      if (!x) { maj.push({ id: 'zone-' + z.code, type: 'zone', code: z.code, numero: z.numero, cs: z.code.split('-ZP')[0], nom: z.nom }); r.zones++; }
      else if (force ? x.nom !== z.nom : (/^Zone pédagogique \d+$/.test(x.nom || '') || vide(x.nom)) && x.nom !== z.nom) { maj.push({ ...x, nom: z.nom }); r.zones++; }
    }
    if (maj.length) await db.putMany('ref', maj);
  }
  if (quoi.includes('ecoles')) {
    const tous = new Map((await db.all('schools')).map(s => [s.id, s])), maj = [];
    for (const [id, o] of Object.entries(O.ecoles)) {
      if (!garde(id) || (codeZone && o.codeZone !== codeZone)) continue;
      let s = tous.get(id);
      if (!s) { const base = O.schools.find(x => x.id === id); if (!base) continue; s = { ...base, created: nowISO() }; maj.push(s); r.nouvelles++; continue; }
      const avant = JSON.stringify(s); s = { ...s };
      // zone d'appartenance (codeZone) ; UP et zone de l'UP (codeZoneUp : zone des activités pédagogiques, parfois une autre).
      // Réinitialisation : une école que l'utilisateur a rattachée à une UP « ajoutée » par la CS sans liste d'écoles (ex. Agbarou),
      // ou à une UP alors que le fichier de la CS ne lui en donne aucune, garde son UP.
      const zUp = s.codeZoneUp || s.codeZone;
      const garderUp = !vide(s.up) && (vide(o.up) || O.ups.some(x => x.ajoutee && x.codeZone === zUp && norm(x.up) === norm(s.up) && (!x.cycle || x.cycle === s.cycle)));
      if (force ? !vide(o.codeZone) : vide(s.codeZone) && vide(s.numZone)) { s.codeZone = o.codeZone; s.numZone = o.numZone; }
      if (force ? !garderUp : vide(s.up)) { s.up = o.up; s.codeZoneUp = o.codeZoneUp || ''; s.numZoneUp = o.numZoneUp || ''; }
      else if (!vide(s.up) && vide(s.codeZoneUp) && norm(s.up) === norm(o.up || '')) { s.codeZoneUp = o.codeZoneUp || ''; s.numZoneUp = o.numZoneUp || ''; }
      if (force ? true : vide(s.rubrique)) { const rb = o.rubrique === 'ne_fonctionne_plus' ? 'ne_fonctionne_plus' : (vide(s.up) ? o.rubrique || '' : ''); if ((s.rubrique || '') !== rb) s.rubrique = rb; }
      for (const k of CHAMPS_ECOLE) if (o[k] !== undefined && (force || vide(s[k]))) s[k] = o[k];
      if (JSON.stringify(s) !== avant) { maj.push(s); r.ecoles++; }
    }
    if (maj.length) await db.putMany('schools', maj);
  }
  if (quoi.includes('ups')) {
    for (const z of O.zones) {
      if (codeZone && z.code !== codeZone) continue;
      const officielles = O.ups.filter(u => u.codeZone === z.code && (!upIds || upIds.includes(u.id)));
      if (!officielles.length) continue;
      const liste = await upsDeZone(z.code); let n = 0;
      for (const u of officielles) {
        const i = liste.findIndex(x => memeUp(x, u));
        if (i < 0) { liste.push(ficheUp(u)); n++; continue; }
        const x = { ...liste[i] }, avant = JSON.stringify(x);
        for (const k of ['id', 'cycle', 'numero', 'up', 'rup', 'corup', 'arrondissement']) if (u[k] !== undefined && (force || vide(x[k]))) x[k] = u[k];
        if (!u.ajoutee && (force || vide(x.ecoles))) x.ecoles = u.ecoles;
        if (u.ajoutee) x.ajoutee = true;
        x.officielle = true;
        if (JSON.stringify(x) !== avant) { liste[i] = x; n++; }
      }
      // ordre du document : maternelles puis primaires, par numéro ; les UP ajoutées par l'utilisateur restent à la fin
      const rang = (x) => { const k = O.ups.findIndex(u => memeUp(x, u)); return k < 0 ? 1e6 : k; };
      liste.sort((a, b) => rang(a) - rang(b));
      if (n) { await enregistrerUps(z.code, liste); r.ups += n; }
    }
  }
  if (quoi.includes('effectifs')) {
    const schools = new Map((await db.all('schools')).map(s => [s.id, s])), annee = O.annee;
    for (const [id, o] of Object.entries(O.ecoles)) {
      if (!o.effectifs || !garde(id) || (codeZone && o.codeZone !== codeZone)) continue;
      const s = schools.get(id); if (!s) continue;
      let rec = await db.get('effectifs', E.effId(id, annee));
      if (rec && force && (rec.statut === 'Transmise' || rec.statut === 'Validée')) { r.ignores.push(`${s.nom} (fiche ${rec.statut.toLowerCase()})`); continue; }
      const neuf = !rec;
      if (neuf) rec = E.newRecord(s, annee, user || { username: 'données de la CS' });
      let n = 0;
      if (force && !neuf) { for (const k of Object.keys(rec.data)) if (k.startsWith('dir.') && !(k in o.effectifs)) { delete rec.data[k]; n++; } }
      for (const [k, v] of Object.entries(o.effectifs)) if (force || !hasNum(rec.data[k])) { if (String(rec.data[k]) !== String(v)) n++; rec.data[k] = v; }
      if (!n && !neuf) continue;
      rec.source = O.noteEffectifs; rec.prerempli = true; rec.updated = nowISO();
      (rec.history = rec.history || []).push({ date: nowISO(), action: (force ? 'Réinitialisation' : 'Préremplissage') + ' : ' + O.noteEffectifs, by: user?.username || 'données de la CS' });
      await db.put('effectifs', rec); r.effectifs++;
    }
  }
  return r;
}

/** Une fois par version du bloc officiel : cases vides seulement (installations existantes et premier lancement). */
export async function migrerOfficiel() {
  const O = await officiel(); if (!O) return null;
  const cle = 'officiel-cs-v' + (O.version || 1);
  if (await db.setting(cle)) return null;
  if (!(await db.count('schools'))) return null;   // l'installation se termine d'abord (écoles de départ)
  const r = { maj: 0, ...(await mettreAJourV1(O)), ...(await zonesCorrigees(O)), ...(await upsReorganisees(O)) };
  Object.assign(r, await appliquer({ force: false }));
  Object.assign(r, await ecolesManquantes(O), await directeursRemplaces(O), await directeursMisAJour(O), await personnelMisAJour(O), await contactsMisAJour(O), await personnelRectifie(O));
  await recalculerMembres(O);
  await db.setting(cle, { date: nowISO(), ...r });
  return r;
}

/** Installations de la version 1.13.0 (bloc officiel v1) : la zone de l'école était celle de son UP.
    - zone d'appartenance : celle du classeur, si l'école est encore dans la zone officielle de l'époque (zone de l'UP) ;
    - EPP AGBAROU sort de l'UP « Ossomou 2 » (en attente d'UP), sauf si l'utilisateur lui a donné une autre UP ;
    - zone de l'UP (codeZoneUp) renseignée. */
async function mettreAJourV1(O) {
  if (!(await db.setting('officiel-cs-v1'))) return {};
  const maj = [];
  for (const s of await db.all('schools')) {
    const o = O.ecoles[s.id]; if (!o) continue;
    const x = { ...s };
    if (o.codeZoneUp && o.codeZoneUp !== o.codeZone && s.codeZone === o.codeZoneUp && norm(s.up || '') === norm(o.up || '')) { x.codeZone = o.codeZone; x.numZone = o.numZone; x.codeZoneUp = o.codeZoneUp; x.numZoneUp = o.numZoneUp; }
    if (s.nom === 'EPP AGBAROU' && norm(s.up || '') === norm('Ossomou 2')) { x.up = ''; x.codeZoneUp = ''; x.numZoneUp = ''; x.rubrique = 'en_attente_up'; }
    if (JSON.stringify(x) !== JSON.stringify(s)) maj.push(x);
  }
  if (maj.length) await db.putMany('schools', maj);
  return { v1: maj.length, fichesZone: await zoneDesFiches(maj) };
}

/** Fiches déjà créées (effectifs, fiches de collecte, recensements, rapports) : zone de l'école mise à jour (consolidations par zone) */
async function zoneDesFiches(ecoles) {
  const zoneDe = new Map(ecoles.map(x => [x.id, x]));
  let n = 0;
  if (!zoneDe.size) return 0;
  for (const st of ['effectifs', 'fiches', 'recensements', 'classReports']) {
    const l = (await db.all(st)).filter(r => zoneDe.has(r.schoolId) && r.codeZone !== zoneDe.get(r.schoolId).codeZone)
      .map(r => ({ ...r, codeZone: zoneDe.get(r.schoolId).codeZone, ...('numZone' in r ? { numZone: zoneDe.get(r.schoolId).numZone } : {}), ...(r.ident ? { ident: { ...r.ident, numZone: zoneDe.get(r.schoolId).numZone } } : {}) }));
    if (l.length) { await db.putMany(st, l); n += l.length; }
  }
  return n;
}

/** UP réorganisées (officiel.upsAvant = { vN: { idÉcole: { up, codeZoneUp, numZoneUp } } }, officiel.upsRetirees = identifiants des
    anciennes UP officielles) : une école encore dans l'UP que la version N lui avait donnée passe dans la nouvelle UP officielle ;
    une UP choisie à la main est gardée. Les anciennes UP officielles qui ne contiennent plus aucune école sont retirées de la liste
    de la zone (les UP ajoutées par l'utilisateur ne sont jamais touchées). Ex. v4 → v5 : note de service n°560 du 1er octobre 2025. */
async function upsReorganisees(O) {
  if (!O.upsAvant || !O.upsRetirees) return {};
  const maj = [];
  for (const carte of Object.values(O.upsAvant)) {
    for (const s of await db.all('schools')) {
      const a = carte[s.id], o = O.ecoles[s.id];
      if (!a || !o || maj.some(x => x.id === s.id) || vide(s.up) || norm(s.up) !== norm(a.up || '')) continue;
      if (norm(o.up || '') === norm(s.up) && (o.codeZoneUp || '') === (s.codeZoneUp || '')) continue;
      maj.push({ ...s, up: o.up || '', codeZoneUp: o.codeZoneUp || '', numZoneUp: o.numZoneUp || '', rubrique: o.up ? '' : (o.rubrique || s.rubrique || '') });
    }
  }
  if (maj.length) await db.putMany('schools', maj);
  let retirees = 0;
  for (const z of ['CSPOBE-ZP01', 'CSPOBE-ZP02', 'CSPOBE-ZP03', ...O.zones.map(z => z.code)]) {
    const liste = await upsDeZone(z); if (!liste.length) continue;
    const gardees = [];
    for (const x of liste) {
      if (!(x.officielle && x.id && O.upsRetirees.includes(x.id))) { gardees.push(x); continue; }
      // l'UP garde son nom : les RUP / co-RUP saisis sont reportés sur la nouvelle UP officielle de même nom
      const n = O.ups.find(y => norm(y.up) === norm(x.up || '') && y.cycle === x.cycle);
      if (n) { if (x.rup) n.rup = x.rup; if (x.corup) n.corup = x.corup; }
      retirees++;
    }
    if (gardees.length !== liste.length) await enregistrerUps(z, gardees);
  }
  return { upsReorganisees: maj.length, upsRetirees: retirees };
}

/** Écoles de la liste officielle absentes de l'installation (jeu de départ plus ancien) : ajoutées avec leur zone, UP, directeur et contact.
    Une école déjà là (même identifiant, ou même nom dans le même arrondissement) n'est jamais touchée. */
async function ecolesManquantes(O) {
  const liste = O.schools || []; if (!liste.length) return {};
  const exist = await db.all('schools'), ids = new Set(exist.map(s => s.id)), cles = new Set(exist.map(s => norm(s.nom || '') + '|' + norm(s.arrondissement || '')));
  const neuves = liste.filter(s => !ids.has(s.id) && !cles.has(norm(s.nom || '') + '|' + norm(s.arrondissement || ''))).map(s => ({ ...s, created: nowISO() }));
  if (neuves.length) await db.putMany('schools', neuves);
  return neuves.length ? { ecolesAjoutees: neuves.length } : {};
}

/** Directeurs 2026-2027 (liste des directeurs de la CS) : officiel.ecoles[id].directeur ; officiel.directeursAvant[id] = directeur du jeu de départ précédent.
    Un directeur saisi à la main est gardé ; la case vide ou encore le directeur du jeu précédent est remplacée. */
async function directeursMisAJour(O) {
  const maj = [];
  for (const s of await db.all('schools')) {
    const n = (O.ecoles[s.id] || {}).directeur; if (vide(n) || s.directeur === n) continue;
    const av = (O.directeursAvant || {})[s.id];
    if (vide(s.directeur) || (!vide(av) && norm(s.directeur) === norm(av))) maj.push({ ...s, directeur: n });
  }
  if (maj.length) await db.putMany('schools', maj);
  return maj.length ? { directeurs: maj.length } : {};
}

/** Directeurs remplacés (cahier de contrôle de la DDEMP) : officiel.directeursRemplaces = { ecoles: { id: { directeur, contact } }, ids: [personnel], retire: [personnel] }.
    Contrairement aux autres blocs, cette mise à jour REMPLACE le directeur et son numéro (retraites, mutations) : l'ancien directeur est retiré du personnel,
    le nouveau est ajouté ou, s'il y figurait déjà (adjoint, autre école), mis à jour : aucun doublon. Les autres champs saisis sont gardés. */
async function directeursRemplaces(O) {
  const R = O.directeursRemplaces; if (!R) return {};
  const ms = [];
  for (const s of await db.all('schools')) {
    const n = (R.ecoles || {})[s.id]; if (!n) continue;
    if ((s.directeur || '') !== n.directeur || (s.contact || '') !== (n.contact || '')) ms.push({ ...s, directeur: n.directeur, contact: n.contact });
  }
  if (ms.length) await db.putMany('schools', ms);
  const exist = new Map((await db.all('personnel')).map(p => [p.id, p]));
  const ret = (R.retire || []).filter(id => exist.has(id));
  if (ret.length) await db.delMany('personnel', ret);
  const nouv = new Map((O.personnel || []).map(p => [p.id, p])), mp = [];
  for (const id of R.ids || []) {
    const n = nouv.get(id); if (!n) continue;
    const p = exist.get(id), plein = Object.fromEntries(Object.entries(n).filter(([, v]) => !vide(v)));
    mp.push(p ? { ...p, ...plein } : { ...n, created: nowISO() });
  }
  if (mp.length) await db.putMany('personnel', mp);
  return ms.length || ret.length || mp.length ? { directeursRemplaces: ms.length, anciensDirecteursRetires: ret.length, personnelDirecteurs: mp.length } : {};
}

/** Contacts (liste des directeurs 2026-2027 et fichier du personnel 2026) : officiel.ecoles[id].contact et officiel.personnel[].telephone.
    Seules les cases VIDES sont remplies : un numéro saisi à la main est toujours gardé. */
async function contactsMisAJour(O) {
  const ms = [], mp = [];
  for (const s of await db.all('schools')) { const c = (O.ecoles[s.id] || {}).contact; if (!vide(c) && vide(s.contact)) ms.push({ ...s, contact: c }); }
  const tel = new Map((O.personnel || []).filter(p => !vide(p.telephone)).map(p => [p.id, p.telephone]));
  for (const p of await db.all('personnel')) { const t = tel.get(p.id); if (t && vide(p.telephone)) mp.push({ ...p, telephone: t }); }
  if (ms.length) await db.putMany('schools', ms);
  if (mp.length) await db.putMany('personnel', mp);
  return ms.length || mp.length ? { contactsEcoles: ms.length, telephonesAgents: mp.length } : {};
}

/** Personnel affecté (fichier du personnel de la CS 2026) : officiel.personnel = [{ id, schoolId, … }] ; officiel.personnelAvant[id] = école du jeu précédent.
    Un agent absent est ajouté ; un agent encore dans l'école que le jeu précédent lui donnait est muté ; une affectation modifiée à la main est gardée. */
async function personnelMisAJour(O) {
  if (!Array.isArray(O.personnel) || !O.personnel.length) return {};
  const tous = await db.all('personnel'), exist = new Map(tous.map(p => [p.id, p])), maj = [];
  const parEcole = new Map(); for (const p of tous) { const k = p.schoolId || ''; (parEcole.get(k) || parEcole.set(k, []).get(k)).push(toks(p.nom, p.prenoms)); }
  const dejaLa = (n) => { const t = toks(n.nom, n.prenoms); return (parEcole.get(n.schoolId || '') || []).some(x => memePersonne(x, t)); };
  let neufs = 0, mutes = 0;
  for (const n of O.personnel) {
    const p = exist.get(n.id);
    if (!p) { if (dejaLa(n)) continue; maj.push({ ...n, created: nowISO() }); neufs++; continue; }   // v9 : jamais deux fiches pour la même personne dans une école
    if ((p.schoolId || '') !== ((O.personnelAvant || {})[n.id] || '') || (p.schoolId || '') === (n.schoolId || '')) continue;
    maj.push({ ...p, schoolId: n.schoolId, ecole: n.ecole, codeZone: n.codeZone, numZone: n.numZone, arrondissement: n.arrondissement, fonction: n.fonction, statut: n.statut, grade: n.grade, corps: n.corps }); mutes++;
  }
  // v2026 : cases VIDES des agents déjà présents complétées depuis le fichier (matricule, grade, dates, lieu de naissance…) ; rien n'est écrasé
  const nouv = new Map(O.personnel.map(p => [p.id, p])), dejaMaj = new Set(maj.map(m => m.id)), CH = ['sexe', 'corps', 'statut', 'grade', 'matricule', 'telephone', 'date_naissance', 'lieu_naissance', 'date_prise_service', 'date_service_ecole', 'date_service_dep', 'indice_reel', 'diplome_recrutement'];
  let completes = 0;
  for (const p of tous) {
    if (dejaMaj.has(p.id)) continue; const n = nouv.get(p.id); if (!n) continue;
    const q = { ...p }; let ch = false; for (const k of CH) if (vide(q[k]) && !vide(n[k])) { q[k] = n[k]; ch = true; }
    if (ch) { maj.push(q); completes++; }
  }
  if (maj.length) await db.putMany('personnel', maj);
  return neufs || mutes || completes ? { agentsAjoutes: neufs, agentsMutes: mutes, agentsCompletes: completes } : {};
}

/** Noms comparés par mots (ordre et accents ignorés, « EPSE » ignoré) : même personne si au moins 2 mots communs et 80 % du plus court. */
const toks = (nom, pre) => new Set(String((nom || '') + ' ' + (pre || '')).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  .replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(x => x && x !== 'EPSE' && x !== 'EPOUSE'));
const memePersonne = (a, b) => { const i = [...a].filter(x => b.has(x)).length; return i >= 2 && i >= 0.8 * Math.min(a.size, b.size); };

/** Rectification du personnel (v9) — cahier de contrôle de la DDEMP : une personne = une seule fiche, à son poste actuel.
    - le directeur du cahier garde la fiche de SON école ; ses fiches ailleurs (ancien poste, doublon) sont fusionnées puis supprimées ;
    - dans une école du cahier, tout autre « Directeur / directrice » (retraite, mutation) est retiré du personnel ;
    - deux fiches de la même personne dans une même école sont fusionnées (la plus complète est gardée, les cases vides sont remplies).
    Les autres champs saisis (matricule, dates, notes…) sont gardés. */
async function personnelRectifie(O) {
  const R = O.directeursRemplaces; if (!R || !R.ecoles) return {};
  const tous = await db.all('personnel'); if (!tous.length) return {};
  const supp = new Set(), maj = new Map();
  const nouv = new Map((O.personnel || []).map(p => [p.id, p]));
  const fusion = (garde, autre) => { const g = { ...(maj.get(garde.id) || garde) }; for (const [k, v] of Object.entries(autre)) if (vide(g[k]) && !vide(v) && k !== 'id') g[k] = v; maj.set(garde.id, g); supp.add(autre.id); };
  const score = (p) => (nouv.has(p.id) ? 1000 : 0) + Object.values(p).filter(v => !vide(v)).length;
  // 1) directeurs du cahier : une seule fiche, dans leur école
  for (const [sid, n] of Object.entries(R.ecoles)) {
    if (vide(n.directeur)) continue;
    const t = toks(n.directeur, ''), mm = tous.filter(p => !supp.has(p.id) && memePersonne(t, toks(p.nom, p.prenoms)));
    if (mm.length < 2) continue;
    const ici = mm.filter(p => p.schoolId === sid).sort((a, b) => score(b) - score(a));
    const garde = ici[0] || mm.sort((a, b) => score(b) - score(a))[0];
    for (const p of mm) if (p !== garde) fusion(garde, p);
  }
  // 2) anciens directeurs : dans une école du cahier, seul le directeur du cahier reste « Directeur »
  for (const p of tous) {
    if (supp.has(p.id) || !/^direct/i.test(p.fonction || '')) continue;
    const n = R.ecoles[p.schoolId]; if (!n) continue;
    if (vide(n.directeur)) { if (n.vider) supp.add(p.id); continue; }   // école sans directeur dans la liste : l'ancien directeur est retiré
    if (!memePersonne(toks(n.directeur, ''), toks(p.nom, p.prenoms))) supp.add(p.id);
  }
  // 3) doublons dans une même école
  const vus = new Map();
  for (const p of tous.filter(x => !supp.has(x.id)).sort((a, b) => score(b) - score(a))) {
    const k = p.schoolId || '', t = toks(p.nom, p.prenoms), liste = vus.get(k) || vus.set(k, []).get(k);
    const d = liste.find(x => memePersonne(x.t, t));
    if (d) fusion(d.p, p); else liste.push({ p, t });
  }
  const aMaj = [...maj.entries()].filter(([id]) => !supp.has(id)).map(([, v]) => v);
  if (aMaj.length) await db.putMany('personnel', aMaj);
  if (supp.size) await db.delMany('personnel', [...supp]);
  return supp.size || aMaj.length ? { personnelDoublonsSupprimes: supp.size, personnelFusionnes: aMaj.length } : {};
}

/** Zones corrigées d'une version du bloc officiel à l'autre (officiel.zonesAvant = { vN: { id: { codeZone, numZone } } }) :
    une école encore dans la zone que la version N lui avait donnée passe dans la nouvelle zone officielle ; une zone choisie
    à la main est gardée. Ex. v2 → v3 : écoles maternelles (tableaux EM des feuilles 2 et 3 du classeur inversés). */
async function zonesCorrigees(O) {
  const maj = [];
  for (const [ver, carte] of Object.entries(O.zonesAvant || {})) {
    if (!(await db.setting('officiel-cs-' + ver))) continue;
    for (const s of await db.all('schools')) {
      const a = carte[s.id], o = O.ecoles[s.id];
      if (a && o && s.codeZone === a.codeZone && s.codeZone !== o.codeZone && !maj.some(x => x.id === s.id)) maj.push({ ...s, codeZone: o.codeZone, numZone: o.numZone });
    }
  }
  if (maj.length) await db.putMany('schools', maj);
  return maj.length ? { zonesCorrigees: maj.length, fichesZoneCorrigees: await zoneDesFiches(maj) } : {};
}

/** « Écoles membres » de chaque UP recalculées d'après le rattachement des écoles (UP + zone de l'UP), écoles en activité seulement */
export async function recalculerMembres(O) {
  const schools = (await db.all('schools')).filter(estActive);
  for (const z of O.zones) {
    const liste = await upsDeZone(z.code); if (!liste.length) continue;
    let n = 0;
    for (const x of liste) { const e = schools.filter(s => (s.codeZoneUp || s.codeZone) === z.code && ecoleDansUp(s, x)).map(s => s.nom).join(', '); if (e !== x.ecoles) { x.ecoles = e; n++; } }
    if (n) await enregistrerUps(z.code, liste);
  }
}

/** Valeurs officielles d'une école et d'une UP (pour l'affichage « écart avec le fichier de la CS ») */
export async function officielEcole(id) { const O = await officiel(); return O ? O.ecoles[id] || null : null; }
export async function officielUp(u) { const O = await officiel(); return O ? O.ups.find(x => memeUp(u, x)) || null : null; }
