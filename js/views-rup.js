/* République du Bénin — MEMP — Application CP / DOSP : Espace du RUP et listes par salle (journées de réflexion).
   rup          Espace du RUP (responsable d'unité pédagogique) : membres de l'UP remplis depuis le personnel des écoles de l'UP,
                séances d'animation pédagogique, feuille d'émargement modifiable avec signature sur écran, absents avec ou sans motif,
                observations du RUP, participation de chaque enseignant, bilan.
   listessalles Listes des enseignants du public par salle (au moins 35 par salle), ordre alphabétique, toutes catégories
                confondues ; les enseignants des écoles maternelles (EM) ont leur liste à part. PDF et Excel.
   Données : magasin « dosp », genre « rupseance ».
   Conception : Maître Aimé FACHOLA — Tél. +229 01 96 51 03 33 */
import { h, uid, nowISO, toast, confirmBox, download, clean, currentSchoolYear, modal } from './util.js';
import { db } from './db.js';
import { scoped } from './data.js';
import { signaturePad, dataUrlToBytes } from './sign.js';
import { listToXlsx } from './export.js';
import { newPdf } from './pdf.js';

export async function render(id, ctx) { return ({ rup, listessalles })[id](ctx); }

const fr = (a, b) => String(a).localeCompare(String(b), 'fr', { sensitivity: 'base' });
const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);
const fpct = (v) => (v === null || v === undefined ? '—' : String(v).replace('.', ',') + ' %');
const dateFr = (d) => { try { return d ? new Date(d).toLocaleDateString('fr-FR') : ''; } catch (e) { return d || ''; } };
const STATUTS = { present: 'Présent(e)', absent_motive: 'Absent(e) avec motif', absent_sans: 'Absent(e) sans motif' };
const TYPES = ['Animation pédagogique', 'Leçon modèle', 'Atelier', 'Évaluation / épreuves', 'Autre'];
const SOUTIEN = /gardien|secr[ée]taire|comptable|chauffeur|planton|entretien|cuisini|agent de liaison|chef de division|collaborateur|conseiller|inspecteur/i;
const card = (titre, ...k) => h('div', { class: 'card' }, titre ? h('h3', {}, titre) : null, ...k);
const nomComplet = (p) => [p.nom, p.prenoms].filter(Boolean).join(' ').trim();
const base = (u) => ({ codeCs: u.codeCs || '', codeZone: u.codeZone || '', departement: u.departement || '', by: u.username, created: nowISO() });
const pdfBlob = (b) => new Blob([b], { type: 'application/pdf' });

/* ---------------------------------------------------------------- données */
async function chargerBase(u) {
  const [schools, personnel] = await Promise.all([scoped('schools', u), scoped('personnel', u)]);
  const parId = new Map(schools.map(s => [s.id, s]));
  const agents = personnel.filter(p => p.schoolId && parId.has(p.schoolId) && !SOUTIEN.test(p.fonction || ''))
    .map(p => ({ id: p.id, nom: nomComplet(p), fonction: p.fonction || 'Enseignant', statut: p.statut || '', sexe: p.sexe || '', tel: p.telephone || '', school: parId.get(p.schoolId) }));
  return { schools, agents };
}
const listeUP = (schools) => [...new Set(schools.map(s => s.up).filter(Boolean))].sort(fr);
const membresUP = (agents, up) => agents.filter(a => a.school.up === up).sort((a, b) => fr(a.school.nom, b.school.nom) || fr(a.nom, b.nom))
  .map(a => ({ id: a.id, nom: a.nom, fonction: a.fonction, ecole: a.school.nom, tel: a.tel }));
const seancesDe = async (u, up, an) => (await db.all('dosp')).filter(r => r.kind === 'rupseance' && r.up === up && r.annee === an && (u.role === 'ADMIN' || r.codeCs === u.codeCs || r.by === u.username))
  .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
const statutDe = (s, mid) => { if (s.emargement) { const r = s.emargement.find(x => x.pid === mid); return r ? r.statut : 'absent_sans'; } return (s.presents || []).includes(mid) ? 'present' : 'absent_sans'; };

function statistiques(M, S) {
  const exec = S.filter(s => s.executee), prev = S.filter(s => s.prevue);
  const parMembre = M.map(m => {
    const pr = exec.filter(s => statutDe(s, m.id) === 'present').length, am = exec.filter(s => statutDe(s, m.id) === 'absent_motive').length;
    return { ...m, presences: pr, abs_motivees: am, abs_sans: exec.length - pr - am, taux: pct(pr, exec.length) };
  });
  const parSeance = S.map(s => { const n = M.filter(m => statutDe(s, m.id) === 'present').length; return { ...s, nb: n, taux: s.executee ? pct(n, M.length) : null }; });
  const tp = parSeance.filter(s => s.executee && s.taux !== null);
  return { exec: exec.length, prev: prev.length, tauxExec: prev.length ? pct(prev.filter(s => s.executee).length, prev.length) : null,
    tauxPart: tp.length ? Math.round(10 * tp.reduce((t, s) => t + s.taux, 0) / tp.length) / 10 : null, parMembre, parSeance };
}

/* ---------------------------------------------------------------- Espace du RUP */
let ETAT = { up: '', onglet: 'membres', an: '' };

