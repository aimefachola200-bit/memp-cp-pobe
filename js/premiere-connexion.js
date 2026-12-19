/* République du Bénin — MEMP — Premier démarrage : choix du département, de la circonscription scolaire (et de la zone pédagogique du CP).
   Pour les applications nationales (DOSP, MEMP-CP) : les comptes de départ sont rattachés à une circonscription d'exemple ; chaque usager
   choisit sa propre circonscription dès sa première connexion, et ne voit ensuite que ses écoles, fiches et rapports.   Conception : Maître Aimé FACHOLA */
import { h, modal, toast } from './util.js';
import { db } from './db.js';
import { VARIANT } from './config.js';

const sans = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
let _liste = null;
/** Les 118 circonscriptions scolaires du Bénin avec leur département : [{ nom, code, dep }] */
export async function listeCirconscriptions() {
  if (_liste) return _liste;
  const j = await (await fetch('data/referentiel_ecoles.json')).json();
  const dep = j.cs.map(() => ({}));
  j.d.forEach(d => d[1].forEach(c => c[1].forEach(a => a[1].forEach(e => { if (e[3] >= 0 && dep[e[3]]) dep[e[3]][d[0]] = (dep[e[3]][d[0]] || 0) + 1; }))));
  _liste = j.cs.map((nom, i) => { const d = Object.entries(dep[i]).sort((x, y) => y[1] - x[1])[0]; return { nom, code: 'CS' + sans(nom).replace(/[^A-Z0-9]/g, ''), dep: d ? sans(d[0]) : '' }; })
    .sort((a, b) => a.dep.localeCompare(b.dep) || a.nom.localeCompare(b.nom));
  return _liste;
}
export const DEPARTEMENTS = ['ALIBORI', 'ATACORA', 'ATLANTIQUE', 'BORGOU', 'COLLINES', 'COUFFO', 'DONGA', 'LITTORAL', 'MONO', 'OUEME', 'PLATEAU', 'ZOU'];

/** Application nationale ? (les jumelles de circonscription — ex. CS Pobè — ont déjà leur périmètre) */
export const nationale = () => !VARIANT.seed && !VARIANT.integre && !/pobe/i.test((VARIANT.id || '') + ' ' + (VARIANT.base || ''));

/** Faut-il demander le périmètre à cet usager ? */
export const doitChoisir = (u) => !!u && nationale() && u.role !== 'ADMIN' && !u.perimetreChoisi;

/** Affiche la fenêtre de choix ; appelle apres() une fois le périmètre enregistré. */
export async function choisirPerimetre(u, apres) {
  const L = await listeCirconscriptions();
  const role = u.role, avecCs = role !== 'DDEMP', avecZone = role === 'CP';
  const dep = h('select', { class: 'input' }, h('option', { value: '' }, '— Choisissez votre département —'), ...DEPARTEMENTS.map(d => h('option', { value: d, selected: sans(u.departement) === d }, d)));
  const cs = h('select', { class: 'input' });
  const zone = h('input', { class: 'input', type: 'number', min: '1', value: u.numZone || '', placeholder: 'ex. 3' });
  const err = h('div', { role: 'alert', style: { color: 'var(--err)', minHeight: '1.2em', fontSize: '.85rem' } });
  const remplir = () => {
    const l = L.filter(c => c.dep === dep.value);
    cs.replaceChildren(h('option', { value: '' }, dep.value ? '— Choisissez votre circonscription scolaire —' : '— choisissez d’abord le département —'),
      ...l.map(c => h('option', { value: c.code, selected: c.code === u.codeCs || sans(c.nom) === sans(u.nomCs) }, c.nom)));
  };
  dep.onchange = remplir; remplir();
  const F = (l, el) => h('label', { class: 'field' }, h('span', l), el);
  const corps = h('div', {},
    h('p', { style: { margin: '0 0 8px' } }, 'Bienvenue. Pour que l’application affiche vos écoles, vos fiches et vos rapports, indiquez votre périmètre de travail. Vous ne verrez ensuite que ce périmètre (modifiable plus tard par l’administrateur).'),
    F('Département', dep), avecCs ? F('Circonscription scolaire', cs) : null, avecZone ? F('Numéro de votre zone pédagogique', zone) : null, err);
  modal({
    title: 'Mon département et mon périmètre', body: corps,
    actions: [{
      label: 'Enregistrer et continuer', kind: 'primary', keepOpen: true,
      onClick: async () => {
        err.textContent = '';
        if (!dep.value) { err.textContent = 'Choisissez votre département.'; return; }
        let c = null;
        if (avecCs) { c = L.find(x => x.code === cs.value); if (!c) { err.textContent = 'Choisissez votre circonscription scolaire.'; return; } }
        if (avecZone && !(+zone.value > 0)) { err.textContent = 'Indiquez le numéro de votre zone pédagogique.'; return; }
        const rec = await db.get('users', u.id); if (!rec) { err.textContent = 'Compte introuvable.'; return; }
        const garde = c && sans(c.nom) === sans(u.nomCs) && u.codeCs ? u.codeCs : c && c.code;   // même circonscription qu’avant : on garde son code
        const maj = { departement: dep.value, perimetreChoisi: true };
        if (c) Object.assign(maj, { codeCs: garde, nomCs: c.nom.toUpperCase() });
        if (avecZone) Object.assign(maj, { numZone: String(+zone.value), codeZone: garde + '-ZP' + String(+zone.value).padStart(2, '0'), codeCp: 'CP-' + sans(c.nom).replace(/[^A-Z0-9]/g, '') + '-' + (+zone.value) });
        await db.put('users', { ...rec, ...maj }); Object.assign(u, maj);
        document.querySelectorAll('.overlay').forEach(o => o.remove());
        toast('Périmètre enregistré : ' + (c ? c.nom + ' — ' : '') + dep.value + '.', 'ok');
        apres();
      }
    }]
  });
}
