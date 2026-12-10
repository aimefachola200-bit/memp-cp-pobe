/* République du Bénin — MEMP — Reclassement des AME en ACDPCTD (AME).
   Règle : sont classés ACDPCTD (AME) les agents entrés en service en 2019, 2020 ou 2021, OU âgés de 35 ans et plus (seuil modifiable : onglet « Régularisation » ; une seule des deux
   conditions suffit) ; tous les autres restent AME. Les agents sans aucune date connue ne sont pas touchés. Chaque ligne peut être
   corrigée à la main (la correction est mémorisée et jamais écrasée par la règle).   Conception : Maître Aimé FACHOLA */
import { h, toast, confirmBox, norm } from './util.js';
import { db } from './db.js';
import { scoped, addLog } from './data.js';

export const ACD = 'ACDPCTD', AME = 'AME';
/** Âge à partir duquel un agent des autres promotions passe en ACDPCTD (AME) : 35 ans par défaut, modifiable dans l'onglet « Régularisation » */
export let seuilAge = 35;
export async function chargerSeuil() { const v = +(await db.setting('ame-age-seuil')); seuilAge = v >= 18 && v <= 70 ? v : 35; return seuilAge; }
const annee = (s) => { const m = /^(\d{4})/.exec(String(s || '').trim()) || /(\d{4})\s*$/.exec(String(s || '').trim()); return m ? +m[1] : null; };
export function ageDe(p, ref = new Date()) {
  const n = String(p.date_naissance || '').trim(); let y = null, mo = 0, j = 1;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(n); if (m) { y = +m[1]; mo = +m[2] - 1; j = +m[3]; } else if ((m = /^(\d{4})$/.exec(n))) { y = +m[1]; mo = 11; j = 31; }
  else if (p.naiss && /^\d{4}$/.test(String(p.naiss))) { y = +p.naiss; mo = 11; j = 31; }
  if (y == null) return null;
  let a = ref.getFullYear() - y; if (ref.getMonth() < mo || (ref.getMonth() === mo && ref.getDate() < j)) a--; return a;
}
/** Proposition de la règle : { cat, motif } ou null si les dates manquent */
export function proposer(p, ref = new Date()) {
  const an = annee(p.date_prise_service), age = ageDe(p, ref);
  if (an == null && age == null) return null;   // aucune date : l'agent n'est pas touché
  if (an != null && an >= 2019 && an <= 2021) return { cat: ACD, motif: `Promotion ${an}` };
  if (age != null && age >= seuilAge) return { cat: ACD, motif: `${age} ans (${seuilAge} ans et plus)` };
  return { cat: AME, motif: `${an != null ? 'Service ' + an : 'Service ?'}${age != null ? ', ' + age + ' ans' : ''} (ni 2019-2021 ni ${seuilAge} ans)` };
}
const concerne = (p) => p.statut === AME || p.statut === ACD;

/** Application automatique de la règle (une seule fois par appareil) sur les agents non corrigés à la main. */
export async function reclasserAuto(u) {
  await chargerSeuil();
  if (await db.setting('ame-reclasse-2968')) return 0;
  const ag = (await db.all('personnel')).filter(p => concerne(p) && !p.statutManuel), out = [];
  for (const p of ag) { const r = proposer(p); if (r && r.cat !== p.statut) out.push({ ...p, statut: r.cat, statutAuto: 'ame-2968' }); }
  if (out.length) { await db.putMany('personnel', out); await addLog(u, { action: 'Reclassement AME → ACDPCTD', target: `${out.length} agent(s)` }); }
  await db.setting('ame-reclasse-2968', true); return out.length;
}

/** Régularisation : réapplique la règle (avec le seuil d'âge en vigueur) aux agents non corrigés à la main ; renvoie le nombre d'agents changés */
export async function regulariser(u, ag) {
  const out = [];
  for (const p of ag) { if (!concerne(p) || p.statutManuel) continue; const r = proposer(p); if (r && r.cat !== p.statut) out.push({ ...p, statut: r.cat, statutAuto: 'ame-regul' }); }
  if (out.length) { await db.putMany('personnel', out); await addLog(u, { action: 'Régularisation AME / ACDPCTD (âge)', target: `${out.length} agent(s), seuil ${seuilAge} ans` }); }
  return out.length;
}

