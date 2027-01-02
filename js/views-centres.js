/* République du Bénin — MEMP — Application CP / DOSP : Centres de composition du CEP.
   Chaîne : école de provenance → centre de composition → circonscription scolaire.
   • Écoles ayant le CM2 : dégagées des effectifs de l'année (CM2 modifiable avec motif) ;
   • chaque centre reçoit ses écoles de provenance (elles changent chaque saison) ;
   • CENTRE : 3 tableaux — (1) écoles de provenance et inscrits (officiels, libres, dont handicapés, par sexe),
     (2) ont composé et admis par école, (3) synthèse du centre avec les taux ;
   • CIRCONSCRIPTION : 2 tableaux — (1) récapitulatif des centres (inscrits seuls, aucun nom d'école),
     (2) synthèse totale avec taux (inscrits, ont composé, admis, par sexe, dont handicapés par sexe) ;
   • exports PDF, Word et Excel.
   Ont composé / admis : calculés d'après les résultats des écoles (fiche de fin d'année), modifiables.
   Données : magasin « dosp », genres « cepcentre » (centres de l'année) et « cepprov » (école de provenance : centre, CM2, saisies).
   Conception : Maître Aimé FACHOLA — Tél. +229 01 96 51 03 33 */
import { h, uid, nowISO, toast, confirmBox, currentSchoolYear } from './util.js';
import { db } from './db.js';
import { scoped } from './data.js';
import { cepEcole } from './views-cep.js';
import * as E from './effectifs-schema.js';
import { htmlVersXlsx } from './xlsx.js';