async function rup(ctx) {
  const u = ctx.user;
  ctx.title('Espace du RUP — unité pédagogique', 'Membres, animation pédagogique, émargement signé, absents, observations et participation');
  const { schools, agents } = await chargerBase(u);
  const ups = listeUP(schools);
  if (!ups.length) { ctx.el.append(card('', h('p', {}, 'Aucune unité pédagogique : renseignez l’UP dans la fiche de chaque école.'))); return; }
  if (ETAT.up !== '*' && !ups.includes(ETAT.up)) ETAT.up = ups[0];
  ETAT.an = ETAT.an || currentSchoolYear();
  const zone = h('div'), barre = h('div');
  const choix = h('select', { class: 'input', onchange: (e) => { ETAT.up = e.target.value; dessiner(); } }, [['*', 'Toutes les unités pédagogiques (vue d’ensemble)'], ...ups.map(n => [n, n])].map(([n, l]) => h('option', { value: n, selected: n === ETAT.up }, l)));
  ctx.el.append(card('', h('label', { class: 'field' }, h('span', 'Unité pédagogique'), choix), h('p', { class: 'notes' }, 'Année scolaire ' + ETAT.an)), barre, zone);

  async function dessiner() {
    if (ETAT.up === '*') { barre.replaceChildren(); zone.replaceChildren(await vueEnsemble(u, ups, agents, schools)); return; }
    const M = membresUP(agents, ETAT.up), S = await seancesDe(u, ETAT.up, ETAT.an), st = statistiques(M, S);
    barre.replaceChildren(h('div', { class: 'tabs no-print' }, [['membres', 'Membres de l’UP'], ['seances', 'Animation pédagogique'], ['participation', 'Participation'], ['syntheses', 'Synthèses des évaluations'], ['epreuves', 'Épreuves de l’UP']]
      .map(([k, l]) => h('button', { class: 'tab' + (k === ETAT.onglet ? ' on' : ''), onclick: () => { ETAT.onglet = k; dessiner(); } }, l))));
    zone.replaceChildren();
    if (ETAT.onglet === 'membres') zone.append(card('Membres de l’UP « ' + ETAT.up + ' » (' + M.length + ')',
      h('p', { class: 'notes' }, 'Liste remplie automatiquement à partir du personnel des écoles de l’UP.'),
      h('button', { class: 'btn', onclick: async () => download(await listeMembresPdf(u, ETAT.up, M), clean('Membres_UP_' + ETAT.up) + '.pdf') }, '\uE008 Liste (PDF)'),
      tableau(['N°', 'Nom et prénoms', 'Fonction', 'École de provenance', 'Téléphone'], M.map((m, i) => [i + 1, m.nom, m.fonction, m.ecole, m.tel]))));
    else if (ETAT.onglet === 'seances') zone.append(card('Séances d’animation pédagogique',
      h('button', { class: 'btn primary', onclick: () => formSeance(u, null, dessiner) }, '＋ Nouvelle séance'),
      S.length ? tableauAct(['Date', 'Thème', 'Type', 'Prévue', 'Exécutée', 'Présents', 'Participation'], st.parSeance.map(s => ({
        cells: [dateFr(s.date), s.theme || '', s.type || '', s.prevue ? 'oui' : 'non', s.executee ? 'oui' : 'non', s.nb + ' / ' + M.length, fpct(s.taux)],
        actions: [['Émarger / signer', () => emarger(u, s, M, dessiner)], ['Modifier', () => formSeance(u, s, dessiner)], ['Feuille (PDF)', async () => download(await emargementPdf(u, ETAT.up, s, lignesDe(s, M), s.obsRup, s.sigRup), clean('Emargement_' + (s.date || '')) + '.pdf')],
          ['Supprimer', async () => { if (await confirmBox('Supprimer cette séance ?', 'Supprimer', true)) { await db.del('dosp', s.id); dessiner(); } }]] }))) : h('p', {}, 'Aucune séance pour cette année.')));
    else if (ETAT.onglet === 'epreuves') await vueEpreuves(u, zone, dessiner);
    else if (ETAT.onglet === 'syntheses') await vueSyntheses(u, zone, schools, dessiner);
    else zone.append(card('Participation',
      h('p', {}, `Activités prévues : ${st.prev} — exécutées : ${st.exec} — taux d’exécution : ${fpct(st.tauxExec)} — participation moyenne : ${fpct(st.tauxPart)}`),
      h('button', { class: 'btn', onclick: async () => download(await bilanPdf(u, ETAT.up, ETAT.an, st, M.length), clean('Bilan_UP_' + ETAT.up) + '.pdf') }, '\uE008 Bilan (PDF)'),
      tableau(['N°', 'Nom et prénoms', 'École', 'Présences', 'Abs. motivées', 'Abs. sans motif', 'Participation'], st.parMembre.map((m, i) => [i + 1, m.nom, m.ecole, m.presences, m.abs_motivees, m.abs_sans, fpct(m.taux)]))));
  }
  ouvrir = () => { choix.value = ETAT.up; dessiner(); };
  await dessiner();
}

/** Vue d'ensemble de toutes les UP : écoles, membres, activités, taux d'exécution, participation, écoles ayant remis leurs chiffres. */
async function vueEnsemble(u, ups, agents, schools) {
  const tous = await db.all('dosp');
  const toutes = tous.filter(r => r.kind === 'rupseance' && r.annee === ETAT.an && (u.role === 'ADMIN' || r.codeCs === u.codeCs || r.by === u.username));
  const evals = tous.filter(r => r.kind === 'rupeval' && r.annee === ETAT.an);
  const lignes = ups.map(n => {
    const M = membresUP(agents, n), st = statistiques(M, toutes.filter(s => s.up === n)), ec = schools.filter(s => s.up === n);
    const rem = new Set(evals.filter(r => r.up === n).map(r => r.schoolId));
    return { up: n, ecoles: ec.length, membres: M.length, prev: st.prev, exec: st.exec, tauxExec: st.tauxExec, tauxPart: st.tauxPart, remis: rem.size };
  });
  const tot = lignes.reduce((t, l) => ({ ecoles: t.ecoles + l.ecoles, membres: t.membres + l.membres, prev: t.prev + l.prev, exec: t.exec + l.exec }), { ecoles: 0, membres: 0, prev: 0, exec: 0 });
  const sans = schools.filter(s => !s.up).length;
  return card('Toutes les unités pédagogiques — année ' + ETAT.an,
    h('p', {}, `${ups.length} UP — ${tot.ecoles} écoles rattachées — ${tot.membres} membres — activités prévues : ${tot.prev}, exécutées : ${tot.exec}` + (sans ? ` — ${sans} école(s) sans UP (à rattacher dans la fiche de l’école)` : '')),
    h('div', { class: 'actionbar' }, h('button', { class: 'btn', onclick: async () => download(await listToXlsx({ title: 'Unités pédagogiques ' + ETAT.an, sheet: 'UP',
      columns: [{ k: 'up', l: 'UP', w: 160 }, { k: 'ecoles', l: 'Écoles', num: true }, { k: 'membres', l: 'Membres', num: true }, { k: 'prev', l: 'Activités prévues', num: true }, { k: 'exec', l: 'Exécutées', num: true }, { k: 'tauxExec', l: 'Taux d’exécution (%)', num: true }, { k: 'tauxPart', l: 'Participation moyenne (%)', num: true }, { k: 'remis', l: 'Écoles ayant remis leurs chiffres', num: true }], rows: lignes }), clean('Unites_pedagogiques_' + ETAT.an) + '.xlsx') }, '\uE009 Excel')),
    tableauAct(['UP', 'Écoles', 'Membres', 'Prévues', 'Exécutées', 'Exécution', 'Participation', 'Chiffres remis'], lignes.map(l => ({
      cells: [l.up, l.ecoles, l.membres, l.prev, l.exec, fpct(l.tauxExec), fpct(l.tauxPart), l.remis + ' / ' + l.ecoles], actions: [['Ouvrir', () => { ETAT.up = l.up; ETAT.onglet = 'membres'; ouvrir(); }]] }))));
}
let ouvrir = () => {};

function tableau(entetes, lignes) {
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, entetes.map(t => h('th', {}, t)))),
    h('tbody', {}, lignes.map(l => h('tr', {}, l.map(c => h('td', {}, String(c ?? '')))))), ));
}
function tableauAct(entetes, lignes) {
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, [...entetes, ''].map(t => h('th', {}, t)))),
    h('tbody', {}, lignes.map(l => h('tr', {}, [...l.cells.map(c => h('td', {}, String(c ?? ''))),
      h('td', { style: { whiteSpace: 'nowrap' } }, l.actions.map(([lib, f]) => h('button', { class: 'btn', style: { margin: '2px' }, onclick: f }, lib)))])))));
}