export async function render(id, ctx) {
  await chargerSeuil();
  const u = ctx.user; ctx.title('Reclassement AME → ACDPCTD (AME)', 'Règle automatique et correction manuelle : service en 2019-2021 OU 35 ans et plus (seuil modifiable) = ACDPCTD (AME) ; tous les autres = AME (modifiable agent par agent)');
  const etat = new Map(); let rows = [];
  const zone = h('div'); ctx.el.append(h('div', { class: 'card' }, h('p', 'Chaque ligne propose une catégorie d’après la date de première prise de service et l’âge. Vous pouvez changer la catégorie à la main : votre choix est mémorisé et la règle ne le modifie plus. Cliquez ensuite sur « Enregistrer ».')), zone);
  const filtre = h('select', { class: 'search', onchange: () => dessiner() }, [['tous', 'Tous les agents AME / ACDPCTD'], ['chg', 'Changements proposés'], ['sans', 'Dates manquantes'], ['man', 'Corrigés à la main']].map(([v, l]) => h('option', { value: v }, l)));
  async function charger() {
    rows = (await scoped('personnel', u)).filter(concerne).map(p => ({ p, r: proposer(p) })).sort((a, b) => norm(a.p.nom || '').localeCompare(norm(b.p.nom || '')));
    etat.clear(); rows.forEach(({ p, r }) => etat.set(p.id, p.statutManuel ? p.statut : (r ? r.cat : p.statut)));
    dessiner();
  }
  function dessiner() {
    const f = filtre.value, L = rows.filter(({ p, r }) => f === 'tous' || (f === 'chg' && r && r.cat !== p.statut) || (f === 'sans' && !r) || (f === 'man' && p.statutManuel));
    const nA = rows.filter(({ p }) => p.statut === ACD).length, nM = rows.filter(({ p }) => p.statut === AME).length;
    zone.replaceChildren(
      h('p', h('b', rows.length + ' agent(s)'), ` — actuellement : ${nA} ACDPCTD (AME), ${nM} AME · ${rows.filter(({ p, r }) => r && r.cat !== p.statut && !p.statutManuel).length} changement(s) proposé(s)`), h('p', 'Afficher : ', filtre),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 't fixe1' }, h('thead', h('tr', ['Nom et prénoms', 'École', 'Âge', 'Prise de service', 'Catégorie actuelle', 'Proposition de la règle', 'Catégorie retenue'].map(t => h('th', t)))),
        h('tbody', L.length ? L.map(({ p, r }) => {
          const sel = h('select', { class: 'search', onchange: (e) => { etat.set(p.id, e.target.value); } }, [[ACD, 'ACDPCTD (AME)'], [AME, 'AME']].map(([v, l]) => h('option', { value: v, selected: etat.get(p.id) === v }, l)));
          return h('tr', h('td', `${p.nom || ''} ${p.prenoms || ''}`), h('td', p.ecole || ''), h('td', ageDe(p) ?? '—'), h('td', p.date_prise_service || '—'), h('td', p.statut === ACD ? 'ACDPCTD (AME)' : 'AME'),
            h('td', r ? `${r.cat === ACD ? 'ACDPCTD (AME)' : 'AME'} — ${r.motif}` : 'dates manquantes'), h('td', sel, p.statutManuel ? ' ✎' : ''));
        }) : h('tr', h('td', { colspan: 7 }, 'Aucun agent dans cette liste.'))))));
  }
  ctx.actions([
    { label: 'Appliquer la règle à tous', onClick: async () => { rows.forEach(({ p, r }) => { if (r && !p.statutManuel) etat.set(p.id, r.cat); }); dessiner(); toast('Règle appliquée à l’écran : cliquez sur « Enregistrer ».'); } },
    { label: 'Enregistrer', kind: 'primary', onClick: async () => {
      const out = [];
      for (const { p, r } of rows) { const c = etat.get(p.id); if (!c) continue; const man = r ? c !== r.cat : c !== p.statut; if (c !== p.statut || man !== !!p.statutManuel) out.push({ ...p, statut: c, statutManuel: man }); }
      if (!out.length) return toast('Aucune modification à enregistrer.', 'warn');
      if (!(await confirmBox(`Enregistrer ${out.length} agent(s) ?`, 'Enregistrer'))) return;
      await db.putMany('personnel', out); await addLog(u, { action: 'Reclassement AME / ACDPCTD (manuel)', target: `${out.length} agent(s)` });
      toast(`${out.length} agent(s) mis à jour.`); await charger();
    } }]);
  // Onglet « Régularisation » : seuil d'âge modifiable, application aux agents non corrigés à la main, agents qui atteindront bientôt le seuil
  const cartes = [...ctx.el.children];
  const champ = h('input', { type: 'number', min: 18, max: 70, value: seuilAge, class: 'search', style: { width: '90px' } });
  const info = h('div');
  const bientot = () => { const dans = new Date(Date.now() + 366 * 864e5); return rows.filter(({ p }) => concerne(p) && !p.statutManuel).map(({ p }) => ({ p, a: proposer(p), b: proposer(p, dans) })).filter(({ a, b }) => a && b && a.cat !== b.cat); };
  const majInfo = () => { const L = bientot(); info.replaceChildren(h('p', h('b', `${L.length} agent(s)`), ` changeront de catégorie dans les 12 mois à venir (seuil de ${seuilAge} ans).`), L.length ? h('ul', L.slice(0, 60).map(({ p, b }) => h('li', `${p.nom || ''} ${p.prenoms || ''} — ${p.ecole || ''} → ${b.cat === ACD ? 'ACDPCTD (AME)' : 'AME'}`))) : ''); };
  const pan = h('div', { class: 'card' },
    h('h3', 'Régularisation selon l’âge'),
    h('p', 'Règle : promotions 2019 à 2021, ou âge égal ou supérieur au seuil ci-dessous (35 ans par défaut) = ACDPCTD (AME) ; les autres = AME. Les agents dont la catégorie a été corrigée à la main (✎) ne sont jamais modifiés. Quand l’âge change ou qu’un agent atteint le seuil, régularisez ici.'),
    h('p', 'Âge minimum (hors promotions 2019-2021) : ', champ, ' ans'),
    h('p', h('button', { class: 'btn', onclick: async () => {
      const v = +champ.value; if (!(v >= 18 && v <= 70)) return toast('Âge invalide (entre 18 et 70 ans).', 'warn');
      await db.setting('ame-age-seuil', v); await chargerSeuil(); await charger(); majInfo(); toast(`Seuil enregistré : ${seuilAge} ans.`);
    } }, 'Enregistrer le seuil'), ' ', h('button', { class: 'btn primary', onclick: async () => {
      const n = rows.filter(({ p, r }) => r && r.cat !== p.statut && !p.statutManuel).length;
      if (!n) return toast('Rien à régulariser : tout est conforme à la règle.');
      if (!(await confirmBox(`Régulariser ${n} agent(s) selon la règle (seuil ${seuilAge} ans) ?`, 'Régulariser'))) return;
      const k = await regulariser(u, rows.map(({ p }) => p)); toast(`${k} agent(s) régularisé(s).`); await charger(); majInfo();
    } }, 'Régulariser maintenant')), info);
  pan.hidden = true;
  const onglets = [['liste', 'Liste et corrections'], ['reg', 'Régularisation']];
  const bar = h('div', { class: 'tabs' }, onglets.map(([k, l]) => h('button', { class: 'tab' + (k === 'liste' ? ' on' : ''), 'data-k': k, onclick: (e) => {
    cartes.forEach(c => { c.hidden = k !== 'liste'; }); pan.hidden = k !== 'reg';
    bar.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.k === k)); if (k === 'reg') majInfo();
  } }, l)));
  ctx.el.append(pan); ctx.el.insertBefore(bar, ctx.el.firstChild);
  await charger();
}