/* 3120 : liste officielle des centres du CEP 2027 de la CS de Pobè (8 centres, 106 écoles, responsables de centre). */
const OFFICIEL = {"annee":"2026-2027","centres":[{"c":"POBE-NORD","nom":"AIFI Elie","tel":"0141131891"},{"c":"POBE/C","nom":"ONIOSSOU A. Philippe","tel":"0197769565"},{"c":"OKE-OLA","nom":"HINDENOU S. Firmin","tel":"0197144059"},{"c":"ONIGBOLO","nom":"ODIN Elisabeth","tel":"0160091288"},{"c":"TOWE","nom":"AHLONSOU Barthélémy","tel":"0195525947"},{"c":"ZONE RESIDENTIELLE","nom":"LAWANI Béatrice","tel":"0196263602"},{"c":"POBE-CENTRE","nom":"AHOLOUKPE Pierre","tel":"0196150656"},{"c":"OKE-ATA","nom":"ODJO Hilaire","tel":"0140314144"}],"ecoles":[["OKE-ATA","EPP OKE ATA/A","EPP OKE-ATA/A"],["OKE-ATA","EPP OKE ATA/B","EPP OKE-ATA/B"],["OKE-ATA","EPP OKE ATA/C","EPP OKE-ATA/C"],["OKE-ATA","EPP LE PLATEAU/A","EPP LE PLATEAU/A"],["OKE-ATA","LE COEUR DU ROI","EPP COEUR DU ROI"],["OKE-ATA","SAINTE TRINITE","EPV LA SAINTE TRINITÉ"],["OKE-ATA","FOURSQUARE","EPP FOURSQUARE"],["OKE-ATA","CATHOLIQUE SAINTE CLAIRE DE POBE","EPP CATHOLIQUE Ste CLAIRE"],["OKE-ATA","GRAIN DE SOLEIL","EPP GRAIN DE SOLEIL"],["OKE-ATA","DAMACY/A","EPP DAMACY/A"],["OKE-ATA","DAMACY/B","EPP DAMACY/B"],["OKE-OLA","EPP IGBO-ITCHE-OGOUBA","EPP IGBO ITCHE OGOUBA"],["OKE-OLA","EPP ITA-ATINGA","EPP ITA-ATINGA"],["OKE-OLA","EPP OKE-OLA/A","EPP OKE-OLA/A"],["OKE-OLA","EPP OKE-OLA/B","EPP OKE-OLA/B"],["OKE-OLA","EPP OKE-OLA/C","EPP OKE-OLA/C"],["OKE-OLA","EPP OKE-OLA/D","EPP OKE-OLA/D"],["OKE-OLA","EPP OSSOMOU II","EPP OSSOMOU II"],["OKE-OLA","AL AMIR","EPP MAKAZ AL AMIR"],["OKE-OLA","APOSTOLIQUE","EPP APOSTOLIQUE"],["OKE-OLA","DIVINS TRESORS","EPV DIVINS TRESORS"],["OKE-OLA","IMMACULEE CONCEPTION","EPP IMMACULEE CONCEPTION"],["OKE-OLA","LA CONFIANCE TALALA DE POBE","EPP LA CONFIANCE"],["OKE-OLA","LA LICORNE","EPV LA LICORNE"],["OKE-OLA","LA LUMIERE DU PLATEAU","EPP LA LUMIERE DU PLATEAU"],["OKE-OLA","LA RELANCE ADJEGOUNLE","EPP LA RELANCE"],["OKE-OLA","LA RELANCE AYERE","EPP LA RELANCE (Annexe Ayere)"],["OKE-OLA","LES TRESORS","EPP LES TRÉSORS"],["OKE-OLA","NONVIDE BOUSSARI/A","EPP NONVIDE BOUSSARI/A"],["OKE-OLA","LES VAINQUEURS","EPV Les Vainqueurs"],["ONIGBOLO","EPP ABIGNANKPAN","EPP ABIGNANKPAN"],["ONIGBOLO","EPP IGBO-EWE","EPP IGBO EWE"],["ONIGBOLO","EPP IGBO-OLOCHOUMARE","EPP IGBO-OLOCHOU MARE"],["ONIGBOLO","EPP IGBO-OSSOU","EPP IGBO-OSSOU"],["ONIGBOLO","EPP ILLOULOFFIN","EPP ILLOULOFIN"],["ONIGBOLO","EPP ITCHOHOU-KETTY","EPP ITCHOHOU-KETTY"],["ONIGBOLO","EPP ISSABA","EPP ISSABA"],["ONIGBOLO","EPP ILLEKPA","EPP ILLEKPA"],["ONIGBOLO","EPP GBANAGO","EPP GBANAGO"],["ONIGBOLO","EPP KADJOLA","EPP KADJOLA"],["ONIGBOLO","EPP ONIGBOLO USINE/A","EPP ONIGBOLO-USINE/A"],["ONIGBOLO","EPP ONIGBOLO USINE/B","EPP ONIGBOLO-USINE/B"],["ONIGBOLO","EPP ONIGBOLO USINE/C","EPP ONIGBOLO-USINE/C"],["ONIGBOLO","EPP ONIGBOLO VILLAGE","EPP ONIGBOLO VILLAGE"],["ONIGBOLO","EPP GBAGUI","EPP GBAGUI"],["ONIGBOLO","EPP ARAROMI","EPP ARAROMI"],["ONIGBOLO","EPP OUIGNAN ILE","EPP OUIGNAN ILE"],["ONIGBOLO","EPP IDJAKOU","EPP IDJAKOU"],["ONIGBOLO","LA SAGESSE D’ONIGBOLO","EPP LA SAGESSE-ONIGBOLO"],["ONIGBOLO","OLAC","EPP OLAC"],["POBE/C","EPP ISSALE AFFIN DOUANE Ex POBE/C","EPP ISSALE AFFIN DOUANE(Ex POBE/C)"],["POBE/C","EPP LA RIVIERE DE POBE","EPP LA RIVIERE DE POBE"],["POBE/C","EPP IGANA/A","EPP IGANA/A"],["POBE/C","EPP IGANA/B","EPP IGANA/B"],["POBE/C","EPP ITCHOUGBO-IGBO-DEFE","EPP ITCHOUGBO IGBO-DEFE"],["POBE/C","LA GLOIRE MARIALE","EPP LA GLOIRE MARIALE"],["POBE/C","TERRE PROMISE","EPP TERRE PROMISE"],["POBE/C","IMAM BAKINDAYA","EPP IMAM BAKINDAYA"],["POBE-CENTRE","EPP IBERE-OKEITA/A","EPP IBERE-OKEITA/A"],["POBE-CENTRE","EPP IBERE-OKEITA/B","EPP IBERE-OKEITA/B"],["POBE-CENTRE","EPP ITA DELEYE OBELE","EPP ITA-ADELEYE-OBELE"],["POBE-CENTRE","EPP ILLEMON","EPP ILLEMON"],["POBE-CENTRE","EPP POBE/A","EPP POBE/A"],["POBE-CENTRE","EPP POBE/B","EPP POBE/B"],["POBE-CENTRE","EPP AHOYEYE","EPP AHOYEYE"],["POBE-CENTRE","LES LYS NDA","EPV LES LYS NDA"],["POBE-CENTRE","LA GLOIRE DIVINE D'IGANA","EPV LA GLOIRE DIVINE"],["POBE-NORD","EPP POBE NORD/A","EPP POBE NORD/A"],["POBE-NORD","EPP POBE NORD/B","EPP POBE NORD/B"],["POBE-NORD","EPP POBE ADJEGOUNLE/A","EPP POBE-ADJEGOUNLE/A"],["POBE-NORD","EPP POBE ADJEGOUNLE/B","EPP POBE-ADJEGOUNLE/B"],["POBE-NORD","EPP POBE ADJEGOUNLE/C","EPP POBE-ADJEGOUNLE/C"],["POBE-NORD","EPP IGBO-OKO","EPP IGBO-OKO"],["POBE-NORD","EPP AKPANMAN","EPP AKPANMAN"],["POBE-NORD","EPP EGUELOU","EPP EGUELOU"],["POBE-NORD","AL-AMAL/A","EPV AL-AMAL/A"],["POBE-NORD","AL-AMAL/B","EPV AL-AMAL/B"],["TOWE","EPP AKPATE","EPP AKPATE"],["TOWE","EPP AKPATE AYEKOU","EPP AKPATE-AYEKOU"],["TOWE","EPP IGBO OTCHO","EPP IGBO-OTCHO"],["TOWE","EPP IGA","EPP IGA"],["TOWE","EPP IGBO-EDE","EPP IGBO-EDE"],["TOWE","EPP IGBO-EDE-ORILE","EPP IGBO-EDE ORILE"],["TOWE","EPP IGBO-EDE-TCHAFFOU","EPP IGBO-EDE-CHAFFOU"],["TOWE","EPP IBATE","EPP IBATE"],["TOWE","EPP KAHE","EPP KAHE"],["TOWE","EPP OTETAN/A","EPP OTETAN (EX OTETAN/A)"],["TOWE","EPP OTETAN/B","EPP OTETAN (EX OTETAN/B)"],["TOWE","EPP MOSSAFEDJO","EPP MOSSAFEDJO"],["TOWE","EPP TOWE/A","EPP TOWE/A"],["TOWE","EPP TOWE/B","EPP TOWE/B"],["TOWE","LA LUMIERE D’OTETAN","EPP LA LUMIERE DU SAVOIR"],["TOWE","EPP ISSOKOU-ONIWERE","EPP ISSOKOU-ONIWERE"],["ZONE RESIDENTIELLE","EPP AKOUHO/A","EPP AKOUHO/A"],["ZONE RESIDENTIELLE","EPP AKOUHO/B","EPP AKOUHO/B"],["ZONE RESIDENTIELLE","EPP AGBAROU","EPP AGBAROU"],["ZONE RESIDENTIELLE","EPP IGBODOGUI","EPP IGBODOGUI"],["ZONE RESIDENTIELLE","EPP OSSOMOU",""],["ZONE RESIDENTIELLE","EPP ZONE RESIDENTIELLE/A","EPP ZONE RESIDENTIELLE/A"],["ZONE RESIDENTIELLE","EPP ZONE RESIDENTIELLE/B","EPP ZONE RESIDENTIELLE/B"],["ZONE RESIDENTIELLE","NONVIDE BOUSSARI/B","EPP NONVIDE BOUSSARI/B"],["ZONE RESIDENTIELLE","CELESTE LA PROVIDENCIA","EPV Céleste La Providencia"],["ZONE RESIDENTIELLE","LA VOIE DU SUCCES","EPV LA VOIE DU SUCCES"],["ZONE RESIDENTIELLE","LE REVEIL DU PLATEAU","EPP LE RÉVEIL DU PLATEAU"],["ZONE RESIDENTIELLE","LA BONNE SEMENCE","EPV LA BONNE SEMENCE"],["ZONE RESIDENTIELLE","ESPOIR DE POBE","EPV ESPOIR"]]};
const ALIAS = { MAKAZALAMIR: 'ELAMIR', ALAMIR: 'ELAMIR' };
const cleE = (s) => { const k = String(s || '').replace(/[œŒ]/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/^(EPP|EPV|EPU)\s+/, '').replace(/[^A-Z0-9]/g, ''); return ALIAS[k] || k; };
export async function render(id, ctx) { return centres(ctx); }