async function formSeance(u, s, apres) {
  const v = s ? { ...s } : { date: new Date().toISOString().slice(0, 10), type: TYPES[0], prevue: true, executee: false };
  const champ = (lib, el) => h('label', { class: 'field' }, h('span', lib), el);
  const date = h('input', { class: 'input', type: 'date', value: v.date || '' }), theme = h('input', { class: 'input', value: v.theme || '' }), lieu = h('input', { class: 'input', value: v.lieu || '' });
  const type = h('select', { class: 'input' }, TYPES.map(t => h('option', { value: t, selected: t === v.type }, t)));
  const prevue = h('input', { type: 'checkbox', checked: !!v.prevue }), exec = h('input', { type: 'checkbox', checked: !!v.executee });
  modal({ title: s ? 'Modifier la séance' : 'Nouvelle séance', body: h('div', {}, champ('Date', date), champ('Thème', theme), champ('Type', type), champ('Lieu (école d’accueil)', lieu),
    h('label', {}, prevue, ' Prévue au calendrier'), h('br'), h('label', {}, exec, ' Exécutée')),
  actions: [{ label: 'Annuler' }, { label: 'Enregistrer', kind: 'primary', onClick: async () => {
    if (!date.value && !theme.value.trim()) { toast('Indiquez la date ou le thème.', 'warn'); return false; }
    await db.put('dosp', { ...(s || { id: uid(), kind: 'rupseance', up: ETAT.up, annee: ETAT.an, ...base(u) }), date: date.value, theme: theme.value.trim(), type: type.value, lieu: lieu.value.trim(), prevue: prevue.checked, executee: exec.checked, maj: nowISO() });
    apres(); } }] });
}

/* ---- feuille d'émargement : liste automatique, modifiable, signature sur écran, absents et motifs, observations du RUP ---- */
const lignesDe = (s, M) => (s.emargement ? s.emargement.map(r => ({ ...r })) : M.map(m => ({ pid: m.id, nom: m.nom, fonction: m.fonction, ecole: m.ecole, statut: (s.presents || []).includes(m.id) ? 'present' : 'absent_sans', motif: '', signature: '' })));

function emarger(u, s, M, apres) {
  const E = { rows: lignesDe(s, M), obs: s.obsRup || '', sigRup: s.sigRup || '' };
  const corps = h('div');
  const signer = (titre, actuelle, ok) => {
    const pad = signaturePad(actuelle);
    modal({ title: 'Signature — ' + titre, body: h('div', {}, h('p', { class: 'notes' }, 'Signez avec le doigt ou le stylet.'), pad.el), actions: [{ label: 'Effacer', keepOpen: true, onClick: () => pad.clear() }, { label: 'Annuler' },
      { label: 'Valider', kind: 'primary', onClick: () => { if (!pad.dirty && !actuelle) { toast('Dessinez la signature.', 'warn'); return false; } if (pad.dirty) ok(pad.toDataURL()); dessiner(); } }] });
  };
  const dessiner = () => {
    const np = E.rows.filter(x => x.statut === 'present').length;
    const xn = h('input', { class: 'input', placeholder: 'Participant à ajouter : nom et prénoms' }), xf = h('input', { class: 'input', placeholder: 'Fonction' }), xe = h('input', { class: 'input', placeholder: 'École' });
    const obs = h('textarea', { class: 'input', rows: 3, oninput: (e) => { E.obs = e.target.value; } }, E.obs);
    corps.replaceChildren(
      h('p', {}, `${s.theme || ''} — ${dateFr(s.date)} — présents : ${np} / ${E.rows.length} (${fpct(pct(np, E.rows.length))})`),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['N°', 'Nom et prénoms', 'École', 'Statut', 'Motif', 'Signature', ''].map(t => h('th', {}, t)))),
        h('tbody', {}, E.rows.map((x, i) => h('tr', {}, [
          h('td', {}, String(i + 1)), h('td', {}, x.nom, h('br'), h('small', {}, x.fonction || '')), h('td', {}, x.ecole || ''),
          h('td', {}, h('select', { class: 'input', onchange: (e) => { x.statut = e.target.value; if (x.statut !== 'present') x.signature = ''; E.obs = obs.value; dessiner(); } }, Object.entries(STATUTS).map(([k, l]) => h('option', { value: k, selected: k === x.statut }, l)))),
          h('td', {}, h('input', { class: 'input', value: x.motif || '', disabled: x.statut === 'present', oninput: (e) => { x.motif = e.target.value; } })),
          h('td', {}, x.signature ? h('img', { src: x.signature, alt: 'Signature', style: { height: '34px', maxWidth: '110px' } }) : null,
            x.statut === 'present' ? h('button', { class: 'btn', onclick: () => { E.obs = obs.value; signer(x.nom, x.signature, (d) => { x.signature = d; }); } }, x.signature ? 'Refaire' : 'Signer') : null),
          h('td', {}, h('button', { class: 'btn', title: 'Retirer de la feuille', onclick: () => { E.rows.splice(i, 1); E.obs = obs.value; dessiner(); } }, '×'))]))))),
      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '8px 0' } }, xn, xf, xe, h('button', { class: 'btn', onclick: () => {
        if (!xn.value.trim()) { toast('Indiquez le nom du participant.', 'warn'); return; } E.obs = obs.value;
        E.rows.push({ pid: 'x' + uid(), nom: xn.value.trim(), fonction: xf.value, ecole: xe.value, statut: 'present', motif: '', signature: '' }); dessiner(); } }, '＋ Ajouter')),
      h('label', { class: 'field' }, h('span', 'Observations du RUP'), obs),
      h('p', {}, 'Signature du RUP : ', E.sigRup ? h('img', { src: E.sigRup, alt: 'Signature du RUP', style: { height: '40px' } }) : h('i', 'non signée'), ' ',
        h('button', { class: 'btn', onclick: () => { E.obs = obs.value; signer('RUP — ' + ETAT.up, E.sigRup, (d) => { E.sigRup = d; }); } }, E.sigRup ? 'Refaire' : 'Signer')));
  };
  dessiner();
  modal({ title: 'Émargement — ' + ETAT.up, body: corps, wide: true, actions: [
    { label: '\uE008 Feuille (PDF)', keepOpen: true, onClick: async () => download(await emargementPdf(u, ETAT.up, s, E.rows, E.obs, E.sigRup), clean('Emargement_' + (s.date || '')) + '.pdf') },
    { label: 'Fermer' },
    { label: 'Enregistrer', kind: 'primary', onClick: async () => {
      await db.put('dosp', { ...s, emargement: E.rows, presents: E.rows.filter(x => x.statut === 'present' && !String(x.pid).startsWith('x')).map(x => x.pid), obsRup: E.obs, sigRup: E.sigRup, executee: s.executee || E.rows.some(x => x.statut === 'present'), maj: nowISO() });
      toast('Feuille d’émargement enregistrée.'); apres(); } }] });
}

