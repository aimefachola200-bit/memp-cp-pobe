/* République du Bénin — MEMP — Cahiers des charges du réseau d'animation pédagogique (enseignant, directeur, RUP, CP, C/CS)
   et morale professionnelle. Source : cahiers des charges révisés, MEPS, août 2006. Suivi « réalisé » conservé sur l'appareil.
   Conception : Maître Aimé FACHOLA */
import { h } from './util.js';
import { CDC } from './charges-data.js';
import { VARIANT } from './config.js';

const CLE = 'cdc-suivi-v1-' + (VARIANT && VARIANT.id || 'cp');
const lire = () => { try { return JSON.parse(localStorage.getItem(CLE) || '{}') || {}; } catch (e) { return {}; } };
const ecrire = (o) => { try { localStorage.setItem(CLE, JSON.stringify(o)); } catch (e) { /* stockage indisponible : suivi non conservé */ } };

export async function render(id, ctx) {
  ctx.title && ctx.title('Cahiers des charges', 'Enseignant, directeur, responsable d’unité pédagogique, conseiller pédagogique, chef de circonscription : critères, indicateurs de performance, morale professionnelle');
  const role = ctx.user && ctx.user.role;
  let courant = role === 'CP' ? 'cp' : role === 'CCS' ? 'ccs' : 'directeur';
  const etat = lire();
  const zone = h('div', {});
  const barre = h('div', { class: 'tbl-tools', style: { flexWrap: 'wrap' } });
  const total = (n) => n.domaines.reduce((s, d) => s + d.criteres.length, 0);
  const fait = (n) => n.domaines.reduce((s, d) => s + d.criteres.filter(c => etat[n.cle + '|' + d.nom + '|' + c.n]).length, 0);

  function montrer() {
    barre.replaceChildren(...CDC.niveaux.map(n => h('button', { class: 'btn' + (courant === n.cle ? ' primary' : ''), type: 'button', onclick: () => { courant = n.cle; montrer(); } }, n.niveau)),
      h('button', { class: 'btn' + (courant === 'morale' ? ' primary' : ''), type: 'button', onclick: () => { courant = 'morale'; montrer(); } }, 'Morale professionnelle'));
    if (courant === 'morale') {
      zone.replaceChildren(h('div', { class: 'card' }, h('h3', {}, 'Morale professionnelle de l’enseignant'),
        h('p', {}, 'Elle s’applique à tous les acteurs du réseau (inspecteur, conseiller pédagogique, RUP, directeur, enseignant) et se réfère au règlement général de la fonction publique, à la convention internationale relative aux droits de l’enfant et à la recommandation OIT-UNESCO sur la condition du personnel enseignant.')),
        ...CDC.morale.map(s => h('div', { class: 'card' }, h('h3', {}, s.titre), h('ul', { style: { margin: '6px 0 0', paddingLeft: '18px' } }, s.points.map(p => h('li', {}, p))))),
        h('p', { style: { color: 'var(--mute)', fontSize: '.8rem' } }, 'Source : ' + CDC.source));
      return;
    }
    const n = CDC.niveaux.find(x => x.cle === courant);
    const prog = h('b', {}, String(fait(n)));
    zone.replaceChildren(
      h('div', { class: 'card' }, h('h3', {}, n.titre + ' — ' + n.lieu), h('p', {}, n.intro), h('p', {}, prog, ' réalisé(s) sur ' + total(n) + ' (suivi conservé sur cet appareil)')),
      ...n.domaines.map(d => h('div', { class: 'card' }, h('h3', {}, d.nom),
        h('div', { class: 'tbl-wrap', style: { maxHeight: 'none' } }, h('table', { class: 't' },
          h('thead', {}, h('tr', {}, ['N°', 'Critères / performances attendues', 'Indicateurs de performance', 'Réalisé'].map(t => h('th', { style: { cursor: 'default' } }, t)))),
          h('tbody', {}, d.criteres.map(c => {
            const k = n.cle + '|' + d.nom + '|' + c.n;
            return h('tr', {}, h('td', { class: 'num' }, String(c.n)), h('td', {}, c.critere),
              h('td', {}, c.indicateurs.length ? h('ul', { style: { margin: 0, paddingLeft: '18px' } }, c.indicateurs.map(x => h('li', {}, x))) : ''),
              h('td', { class: 'num' }, h('input', { type: 'checkbox', 'aria-label': 'Réalisé', checked: !!etat[k], onchange: (e) => { etat[k] = e.target.checked ? 1 : 0; ecrire(etat); prog.textContent = String(fait(n)); } })));
          })))))),
      h('p', { style: { color: 'var(--mute)', fontSize: '.8rem' } }, 'Source : ' + CDC.source));
  }
  ctx.actions && ctx.actions([{ label: ' Imprimer', onClick: () => window.print() }]);
  ctx.el.append(barre, zone);
  montrer();
}