const POBE = ['POBE-CENTRE', 'POBE-NORD', 'OKE-OLA', 'OKE-ATA', 'ONIGBOLO', 'TOWE', 'POBE/C', 'ZONE RESIDENTIELLE'];
const fr = (a, b) => String(a).localeCompare(String(b), 'fr', { sensitivity: 'base' });
const n0 = (x) => { const n = parseInt(x, 10); return Number.isFinite(n) && n > 0 ? n : 0; };
const pc = (a, b) => (b ? (Math.round(1000 * a / b) / 10).toString().replace('.', ',') + ' %' : '—');
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const base = (u, cs) => ({ codeCs: cs || u.codeCs || '', codeZone: '', departement: u.departement || '', by: u.username, created: nowISO() });
const ST = { onglet: 'cs', cm2seul: true, annee: '', cs: '' };

/* ------------------------------------------------------------------ tableaux (même spécification pour écran, PDF, Word, Excel) */
const GFT = ['G', 'F', 'T'];
const CLES = ['off_g', 'off_f', 'off_hg', 'off_hf', 'va_g', 'va_f', 'lib_g', 'lib_f', 'lib_hg', 'lib_hf', 'ins_g', 'ins_f', 'ins_hg', 'ins_hf',
  'comp_g', 'comp_f', 'comp_hg', 'comp_hf', 'adm_g', 'adm_f', 'adm_hg', 'adm_hf'];