/* ---------------------------------------------------------------- PDF */
async function enteteDoc(titre, sousTitre, orientation = 'portrait') {
  const pdf = await newPdf({ title: titre, footer: titre, orientation });
  pdf.text('RÉPUBLIQUE DU BÉNIN — MINISTÈRE DES ENSEIGNEMENTS MATERNEL ET PRIMAIRE', { bold: true, align: 'center', size: 9 });
  pdf.space(2); pdf.titleBox([titre, ...(sousTitre ? [sousTitre] : [])], { size: 12 }); pdf.space(4);
  return pdf;
}
/** Tableau dessiné ligne par ligne : permet d'insérer les signatures (images) dans les cases. */
async function tableSignatures(pdf, { widths, head, rows, signCol = -1, hauteur = 24, size = 8 }) {
  const tot = widths.reduce((a, b) => a + b, 0), W = widths.map(w => w / tot * pdf.cw), X = [pdf.M]; W.forEach(w => X.push(X[X.length - 1] + w));
  const ligne = async (cells, entete) => {
    const lignes = cells.map((t, i) => (i === signCol && !entete ? [] : pdf.wrap(String(t ?? ''), size, W[i] - 6, entete)));
    const rh = Math.max(entete ? 16 : hauteur, ...lignes.map(l => l.length * (size + 2) + 6));
    if (pdf.y - rh < pdf.M + 30) { pdf.addPage(); if (!entete) await ligne(head, true); }
    cells.forEach((t, i) => {
      pdf.page.drawRectangle({ x: X[i], y: pdf.y - rh, width: W[i], height: rh, borderColor: pdf.rgb([0.6, 0.65, 0.7]), borderWidth: 0.5, color: entete ? pdf.rgb([0.9, 0.95, 0.9]) : undefined });
      lignes[i].forEach((ln, k) => pdf.page.drawText(ln, { x: X[i] + 3, y: pdf.y - 4 - size - k * (size + 2), size, font: entete ? pdf.bold : pdf.font }));
    });
    const y0 = pdf.y; pdf.y -= rh;
    return { y0, rh };
  };
  await ligne(head, true);
  for (const r of rows) {
    const { y0, rh } = await ligne(r.cells, false);
    if (r.signature) {
      try { const img = await pdf.doc.embedPng(dataUrlToBytes(r.signature)); const w = Math.min(W[signCol] - 8, (rh - 6) * img.width / img.height), hh = w * img.height / img.width;
        pdf.page.drawImage(img, { x: X[signCol] + 4, y: y0 - rh + (rh - hh) / 2, width: w, height: hh }); } catch (e) { /* image illisible */ }
    }
  }
}
async function emargementPdf(u, up, s, rows, obs, sigRup) {
  const pdf = await enteteDoc('FEUILLE D’ÉMARGEMENT — UP « ' + up + ' »', `${s.theme || ''} — ${dateFr(s.date)}${s.lieu ? ' — ' + s.lieu : ''}`, 'landscape');
  const pres = rows.filter(r => r.statut === 'present'), abs = rows.filter(r => r.statut !== 'present'), nm = rows.filter(r => !String(r.pid).startsWith('x')).length;
  pdf.text(`Année scolaire ${s.annee || ''} — présents : ${pres.length} — absents : ${abs.length} — participation : ${fpct(pct(pres.filter(r => !String(r.pid).startsWith('x')).length, nm))}`, { size: 9, gap: 4 });
  pdf.heading('Présents');
  await tableSignatures(pdf, { widths: [0.5, 3, 2, 3, 2.2], head: ['N°', 'Nom et prénoms', 'Fonction', 'École de provenance', 'Signature'], signCol: 4,
    rows: pres.map((r, i) => ({ cells: [String(i + 1), r.nom, r.fonction || '', r.ecole || '', ''], signature: r.signature })) });
  if (abs.length) { pdf.space(8); pdf.heading('Absents'); await tableSignatures(pdf, { widths: [0.5, 3, 3, 1.6, 3], head: ['N°', 'Nom et prénoms', 'École', 'Absence', 'Motif'], hauteur: 16,
    rows: abs.map((r, i) => ({ cells: [String(i + 1), r.nom, r.ecole || '', r.statut === 'absent_motive' ? 'avec motif' : 'sans motif', r.statut === 'absent_motive' ? (r.motif || '') : ''] })) }); }
  pdf.space(8); pdf.heading('Observations du RUP'); pdf.text(obs || '…………………………………………………………………………………', { size: 9, gap: 4 });
  pdf.space(8); pdf.text('Le RUP', { align: 'right', size: 9, bold: true });
  if (sigRup) { pdf.ensure(50); try { const img = await pdf.doc.embedPng(dataUrlToBytes(sigRup)); const w = 90, hh = w * img.height / img.width; pdf.page.drawImage(img, { x: pdf.M + pdf.cw - w - 10, y: pdf.y - hh, width: w, height: hh }); pdf.y -= hh + 4; } catch (e) { /* image illisible */ } }
  return pdfBlob(await pdf.finish());
}
async function listeMembresPdf(u, up, M) {
  const pdf = await enteteDoc('LISTE DES MEMBRES DE L’UNITÉ PÉDAGOGIQUE « ' + up + ' »', 'Année scolaire ' + ETAT.an);
  pdf.table({ widths: [0.5, 3, 2, 3, 1.6], head: ['N°', 'Nom et prénoms', 'Fonction', 'École de provenance', 'Téléphone'].map((t, i) => ({ t, c: i, s: 1, r: 0, rs: 1 })), headRows: 1, rows: M.map((m, i) => [String(i + 1), m.nom, m.fonction, m.ecole, m.tel]), size: 8 });
  return pdfBlob(await pdf.finish());
}
async function bilanPdf(u, up, an, st, nM) {
  const pdf = await enteteDoc('BILAN DES ACTIVITÉS DE L’UP « ' + up + ' »', 'Année scolaire ' + an);
  pdf.text(`Activités prévues : ${st.prev} — exécutées : ${st.exec} — taux d’exécution : ${fpct(st.tauxExec)} — participation moyenne : ${fpct(st.tauxPart)}`, { size: 9, gap: 4 });
  pdf.table({ widths: [1.4, 4, 1.4, 1.4], head: ['Date', 'Thème', 'Présents', 'Participation'].map((t, i) => ({ t, c: i, s: 1, r: 0, rs: 1 })), headRows: 1, rows: st.parSeance.map(s => [dateFr(s.date), s.theme || '', s.nb + ' / ' + nM, fpct(s.taux)]), size: 8 });
  pdf.space(8); pdf.heading('Participation de chaque enseignant');
  pdf.table({ widths: [0.5, 3, 3, 1, 1, 1, 1.2], head: ['N°', 'Nom et prénoms', 'École', 'Prés.', 'Abs. mot.', 'Abs. s. mot.', 'Particip.'].map((t, i) => ({ t, c: i, s: 1, r: 0, rs: 1 })), headRows: 1,
    rows: st.parMembre.map((m, i) => [String(i + 1), m.nom, m.ecole, String(m.presences), String(m.abs_motivees), String(m.abs_sans), fpct(m.taux)]), size: 7.5 });
  return pdfBlob(await pdf.finish());
}

/* ---------------------------------------------------------------- épreuves de l'UP (format APC de « Pédagogie »)
   Épreuves de la banque (data/pedagogie) : mensuelles, sommatives, passage, examens blancs. L'UP retient ou écarte chaque
   épreuve, fixe la date et ajoute une remarque ; sujets et corrigés d'une période s'impriment ; une épreuve se modifie dans « Pédagogie ». */
const EP_TYPES = [['mensuelle', 'Évaluations mensuelles'], ['trimestrielle', 'Évaluations sommatives trimestrielles'], ['passage', 'Évaluation de passage'],
  ['cep_blanc', 'Examens blancs du CEP'], ['diagnostique', 'Évaluation diagnostique'], ['revision', 'Révisions générales'], ['passage_blanc', 'Examens de passage blancs']];
const EP_STATUTS = [['proposee', 'Proposée'], ['retenue', 'Retenue par l’UP'], ['ecartee', 'Écartée']];
const EP = { cache: {}, cours: 'CM2', type: 'mensuelle', per: '' };
async function chargerEp(cours) {
  if (EP.cache[cours]) return EP.cache[cours];
  try {
    const ix = await (await fetch('data/pedagogie/index.json')).json();
    const d = await (await fetch('data/pedagogie/' + cours + '.json?v=' + ix.version)).json();
    EP.cache[cours] = d.epreuves || [];
  } catch (e) { EP.cache[cours] = null; }
  return EP.cache[cours];
}
const idEp = () => 'rupep|' + ETAT.up + '|' + ETAT.an;
async function lireEp(u) { return (await db.all('dosp')).find(r => r.kind === 'rupepreuve' && r.id === idEp()) || null; }
async function vueEpreuves(u, zone, redessiner) {
  const liste = await chargerEp(EP.cours), rec = await lireEp(u), sauve = (rec && rec.choix) || {};
  const sel = (lib, opts, val, on) => h('label', { class: 'field' }, h('span', lib), h('select', { class: 'input', onchange: (e) => on(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l))));
  if (!liste) { zone.append(card('Épreuves de l’UP', h('p', {}, 'Épreuves indisponibles : ouvrez « Pédagogie » une fois en ligne pour les charger.'))); return; }
  const types = EP_TYPES.filter(t => liste.some(e => e.type === t[0]));
  if (!types.some(t => t[0] === EP.type)) EP.type = (types[0] || [''])[0];
  const pers = []; liste.filter(e => e.type === EP.type).forEach(e => { if (!pers.some(p => p[0] === e.periode)) pers.push([e.periode, e.periode_lib]); });
  if (!pers.some(p => p[0] === EP.per)) EP.per = (pers[0] || [''])[0];
  const lignes = liste.filter(e => e.periode === EP.per).sort((a, b) => (a.ordre || 0) - (b.ordre || 0));
  const champs = lignes.map(e => { const s = sauve[e.cle] || {};
    return { e, st: h('select', { class: 'input' }, EP_STATUTS.map(([v, l]) => h('option', { value: v, selected: v === (s.st || 'proposee') }, l))),
      dt: h('input', { class: 'input', type: 'date', value: s.date || '' }), rq: h('input', { class: 'input', maxlength: '300', value: s.rq || '' }) }; });
  const enregistrer = async () => {
    const c = { ...sauve };
    champs.forEach(({ e, st, dt, rq }) => { if (st.value === 'proposee' && !dt.value && !rq.value) delete c[e.cle]; else c[e.cle] = { st: st.value, date: dt.value, rq: rq.value.slice(0, 300), cours: e.cours, lib: e.periode_lib + ' — ' + e.discipline }; });
    await db.put('dosp', { ...(rec || { id: idEp(), kind: 'rupepreuve', up: ETAT.up, annee: ETAT.an, ...base(u) }), choix: c });
    toast('Choix de l’UP enregistrés.'); redessiner();
  };
  const jeu = async (corrige) => {
    await enregistrer();
    try {
      const { adaptateurPedagogie } = await import('./views-pedagogie.js');
      if (!window.Pedagogie || !(await window.Pedagogie.imprimerJeu(await adaptateurPedagogie(u), EP.cours, EP.per, corrige))) toast('Épreuves introuvables : ouvrez « Pédagogie » une fois connecté.', 'warn');
    } catch (e) { toast('Impression indisponible.', 'warn'); }
  };
  const ouvrir = async () => {
    await enregistrer();
    try {
      localStorage.setItem('ped.onglet', 'epreuves');
      let f = {}; try { f = JSON.parse(localStorage.getItem('ped.filtres') || '{}') || {}; } catch (e) { f = {}; }
      f.cours = EP.cours; f.coursManuel = 1; f.etype = EP.type; f.eper = EP.per; localStorage.setItem('ped.filtres', JSON.stringify(f));
    } catch (e) { /* stockage indisponible */ }
    location.hash = '#/pedagogie';
  };
  const recap = async () => {
    await enregistrer();
    const rec2 = await lireEp(u), c = (rec2 && rec2.choix) || {}, cles = Object.keys(c).filter(k => c[k].st === 'retenue').sort((a, b) => fr(a, b));
    const pdf = await enteteDoc('ÉPREUVES RETENUES PAR L’UP « ' + ETAT.up + ' »', 'Année scolaire ' + ETAT.an);
    pdf.table({ widths: [1, 5, 1.6, 3], head: ['Cours', 'Évaluation — épreuve', 'Date prévue', 'Remarque'].map((t, i) => ({ t, c: i, s: 1, r: 0, rs: 1 })), headRows: 1,
      rows: cles.length ? cles.map(k => [c[k].cours || k.split('-')[0], c[k].lib || k, dateFr(c[k].date), c[k].rq || '']) : [['', 'Aucune épreuve retenue.', '', '']], size: 8 });
    download(pdfBlob(await pdf.finish()), clean('Epreuves_UP_' + ETAT.up) + '.pdf');
  };
  zone.append(card('Épreuves de l’unité pédagogique',
    h('p', { class: 'notes' }, 'Épreuves au format APC (sujet, corrigé, grille), d’après la planification annuelle. L’UP retient ou écarte chaque épreuve et fixe la date ; l’épreuve se modifie dans « Pédagogie ».'),
    h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap' } },
      sel('Cours', ['CI', 'CP', 'CE1', 'CE2', 'CM1', 'CM2'].map(c => [c, c]), EP.cours, (v) => { EP.cours = v; EP.per = ''; redessiner(); }),
      sel('Type d’évaluation', types, EP.type, (v) => { EP.type = v; EP.per = ''; redessiner(); }),
      sel('Période', pers, EP.per, (v) => { EP.per = v; redessiner(); })),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Épreuve', 'Durée', 'Choix de l’UP', 'Date prévue', 'Remarque'].map(t => h('th', {}, t)))),
      h('tbody', {}, champs.map(({ e, st, dt, rq }) => h('tr', {}, [h('td', {}, e.discipline), h('td', {}, e.duree || ''), h('td', {}, st), h('td', {}, dt), h('td', {}, rq)]))))),
    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' } },
      h('button', { class: 'btn primary', onclick: enregistrer }, 'Enregistrer les choix'),
      h('button', { class: 'btn', onclick: () => jeu(false) }, 'Imprimer les sujets'),
      h('button', { class: 'btn', onclick: () => jeu(true) }, 'Imprimer les corrigés'),
      h('button', { class: 'btn', onclick: ouvrir }, 'Ouvrir / modifier dans Pédagogie'),
      h('button', { class: 'btn', onclick: recap }, '\uE008 Épreuves retenues (PDF)'))));
}


/* ---------------------------------------------------------------- synthèses des évaluations de l'UP (canevas CS / DDEMP)
   Chaque école de l'UP remet ses chiffres par cours et par épreuve ; l'UP les cumule, calcule maîtrise partielle, pourcentages,
   « à renforcer » (Maths / Français), analyse et actions envisagées (modifiables), et dresse le bilan à envoyer à la CS. */
const EPREUVES = [['comm_orale', 'Communication orale (CO)', 'francais'], ['comprehension', 'Compréhension de l’écrit (CE)', 'francais'], ['expression_ecrite', 'Expression écrite (EE)', 'francais'],
  ['dictee', 'Dictée', 'francais'], ['maths', 'Mathématiques', 'maths'], ['est', 'EST', ''], ['es', 'ES', ''], ['ea_vivant', 'EA — arts vivants', ''], ['ea_plastique', 'EA — arts plastiques', ''], ['eps', 'EPS', ''], ['anglais', 'Anglais', '']];