const somme = (ls) => { const t = {}; CLES.forEach(k => { t[k] = ls.reduce((s, l) => s + (l[k] || 0), 0); }); t.n = ls.length; return t; };
const trio = (t, k) => [t[k + '_g'], t[k + '_f'], t[k + '_g'] + t[k + '_f']];
const hand = (t, k) => [t[k + '_hg'], t[k + '_hf'], t[k + '_hg'] + t[k + '_hf']];
function specInscrits(titre, libCol, lignes) {
  const row = (nom, t) => [nom].concat(trio(t, 'off'), trio(t, 'va'), trio(t, 'lib'), trio(t, 'ins'), hand(t, 'ins'));
  return { titre, head: [[[libCol, 1, 2], ['Candidats de l’école (CEP + 6e et vie active)', 3, 1], ['Dont vie active', 3, 1], ['Candidats libres (registre DDEMP)', 3, 1], ['Total inscrits', 3, 1], ['Dont handicapés', 3, 1]], GFT.concat(GFT, GFT, GFT, GFT).map(x => [x, 1, 1])],
    rows: lignes.map(l => row(l.nom, l)), total: row('TOTAL', somme(lignes)) };
}
function specResultats(titre, lignes) {
  const row = (nom, t) => { const c = trio(t, 'comp'), a = trio(t, 'adm'); return [nom].concat(c, hand(t, 'comp'), a, hand(t, 'adm'), [pc(a[0], c[0]), pc(a[1], c[1]), pc(a[2], c[2])]); };
  return { titre, head: [[['École de provenance', 1, 2], ['Ont composé', 3, 1], ['Dont handicapés', 3, 1], ['Admis', 3, 1], ['Dont handicapés', 3, 1], ['Taux de réussite (admis / ont composé)', 3, 1]], GFT.concat(GFT, GFT, GFT, GFT).map(x => [x, 1, 1])],
    rows: lignes.map(l => row(l.nom, l)), total: row('TOTAL', somme(lignes)) };
}
function specSynthese(titre, t) {
  const I = trio(t, 'ins'), C = trio(t, 'comp'), Ad = trio(t, 'adm'), IH = hand(t, 'ins'), CH = hand(t, 'comp'), AH = hand(t, 'adm');
  const taux = (a, b) => a.map((x, i) => pc(x, b[i]));
  return { titre, head: [[['Indicateur', 1, 2], ['Ensemble des candidats', 3, 1], ['Dont handicapés', 3, 1]], ['Garçons', 'Filles', 'Total', 'Garçons', 'Filles', 'Total'].map(x => [x, 1, 1])],
    rows: [['Candidats inscrits'].concat(I, IH), ['Candidats ayant composé'].concat(C, CH), ['Candidats admis'].concat(Ad, AH),
      ['Taux de présence (ont composé / inscrits)'].concat(taux(C, I), taux(CH, IH)),
      ['Taux de réussite (admis / ont composé)'].concat(taux(Ad, C), taux(AH, CH)),
      ['Taux d’admission (admis / inscrits)'].concat(taux(Ad, I), taux(AH, IH))], total: null };
}
const TD = 'border:1px solid #444;padding:3px 6px;text-align:center;font-size:11px';
function htmlSpec(s) {
  let t = '<h4 style="margin:14px 0 4px;color:#006633">' + esc(s.titre) + '</h4><div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%"><thead>';
  s.head.forEach(r => { t += '<tr>' + r.map(c => '<th style="' + TD + ';background:#006633;color:#fff"' + (c[1] > 1 ? ' colspan="' + c[1] + '"' : '') + (c[2] > 1 ? ' rowspan="' + c[2] + '"' : '') + '>' + esc(c[0]) + '</th>').join('') + '</tr>'; });
  t += '</thead><tbody>';
  const lg = (r, tot) => '<tr>' + r.map((c, i) => '<td style="' + TD + (i === 0 ? ';text-align:left' : '') + (tot ? ';background:#d9eadf;font-weight:bold' : '') + '">' + esc(c) + '</td>').join('') + '</tr>';
  s.rows.forEach(r => { t += lg(r, false); });
  if (s.total) t += lg(s.total, true);
  return t + '</tbody></table></div>';
}