const PERIODES_EV = [['E1', 'Évaluation d’étape n° 1'], ['E2', 'Évaluation d’étape n° 2'], ['E3', 'Évaluation d’étape n° 3'], ['CERT', 'Évaluation certificative'], ['BLANC', 'Examen blanc du CEP']];
const COURS_EV = ['CI', 'CP', 'CE1', 'CE2', 'CM1', 'CM2'];
const nn = (v) => { const x = parseInt(v, 10); return Number.isFinite(x) && x > 0 ? x : 0; };
const z3 = () => ({ G: 0, F: 0, T: 0 });
const tx = (a, d) => (d ? Math.round(1000 * a / d) / 10 : null);
let SYN = { per: 'E1', cours: '', ecole: '' };

const recsEval = async (u, up, an, per) => (await db.all('dosp')).filter(r => r.kind === 'rupeval' && r.up === up && r.annee === an && r.per === per && (u.role === 'ADMIN' || r.codeCs === u.codeCs || r.by === u.username));

/** Cumule les relevés des écoles de l'UP pour une évaluation (et un cours, ou tous). */
export function cumuler(recs, cours) {
  const R = recs.filter(r => !cours || r.cours === cours);
  const par = EPREUVES.map(([k, lib, fam]) => {
    const ins = z3(), comp = z3(), att = z3();
    R.forEach(r => { const m = (r.mat || {})[k]; if (!m || !(nn(m.cG) + nn(m.cF))) return;
      ins.G += nn(r.ins && r.ins.G); ins.F += nn(r.ins && r.ins.F); comp.G += nn(m.cG); comp.F += nn(m.cF); att.G += nn(m.aG); att.F += nn(m.aF); });
    [ins, comp, att].forEach(o => { o.T = o.G + o.F; });
    const part = { G: comp.G - att.G, F: comp.F - att.F, T: comp.T - att.T }, taux = { G: tx(att.G, comp.G), F: tx(att.F, comp.F), T: tx(att.T, comp.T) };
    return { k, lib, fam, ins, comp, part, att, taux, renforcer: comp.T > 0 && taux.T < 50 };
  }).filter(r => r.comp.T > 0);
  const parCours = COURS_EV.map(c => {
    const ins = z3(), comp = z3(), att = z3();
    recs.filter(r => r.cours === c).forEach(r => { ins.G += nn(r.ins && r.ins.G); ins.F += nn(r.ins && r.ins.F); const g = r.glob || {}; comp.G += nn(g.cG); comp.F += nn(g.cF); att.G += nn(g.aG); att.F += nn(g.aF); });
    [ins, comp, att].forEach(o => { o.T = o.G + o.F; });
    return { cours: c, ins, comp, att, taux: { G: tx(att.G, comp.G), F: tx(att.F, comp.F), T: tx(att.T, comp.T) } };
  });
  const tot = { cours: 'TOTAL', ins: z3(), comp: z3(), att: z3() };
  parCours.forEach(r => ['G', 'F', 'T'].forEach(k => { tot.ins[k] += r.ins[k]; tot.comp[k] += r.comp[k]; tot.att[k] += r.att[k]; }));
  tot.taux = { G: tx(tot.att.G, tot.comp.G), F: tx(tot.att.F, tot.comp.F), T: tx(tot.att.T, tot.comp.T) };
  return { par, parCours, tot, nb: R.length };
}
/** Analyse et actions envisagées proposées d'après les résultats (le RUP peut les modifier). */
export function analyseAuto(sy) {
  const m = sy.par.filter(r => r.taux.T !== null);
  if (!m.length) return { analyse: 'Aucun résultat saisi pour cette évaluation.', actions: '' };
  const an = [], ac = [], tri = m.slice().sort((a, b) => a.taux.T - b.taux.T), g = sy.tot.taux;
  if (g.T !== null) an.push(`Taux global de réussite : ${fpct(g.T)} (garçons ${fpct(g.G)}, filles ${fpct(g.F)}).`);
  an.push(`Discipline la mieux réussie : ${tri[tri.length - 1].lib} (${fpct(tri[tri.length - 1].taux.T)}) ; la plus faible : ${tri[0].lib} (${fpct(tri[0].taux.T)}).`);
  m.filter(r => r.renforcer).forEach(r => ac.push(`Renforcer les capacités des apprenants en ${r.lib} (${fpct(r.taux.T)}) : remédiation, exercices d’entraînement et suivi des élèves en difficulté.`));
  const cons = m.filter(r => !r.renforcer && r.taux.T < 60); if (cons.length) ac.push('Consolider les acquis en ' + cons.map(r => `${r.lib} (${fpct(r.taux.T)})`).join(', ') + '.');
  m.filter(r => r.taux.G !== null && r.taux.F !== null && Math.abs(r.taux.G - r.taux.F) >= 10).forEach(r => {
    an.push(`Écart entre les sexes en ${r.lib} : garçons ${fpct(r.taux.G)}, filles ${fpct(r.taux.F)}.`);
    ac.push(`Réduire l’écart de réussite en ${r.lib} : encourager les ${r.taux.F < r.taux.G ? 'filles' : 'garçons'} et varier les méthodes.`);
  });
  return { analyse: an.join('\n'), actions: ac.join('\n') };
}