/* ------------------------------------------------------------------ données */
async function centres(ctx) {
  const u = ctx.user;
  ctx.title('Centres de composition du CEP', 'Écoles de provenance, 3 tableaux par centre, synthèse de la circonscription (PDF, Word, Excel)');
  const holder = h('div'); ctx.el.append(holder);
  let M = null;   // données chargées

  async function charger() {
    const [schools, effs, fiches, reports, dosp] = await Promise.all([scoped('schools', u), scoped('effectifs', u), scoped('fiches', u), scoped('classReports', u), db.all('dosp')]);
    const ep = schools.filter(s => s.cycle === 'Primaire').sort((a, b) => fr(a.nom || '', b.nom || ''));
    const csList = new Map();
    ep.forEach(s => { const c = s.codeCs || ''; if (!csList.has(c)) csList.set(c, s.nomCs ? 'CS ' + s.nomCs : (c || 'Circonscription')); });
    const annees = [...new Set([...effs.map(f => f.annee), ...fiches.map(f => f.annee), currentSchoolYear()].filter(Boolean))].sort().reverse();
    if (!ST.annee || !annees.includes(ST.annee)) ST.annee = annees[0];
    if (!ST.cs || !csList.has(ST.cs)) ST.cs = csList.has(u.codeCs || '') ? (u.codeCs || '') : [...csList.keys()][0] || '';
    M = { ep: ep.filter(s => (s.codeCs || '') === ST.cs), csList, annees, effs, fiches, reports, dosp };
    const nomCs0 = (M.ep[0] && M.ep[0].nomCs) || '';
    if (ST.annee === OFFICIEL.annee && (!nomCs0 || /pob/i.test(nomCs0)) && !dosp.some(r => r.kind === 'cepofficiel' && r.annee === ST.annee && (r.codeCs || '') === ST.cs)) {
      // une seule fois : les 8 centres officiels avec leur responsable, puis chaque école à son centre (une affectation déjà faite n'est jamais écrasée)
      const ajoute = async (r) => { await db.put('dosp', r); dosp.push(r); return r; };
      for (let i = 0; i < OFFICIEL.centres.length; i++) {
        const c = OFFICIEL.centres[i];
        let x = dosp.find(r => r.kind === 'cepcentre' && r.annee === ST.annee && (r.codeCs || '') === ST.cs && cleE(r.nom) === cleE(c.c));
        if (!x) x = await ajoute({ id: uid(), kind: 'cepcentre', annee: ST.annee, nom: c.c, ordre: i, ...base(u, ST.cs) });
        x.ordre = i; if (!x.resp && !x.tel) { x.resp = c.nom; x.tel = c.tel; } await db.put('dosp', x);
      }
      const idx = new Map();
      M.ep.forEach(s => { const k = cleE(s.nom); idx.set(k, idx.has(k) ? null : s); });
      for (const o of OFFICIEL.ecoles) {
        const s = [cleE(o[2]), cleE(o[1])].filter(Boolean).map(k => idx.get(k)).find(Boolean);
        if (!s) continue;
        let r = dosp.find(x => x.kind === 'cepprov' && x.annee === ST.annee && (x.codeCs || '') === ST.cs && x.schoolId === s.id);
        if (!r) r = await ajoute({ id: uid(), kind: 'cepprov', annee: ST.annee, schoolId: s.id, centre: '', ...base(u, ST.cs) });
        if (!r.centre) { r.centre = o[0]; r.updated = nowISO(); await db.put('dosp', r); }
      }
      await ajoute({ id: uid(), kind: 'cepofficiel', annee: ST.annee, ...base(u, ST.cs) });
    }
    let cl = dosp.filter(r => r.kind === 'cepcentre' && r.annee === ST.annee && (r.codeCs || '') === ST.cs);
    if (!cl.length) {
      const prec = dosp.filter(r => r.kind === 'cepcentre' && (r.codeCs || '') === ST.cs && r.annee !== ST.annee);
      const nomCs = (M.ep[0] && M.ep[0].nomCs) || '';
      const noms = prec.length ? [...new Set(prec.map(r => r.nom))] : (!nomCs || /pob/i.test(nomCs) ? POBE : []);
      for (let i = 0; i < noms.length; i++) { const r = { id: uid(), kind: 'cepcentre', annee: ST.annee, nom: noms[i], ordre: i, ...base(u, ST.cs) }; await db.put('dosp', r); cl.push(r); }
    }
    M.centres = cl.sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || fr(a.nom, b.nom));
    M.prov = dosp.filter(r => r.kind === 'cepprov' && r.annee === ST.annee && (r.codeCs || '') === ST.cs);
  }
  const rec = (sid) => M.prov.find(r => r.schoolId === sid) || null;
  async function recSure(s) {
    let r = rec(s.id);
    if (!r) { r = { id: uid(), kind: 'cepprov', annee: ST.annee, schoolId: s.id, centre: '', ...base(u, ST.cs) }; M.prov.push(r); }
    return r;
  }
  async function sauver(r) { r.updated = nowISO(); await db.put('dosp', r); }
  const vide = (v) => v === undefined || v === null || v === '';

  function cm2Base(s) {
    const e = M.effs.find(x => x.schoolId === s.id && x.annee === ST.annee);
    if (e) { const v = E.computeValues(E.SCHEMAS.EP, e.data || {}); const g = n0(v['tot.CM2.G']), f = n0(v['tot.CM2.F']); if (g + f) return { g, f, src: 'effectifs' }; }
    const c = cepFor(s);
    if (c.source && c.insc[0] + c.insc[1]) return { g: c.insc[0], f: c.insc[1], src: 'CEP' };
    return { g: 0, f: 0, src: '' };
  }
  function cepFor(s) {
    const f = M.fiches.find(x => x.schoolId === s.id && x.annee === ST.annee && x.kind === 'EP_FIN');
    const r = M.reports.find(x => x.schoolId === s.id && x.annee === ST.annee && x.cours === 'CM2');
    return cepEcole(f, r);
  }
  function cm2Eff(s) {
    const b = cm2Base(s), r = rec(s.id) || {};
    return { g: vide(r.cm2g) ? b.g : n0(r.cm2g), f: vide(r.cm2f) ? b.f : n0(r.cm2f), base: b };
  }
  const ecolesCM2 = () => M.ep.filter(s => { const c = cm2Eff(s); return c.g + c.f > 0; });
  function ligne(s) {
    const r = rec(s.id) || {}, cm = cm2Eff(s), cep = cepFor(s);
    const v = (k, d) => (vide(r[k]) ? d : n0(r[k]));
    const L = { ecole: s, nom: s.nom || '' };
    L.off_g = v('off_g', cm.g); L.off_f = v('off_f', cm.f); L.off_hg = v('off_hg', 0); L.off_hf = v('off_hf', 0);
    L.va_g = Math.min(v('va_g', 0), L.off_g); L.va_f = Math.min(v('va_f', 0), L.off_f); L.lib_g = v('lib_g', 0); L.lib_f = v('lib_f', 0); L.lib_hg = v('lib_hg', 0); L.lib_hf = v('lib_hf', 0);
    L.ins_g = L.off_g + L.lib_g; L.ins_f = L.off_f + L.lib_f; L.ins_hg = L.off_hg + L.lib_hg; L.ins_hf = L.off_hf + L.lib_hf;
    L.comp_g = v('comp_g', cep.comp[0]); L.comp_f = v('comp_f', cep.comp[1]); L.comp_hg = v('comp_hg', 0); L.comp_hf = v('comp_hf', 0);
    L.adm_g = v('adm_g', cep.adm[0]); L.adm_f = v('adm_f', cep.adm[1]); L.adm_hg = v('adm_hg', 0); L.adm_hf = v('adm_hf', 0);
    return L;
  }
  const ecolesDe = (nom) => M.ep.filter(s => { const r = rec(s.id); return r && r.centre === nom; });
  const lignesDe = (nom) => ecolesDe(nom).map(ligne);
  function specsCentre(nom) {
    const ls = lignesDe(nom), t = somme(ls);
    return [specInscrits('Tableau 1 — Écoles de provenance et candidats inscrits — centre ' + nom, 'École de provenance', ls),
      specResultats('Tableau 2 — Candidats ayant composé et admis, par école — centre ' + nom, ls),
      specSynthese('Tableau 3 — Synthèse du centre ' + nom + ' : effectifs et taux', t)];
  }
  function specsCS() {
    const cs = M.centres.map(c => ({ nom: c.nom, ...somme(lignesDe(c.nom)) }));
    return [specInscrits('Tableau 1 — Récapitulatif des centres de composition : candidats inscrits', 'Centre de composition', cs),
      specSynthese('Tableau 2 — Synthèse totale de la circonscription : effectifs et taux', somme(cs))];
  }

  /* ---------------------------------------------------------------- exports */
  const nomCs = () => M.csList.get(ST.cs) || 'Circonscription scolaire';
  function docHtml(centre) {
    const specs = centre ? specsCentre(centre) : specsCS();
    const titre = centre ? 'CEP ' + ST.annee + ' — CENTRE DE COMPOSITION « ' + centre + ' »' : 'CEP ' + ST.annee + ' — CENTRES DE COMPOSITION : SYNTHÈSE DE LA CIRCONSCRIPTION';
    return { titre, html: '<div><h3 style="text-align:center">RÉPUBLIQUE DU BÉNIN — MEMP</h3><p style="text-align:center">' + esc(nomCs()) + '</p><h3 style="text-align:center;color:#006633">' + esc(titre) + '</h3>'
      + specs.map(htmlSpec).join('') + '<p style="font-size:10px;color:#666">Conçu par Maître Aimé FACHOLA · Tél. +229 01 96 51 03 33</p></div>' };
  }
  const nomFic = (centre) => 'CEP_' + (centre ? 'centre_' + centre.replace(/[^A-Za-z0-9]+/g, '_') : 'synthese_CS') + '_' + ST.annee;
  async function exporter(mode, centre) {
    const d = docHtml(centre || '');
    try {
      if (mode === 'xlsx') { const b_ = await htmlVersXlsx('<html><head><meta charset="utf-8"></head><body>' + d.html + '</body></html>', centre ? centre.slice(0, 28) : 'Synthese CS'); const a_ = document.createElement('a'); a_.href = URL.createObjectURL(b_); a_.download = nomFic(centre) + '.xlsx'; document.body.appendChild(a_); a_.click(); setTimeout(() => { URL.revokeObjectURL(a_.href); a_.remove(); }, 1500); }
      else if (window.DocExport) await window.DocExport.telecharger(mode, d.titre, d.html, nomFic(centre));
      else window.print();
    } catch (e) { console.error(e); toast('Export impossible : ' + (e && e.message || e), 'err'); }
  }

  /* ---------------------------------------------------------------- écrans */
  const btn = (txt, fn, cls = '') => h('button', { class: 'btn sm ' + cls, onclick: fn }, txt);
  const barreExport = (centre) => h('p', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, btn('PDF', () => exporter('pdf', centre)), btn('Word', () => exporter('docx', centre)), btn('Excel', () => exporter('xlsx', centre)));
  const tables = (specs) => h('div', { html: specs.map(htmlSpec).join('') });
  const champ = (s, k, defaut, largeur = '52px') => { const r = rec(s.id) || {};
    return h('input', { type: 'number', min: '0', style: { width: largeur }, value: vide(r[k]) ? '' : r[k], placeholder: String(defaut),
      onchange: async (e) => { const x = await recSure(s); if (e.target.value === '') delete x[k]; else x[k] = n0(e.target.value); await sauver(x); await draw(); } }); };
  async function affecter(s, centre) { const r = await recSure(s); r.centre = centre; await sauver(r); await draw(); }

  function vueCentre(nom) {
    const ls = lignesDe(nom), libres = ecolesCM2().filter(s => { const r = rec(s.id); return !(r && r.centre); });
    const sel = h('select', {}, h('option', { value: '' }, '— école ayant le CM2, sans centre —'), libres.map(s => h('option', { value: s.id }, s.nom)));
    const thead = h('thead', {}, h('tr', {}, h('th', { rowspan: 2 }, 'École'), ...['Candidats de l’école', 'Libres', 'Ont composé', 'Admis'].map(t => h('th', { colspan: 4 }, t + ' (G · F · hand. G · F)')), h('th', { colspan: 2 }, 'Dont vie active'), h('th', { rowspan: 2 }, '')),
      h('tr', {}, ...Array(4).fill(['G', 'F', 'hG', 'hF']).flat().map(t => h('th', {}, t)), h('th', {}, 'G'), h('th', {}, 'F')));
    const tbody = h('tbody', {}, ls.map(l => h('tr', {}, h('td', { style: { textAlign: 'left' } }, l.nom),
      ...['off', 'lib', 'comp', 'adm'].flatMap(p => ['g', 'f', 'hg', 'hf'].map(x => h('td', {}, champ(l.ecole, p + '_' + x, l[p + '_' + x])))),
      h('td', {}, champ(l.ecole, 'va_g', l.va_g)), h('td', {}, champ(l.ecole, 'va_f', l.va_f)),
      h('td', {}, btn('Réinit.', async () => { const r = rec(l.ecole.id); if (!r) return; const c = r.centre; Object.keys(r).forEach(k => { if (!/^(id|kind|annee|schoolId|centre|codeCs|codeZone|departement|by|created)$/.test(k)) delete r[k]; }); r.centre = c; await sauver(r); await draw(); }),
        ' ', btn('Retirer', () => affecter(l.ecole, ''))))));
    const cc = M.centres.find(c => c.nom === nom) || {};
    return [barreExport(nom), (cc.resp || cc.tel) ? h('p', {}, h('b', {}, 'Responsable du centre : '), (cc.resp || '—') + (cc.tel ? ' · ' + cc.tel : '')) : null, tables(specsCentre(nom)),
      h('h4', { style: { margin: '18px 0 4px', color: '#006633' } }, 'Ajouter une école de provenance au centre'),
      h('p', {}, sel, ' ', btn('+ Ajouter', async () => { const s = M.ep.find(x => x.id === sel.value); if (s) await affecter(s, nom); }, 'primary')),
      h('h4', { style: { margin: '12px 0 4px', color: '#006633' } }, 'Saisie par école de provenance (case vide = valeur calculée). Candidats de l’école = CEP + entrée en 6e et vie active (élèves scolarisés rattrapés par l’âge : garçon 16 ans et plus, fille 17 ans et plus) ; candidats libres = candidats autonomes non scolarisés'),
      h('div', { class: 'tbl-wrap', style: { overflowX: 'auto' } }, h('table', { class: 'eff', style: { fontSize: '11px' } }, thead, tbody)),
      ls.length ? null : h('p', {}, 'Aucune école dans ce centre : ajoutez-en ci-dessus.')];
  }
  function vueEcoles() {
    const liste = ST.cm2seul ? ecolesCM2() : M.ep, sans = ecolesCM2().filter(s => { const r = rec(s.id); return !(r && r.centre); }).length;
    const rows = liste.map(s => {
      const r = rec(s.id) || {}, c = cm2Eff(s);
      return h('tr', {}, h('td', { style: { textAlign: 'left' } }, s.nom), h('td', {}, c.base.g + ' / ' + c.base.f + (c.base.src ? ' (' + c.base.src + ')' : '')),
        h('td', {}, champ(s, 'cm2g', c.base.g)), h('td', {}, champ(s, 'cm2f', c.base.f)),
        h('td', {}, h('input', { value: r.motif || '', style: { width: '170px' }, onchange: async (e) => { const x = await recSure(s); x.motif = e.target.value; await sauver(x); } })),
        h('td', {}, h('select', { onchange: (e) => affecter(s, e.target.value) }, h('option', { value: '' }, '—'), M.centres.map(x => h('option', { value: x.nom, selected: r.centre === x.nom }, x.nom)))));
    });
    return [h('p', { class: 'sub' }, 'Écoles primaires ayant des élèves au CM2 cette année (effectifs de l’année). L’effectif CM2 est modifiable avec le motif (redoublants, transferts, candidats libres rattachés…). ' + ecolesCM2().length + ' école(s) avec CM2 — ' + sans + ' sans centre.'),
      h('p', {}, h('label', {}, h('input', { type: 'checkbox', checked: ST.cm2seul, onchange: (e) => { ST.cm2seul = e.target.checked; draw(); } }), ' Seulement les écoles ayant le CM2')),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'eff' }, h('thead', {}, h('tr', {}, ...['École', 'CM2 (effectifs) G / F', 'CM2 retenu G', 'CM2 retenu F', 'Motif de la modification', 'Centre de composition'].map(t => h('th', {}, t)))),
        h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: 6 }, 'Aucune école : saisissez d’abord les effectifs (CM2) des écoles.')))))];
  }
  function vueCentres() {
    const nouveau = h('input', { placeholder: 'Nom du centre' });
    return [h('p', { class: 'sub' }, 'Les centres de la circonscription de Pobè sont préchargés ; ajoutez ou supprimez des centres selon la saison.'),
      h('ul', {}, M.centres.map(c => h('li', {}, c.nom + ' — ' + ecolesDe(c.nom).length + ' école(s) · responsable : ',
        h('input', { value: c.resp || '', placeholder: 'Nom', style: { width: '170px' }, onchange: async (e) => { c.resp = e.target.value.trim(); await db.put('dosp', c); } }), ' ',
        h('input', { value: c.tel || '', placeholder: 'Téléphone', style: { width: '110px' }, onchange: async (e) => { c.tel = e.target.value.trim(); await db.put('dosp', c); } }), ' ', btn('Supprimer', async () => {
        if (!(await confirmBox('Supprimer le centre « ' + c.nom + ' » ? Ses écoles seront retirées du centre (leurs saisies sont conservées).', 'Supprimer', true))) return;
        await db.del('dosp', c.id); for (const r of M.prov) if (r.centre === c.nom) { r.centre = ''; await sauver(r); }
        if (ST.onglet === 'c:' + c.nom) ST.onglet = 'cs'; await draw(); })))),
      h('p', {}, nouveau, ' ', btn('+ Ajouter', async () => {
        const nom = nouveau.value.trim().toUpperCase(); if (!nom) return;
        if (M.centres.some(c => c.nom === nom)) { toast('Ce centre existe déjà.', 'err'); return; }
        await db.put('dosp', { id: uid(), kind: 'cepcentre', annee: ST.annee, nom, ordre: M.centres.length, ...base(u, ST.cs) }); await draw(); }, 'primary'),
      ' ', btn('Reprendre les centres de Pobè', async () => { for (const nom of POBE) if (!M.centres.some(c => c.nom === nom)) await db.put('dosp', { id: uid(), kind: 'cepcentre', annee: ST.annee, nom, ordre: M.centres.length + 1, ...base(u, ST.cs) }); await draw(); }))];
  }
  async function draw() {
    await charger();
    if (ST.onglet.startsWith('c:') && !M.centres.some(c => 'c:' + c.nom === ST.onglet)) ST.onglet = 'cs';
    const tabs = [['cs', 'Circonscription (synthèse)'], ...M.centres.map(c => ['c:' + c.nom, c.nom]), ['ecoles', 'Écoles ayant le CM2'], ['centres', 'Gérer les centres']];
    const sel = (k, opts) => h('select', { class: 'search', style: { maxWidth: '230px' }, onchange: (e) => { ST[k] = e.target.value; draw(); } }, opts.map(([v, l]) => h('option', { value: v, selected: ST[k] === v }, l)));
    holder.replaceChildren(
      h('div', { class: 'tbl-tools no-print' }, sel('annee', M.annees.map(y => [y, 'Année ' + y])), M.csList.size > 1 ? sel('cs', [...M.csList.entries()]) : null),
      h('div', { class: 'seg', style: { display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '8px 0' } }, tabs.map(([k, l]) => h('button', { class: 'btn sm' + (k === ST.onglet ? ' primary' : ''), onclick: () => { ST.onglet = k; draw(); } }, l))),
      h('div', { class: 'card' }, ...(ST.onglet === 'cs' ? [h('p', { class: 'sub' }, 'Compilation des centres : aucun nom d’école ici. Chaque centre a son propre onglet (3 tableaux).'), barreExport(''), tables(specsCS())]
        : ST.onglet === 'ecoles' ? vueEcoles() : ST.onglet === 'centres' ? vueCentres() : vueCentre(ST.onglet.slice(2)))));
    ctx.status(M.centres.length + ' centre(s) — ' + ecolesCM2().length + ' école(s) ayant le CM2 — ' + ST.annee);
  }
  await draw();
}