async function vueSyntheses(u, zone, schools, redessiner) {
  const eUP = schools.filter(s => s.up === ETAT.up).sort((a, b) => fr(a.nom, b.nom));
  if (!SYN.ecole || !eUP.some(s => s.id === SYN.ecole)) SYN.ecole = eUP[0] ? eUP[0].id : '';
  const sel = (lib, opts, val, on) => h('label', { class: 'field' }, h('span', lib), h('select', { class: 'input', onchange: (e) => on(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l))));
  const recs = await recsEval(u, ETAT.up, ETAT.an, SYN.per), cours = SYN.cours || 'CI';
  zone.append(card('', h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap' } },
    sel('Évaluation', PERIODES_EV, SYN.per, (v) => { SYN.per = v; redessiner(); }),
    sel('Cours (saisie)', COURS_EV.map(c => [c, c]), cours, (v) => { SYN.cours = v; redessiner(); }),
    sel('École (saisie)', eUP.map(s => [s.id, s.nom]), SYN.ecole, (v) => { SYN.ecole = v; redessiner(); }))));
  /* --- saisie d'une école --- */
  const ecole = eUP.find(s => s.id === SYN.ecole);
  if (ecole) {
    const ex = recs.find(r => r.schoolId === ecole.id && r.cours === cours) || {}, V = { ins: { ...(ex.ins || {}) }, glob: { ...(ex.glob || {}) }, mat: JSON.parse(JSON.stringify(ex.mat || {})) };
    const inp = (obj, k) => h('input', { class: 'input', type: 'number', min: '0', style: { width: '70px' }, value: obj[k] ?? '', oninput: (e) => { obj[k] = e.target.value; } });
    zone.append(card(`Saisie — ${ecole.nom} — ${cours}`, h('p', { class: 'notes' }, 'Chaque école remet ses chiffres par cours ; les pourcentages et les maîtrises partielles se calculent seuls.'),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Épreuve', 'Composés G', 'Composés F', 'Seuil atteint G', 'Seuil atteint F'].map(t => h('th', {}, t)))),
        h('tbody', {}, [h('tr', {}, h('td', {}, h('b', 'Inscrits')), h('td', {}, inp(V.ins, 'G')), h('td', {}, inp(V.ins, 'F')), h('td'), h('td')),
          ...EPREUVES.map(([k, lib]) => { V.mat[k] = V.mat[k] || {}; return h('tr', {}, h('td', {}, lib), ['cG', 'cF', 'aG', 'aF'].map(c => h('td', {}, inp(V.mat[k], c)))); }),
          h('tr', {}, h('td', {}, h('b', 'Résultat global (ont atteint le seuil de réussite)')), h('td', {}, inp(V.glob, 'cG')), h('td', {}, inp(V.glob, 'cF')), h('td', {}, inp(V.glob, 'aG')), h('td', {}, inp(V.glob, 'aF')))]))),
      h('div', { class: 'actionbar' }, h('button', { class: 'btn primary', onclick: async () => {
        for (const [k] of EPREUVES) { const m = V.mat[k]; if (nn(m.aG) > nn(m.cG) || nn(m.aF) > nn(m.cF)) return toast('Incohérence en « ' + EPREUVES.find(e => e[0] === k)[1] + ' » : plus de reçus que de composés.', 'warn'); if (nn(m.cG) > nn(V.ins.G) || nn(m.cF) > nn(V.ins.F)) return toast('Incohérence en « ' + EPREUVES.find(e => e[0] === k)[1] + ' » : plus de composés que d’inscrits.', 'warn'); }
        await db.put('dosp', { ...(ex.id ? ex : { id: uid(), kind: 'rupeval', up: ETAT.up, annee: ETAT.an, per: SYN.per, schoolId: ecole.id, ecole: ecole.nom, cours, ...base(u) }), ins: V.ins, glob: V.glob, mat: V.mat, maj: nowISO() });
        toast('Chiffres de l’école enregistrés.'); redessiner(); } }, 'Enregistrer'))));
  }
  /* --- synthèse de l'UP --- */
  const voir = SYN.vue || '', sy = cumuler(recs, voir), auto = analyseAuto(sy);
  const sv = (await db.all('dosp')).find(r => r.kind === 'rupsynth' && r.up === ETAT.up && r.annee === ETAT.an && r.per === SYN.per && (r.cours || '') === voir) || {};
  const an = h('textarea', { class: 'input', rows: 4 }, sv.analyse !== undefined ? sv.analyse : auto.analyse), ac = h('textarea', { class: 'input', rows: 4 }, sv.actions !== undefined ? sv.actions : auto.actions);
  const ecolesOK = new Set(recs.filter(r => !voir || r.cours === voir).map(r => r.schoolId));
  zone.append(card('Synthèse de l’UP « ' + ETAT.up + ' »',
    sel('Afficher', [['', 'Tous les cours'], ...COURS_EV.map(c => [c, c])], voir, (v) => { SYN.vue = v; redessiner(); }),
    h('p', { class: 'notes' }, `Écoles ayant remis leurs chiffres : ${ecolesOK.size} / ${eUP.length}` + (eUP.length > ecolesOK.size ? ' — manquantes : ' + eUP.filter(s => !ecolesOK.has(s.id)).map(s => s.nom).join(', ') : '')),
    sy.nb ? h('div', {}, tableauSynth(sy), h('label', { class: 'field' }, h('span', 'Analyse (modifiable)'), an), h('label', { class: 'field' }, h('span', 'Actions envisagées (modifiable)'), ac),
      h('div', { class: 'actionbar' },
        h('button', { class: 'btn primary', onclick: async () => { await db.put('dosp', { ...(sv.id ? sv : { id: uid(), kind: 'rupsynth', up: ETAT.up, annee: ETAT.an, per: SYN.per, cours: voir, ...base(u) }), analyse: an.value, actions: ac.value, maj: nowISO() }); toast('Analyse enregistrée.'); } }, 'Enregistrer l’analyse'),
        h('button', { class: 'btn', onclick: async () => { if (sv.id) await db.del('dosp', sv.id); redessiner(); } }, 'Régénérer l’analyse'),
        h('button', { class: 'btn', onclick: async () => download(await synthPdf(ETAT.up, ETAT.an, PERIODES_EV.find(p => p[0] === SYN.per)[1], voir, sy, an.value, ac.value), clean('Synthese_' + ETAT.up + '_' + SYN.per + (voir ? '_' + voir : '')) + '.pdf') }, '\uE008 PDF (canevas)'))) : h('p', {}, 'Aucun chiffre saisi pour cette évaluation.')));
}
const l3 = (o) => [o.G, o.F, o.T], q3 = (o) => [fpct(o.G), fpct(o.F), fpct(o.T)];
function tableauSynth(sy) {
  const th = (t, o = {}) => h('th', o, t);
  return h('div', {}, h('h4', 'Résultats par épreuve'), h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {},
    h('tr', {}, th('Épreuves', { rowspan: 2 }), ...['Inscrits', 'Ont composé', 'Seuil non atteint', 'Seuil atteint', '% de réussite'].map(t => th(t, { colspan: 3 })), th('À renforcer', { colspan: 2 })),
    h('tr', {}, ...Array(5).fill(['G', 'F', 'T']).flat().map(t => th(t)), th('Maths'), th('Français'))),
  h('tbody', {}, sy.par.map(r => h('tr', {}, h('td', {}, r.lib), ...[...l3(r.ins), ...l3(r.comp), ...l3(r.part), ...l3(r.att), ...q3(r.taux)].map(v => h('td', {}, String(v))), h('td', {}, r.renforcer && r.fam === 'maths' ? 'X' : ''), h('td', {}, r.renforcer && r.fam === 'francais' ? 'X' : '')))))),
  h('h4', 'Résultats globaux par cours'), h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Cours', ...['Inscrits', 'Ont composé', 'Seuil atteint', '% réussite'].flatMap(t => [t + ' G', t + ' F', t + ' T'])].map(t => th(t)))),
    h('tbody', {}, [...sy.parCours, sy.tot].map(r => h('tr', {}, h('td', {}, r.cours), ...[...l3(r.ins), ...l3(r.comp), ...l3(r.att), ...q3(r.taux)].map(v => h('td', {}, String(v)))))))));
}
async function synthPdf(up, an, lib, cours, sy, analyse, actions) {
  const pdf = await enteteDoc('SYNTHÈSE DE L’ÉVALUATION — ' + lib.toUpperCase(), `UP « ${up} » — Cours : ${cours || 'tous'} — Année scolaire ${an}`, 'landscape');
  const head = [[{ t: 'ÉPREUVES', c: 0, s: 1, r: 0, rs: 2 }, ...['INSCRITS', 'ONT COMPOSÉ', 'SEUIL NON ATTEINT', 'SEUIL ATTEINT', '% DE RÉUSSITE'].map((t, i) => ({ t, c: 1 + 3 * i, s: 3, r: 0, rs: 1 })), { t: 'À RENFORCER', c: 16, s: 2, r: 0, rs: 1 }],
    [...Array(5).fill(['G', 'F', 'T']).flat().map((t, i) => ({ t, c: 1 + i, s: 1, r: 1, rs: 1 })), { t: 'Maths', c: 16, s: 1, r: 1, rs: 1 }, { t: 'Français', c: 17, s: 1, r: 1, rs: 1 }]].flat();
  pdf.table({ widths: [3.4, ...Array(15).fill(0.75), 0.9, 1], headRows: 2, head, size: 6.5,
    rows: sy.par.map(r => [r.lib, ...l3(r.ins), ...l3(r.comp), ...l3(r.part), ...l3(r.att), ...q3(r.taux), r.renforcer && r.fam === 'maths' ? 'X' : '', r.renforcer && r.fam === 'francais' ? 'X' : ''].map(String)) });
  pdf.space(8); pdf.heading('Résultats globaux par cours');
  pdf.table({ widths: [1.2, ...Array(12).fill(0.8)], head: ['Cours', ...['Inscrits', 'Composé', 'Seuil atteint', '% réussite'].flatMap(t => [t + ' G', t + ' F', t + ' T'])].map((t, i) => ({ t, c: i, s: 1, r: 0, rs: 1 })), headRows: 1, size: 6.5,
    rows: [...sy.parCours, sy.tot].map(r => [r.cours, ...l3(r.ins), ...l3(r.comp), ...l3(r.att), ...q3(r.taux)].map(String)) });
  pdf.space(8); pdf.heading('Analyse'); pdf.text(analyse || '—', { size: 9, gap: 3 });
  pdf.space(6); pdf.heading('Actions envisagées'); pdf.text(actions || '—', { size: 9, gap: 3 });
  pdf.space(10); pdf.text('Le RUP', { align: 'right', bold: true, size: 9 });
  return pdfBlob(await pdf.finish());
}

/* ---------------------------------------------------------------- listes par salle (journées de réflexion) */
const PRIVE = /priv/i;
let SALLES = { min: 35, mat: false, an: '' };

/** Répartit une liste triée en salles de TAILLE_MIN au moins : n = ⌊N / min⌋ salles (au moins 1), tailles égales à un près. */
export function repartir(liste, min) {
  const N = liste.length; if (!N) return [];
  const n = Math.max(1, Math.floor(N / Math.max(1, min))), q = Math.floor(N / n), r = N % n, salles = []; let i = 0;
  for (let k = 0; k < n; k++) { const t = q + (k < r ? 1 : 0); salles.push(liste.slice(i, i + t)); i += t; }
  return salles;
}

async function listessalles(ctx) {
  const u = ctx.user;
  ctx.title('Listes par salle — journées de réflexion', 'Enseignants du public, ordre alphabétique, toutes catégories confondues, au moins 35 par salle ; les écoles maternelles (EM) ont leur liste à part');
  const { agents } = await chargerBase(u);
  const publics = agents.filter(a => !PRIVE.test(a.school.secteur || '') && !PRIVE.test(a.statut || ''));
  const calcul = () => {
    const sel = publics.filter(a => (a.school.cycle === 'Maternelle') === SALLES.mat).sort((a, b) => fr(a.nom, b.nom));
    return { sel, salles: repartir(sel, SALLES.min) };
  };
  const zone = h('div');
  const min = h('input', { class: 'input', type: 'number', min: '1', value: SALLES.min, style: { maxWidth: '110px' }, onchange: (e) => { SALLES.min = Math.max(1, parseInt(e.target.value, 10) || 35); dessiner(); } });
  const mat = h('select', { class: 'input', onchange: (e) => { SALLES.mat = e.target.value === 'EM'; dessiner(); } }, h('option', { value: 'EP', selected: !SALLES.mat }, 'Écoles primaires (EP)'), h('option', { value: 'EM', selected: SALLES.mat }, 'Écoles maternelles (EM) — liste à part'));
  ctx.el.append(card('', h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'end' } }, h('label', { class: 'field' }, h('span', 'Effectif minimum par salle'), min), h('label', { class: 'field' }, h('span', 'Liste'), mat)),
    h('p', { class: 'notes' }, 'Ne sont retenus que les enseignants des écoles publiques, sans les écoles privées ; les enseignants sont classés par ordre alphabétique, toutes catégories confondues (FE, ACDPE, ACDPCTD…).')), zone);
  const titre = () => 'JOURNÉES DE RÉFLEXION — LISTE PAR SALLE — ' + (SALLES.mat ? 'ÉCOLES MATERNELLES' : 'ÉCOLES PRIMAIRES');
  const dessiner = () => {
    const { sel, salles } = calcul();
    zone.replaceChildren(card('Résultat', h('p', {}, `${sel.length} enseignant(s) du public — ${salles.length} salle(s)` + (salles.length ? ` (de ${Math.min(...salles.map(s => s.length))} à ${Math.max(...salles.map(s => s.length))} par salle)` : '')),
      h('div', { class: 'actionbar' },
        h('button', { class: 'btn primary', onclick: async () => { if (!sel.length) return toast('Aucun enseignant.', 'warn'); download(await sallesPdf(titre(), salles), clean(titre()) + '.pdf'); } }, '\uE008 PDF'),
        h('button', { class: 'btn', onclick: async () => { if (!sel.length) return toast('Aucun enseignant.', 'warn');
          const rows = salles.flatMap((s, k) => s.map((a, i) => ({ salle: 'Salle ' + (k + 1), n: i + 1, nom: a.nom, fonction: a.fonction, statut: a.statut, ecole: a.school.nom, tel: a.tel })));
          download(await listToXlsx({ title: titre(), columns: [{ k: 'salle', l: 'Salle' }, { k: 'n', l: 'N°', num: true }, { k: 'nom', l: 'Nom et prénoms', w: 220 }, { k: 'fonction', l: 'Fonction', w: 130 }, { k: 'statut', l: 'Catégorie' }, { k: 'ecole', l: 'École', w: 200 }, { k: 'tel', l: 'Téléphone' }], rows, sheet: 'Salles' }), clean(titre()) + '.xlsx'); } }, '\uE009 Excel')),
      ...salles.map((s, k) => h('div', {}, h('h4', {}, `Salle ${k + 1} — ${s.length} enseignant(s)`), tableau(['N°', 'Nom et prénoms', 'Fonction', 'Catégorie', 'École'], s.map((a, i) => [i + 1, a.nom, a.fonction, a.statut, a.school.nom]))))));
  };
  dessiner();
}
async function sallesPdf(titre, salles) {
  const pdf = await newPdf({ title: titre, footer: titre, orientation: 'portrait' });
  for (let k = 0; k < salles.length; k++) {
    if (k) pdf.addPage();
    pdf.text('RÉPUBLIQUE DU BÉNIN — MINISTÈRE DES ENSEIGNEMENTS MATERNEL ET PRIMAIRE', { bold: true, align: 'center', size: 9 });
    pdf.space(2); pdf.titleBox([titre, `SALLE ${k + 1} — ${salles[k].length} enseignant(s)`], { size: 12 }); pdf.space(4);
    await tableSignatures(pdf, { widths: [0.5, 3, 1.8, 1.2, 2.6, 1.8], head: ['N°', 'Nom et prénoms', 'Fonction', 'Catégorie', 'École', 'Émargement'], signCol: 5, hauteur: 20, size: 8,
      rows: salles[k].map((a, i) => ({ cells: [String(i + 1), a.nom, a.fonction, a.statut, a.school.nom, ''] })) });
  }
  return pdfBlob(await pdf.finish());
}
