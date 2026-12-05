/* République du Bénin — MEMP — Calcul mental CE2 à CM2 : progression réorganisée en 3 périodes, une fiche de 10 minutes par thème (table, règle, brûle-pourpoint, cadran opératoire, problèmes).
   Conception : Maître Aimé FACHOLA */
import { h } from './util.js';
import { MENTAL } from './calcul-mental-data.js';

export async function render(id, ctx) {
  ctx.title && ctx.title('Calcul mental CE2 à CM2', 'Progression en 3 périodes — fiches de 10 minutes, avec ou sans réponses');
  let niv = 'CM1', ens = true, per = 0;
  const barre = h('div', { class: 'tbl-tools', style: { flexWrap: 'wrap' } });
  const zone = h('div', {});
  function montrer() {
    barre.replaceChildren(
      ...Object.keys(MENTAL).map(n => h('button', { class: 'btn' + (niv === n ? ' primary' : ''), type: 'button', onclick: () => { niv = n; montrer(); } }, n)),
      ...[0, 1, 2, 3].map(p => h('button', { class: 'btn' + (per === p ? ' primary' : ''), type: 'button', onclick: () => { per = p; montrer(); } }, p ? 'Période ' + p : 'Toutes')),
      h('button', { class: 'btn' + (!ens ? ' primary' : ''), type: 'button', onclick: () => { ens = false; montrer(); } }, 'Fiches de l’élève'),
      h('button', { class: 'btn' + (ens ? ' primary' : ''), type: 'button', onclick: () => { ens = true; montrer(); } }, 'Cahier du maître (réponses)'));
    const rep = a => ens ? h('span', { style: { color: '#2e9e5b', fontStyle: 'italic' } }, ' = ' + a) : h('span', {}, ' = ______');
    zone.replaceChildren(...MENTAL[niv].map((f, i) => ({ f, i })).filter(({ f }) => !per || f.periode === per).map(({ f, i }) =>
      h('div', { class: 'card' }, h('h3', {}, 'Période ' + f.periode + ' · Fiche ' + (i + 1) + ' — ' + f.titre),
        h('p', {}, h('b', {}, 'Durée : '), '10 minutes. ', h('b', {}, 'Je retiens : '), f.regle, ' ', h('i', {}, '(exemple : ' + f.exemple + ')')),
        h('p', {}, h('b', {}, 'Récitation : '), 'table de ' + f.table + ' (dans l’ordre, puis dans le désordre).'),
        h('div', {}, h('b', {}, 'Brûle-pourpoint (réponse écrite, 5 secondes par question)')),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 22px', margin: '6px 0' } }, ...f.brule.map(([q, a], j) => h('span', {}, (j + 1) + ') ' + q, rep(a)))),
        h('div', {}, h('b', {}, 'Cadran opératoire')),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 22px', margin: '6px 0' } }, ...f.cadran.map(([q, a], j) => h('span', {}, String.fromCharCode(97 + j) + ') ' + q, rep(a)))),
        h('div', {}, h('b', {}, 'Problèmes oraux')),
        ...f.problemes.map(([q, a], j) => h('div', { style: { margin: '4px 0' } }, (j + 1) + '. ' + q, ens ? h('div', { style: { color: '#2e9e5b', fontStyle: 'italic', marginLeft: '14px' } }, 'Réponse : ' + a) : h('div', { style: { marginLeft: '14px' } }, 'Réponse : ______________'))))));
  }
  ctx.actions && ctx.actions([{ label: ' Télécharger PDF / Word', onClick: () => (window.DocExport ? window.DocExport.choisir('Calcul mental ' + niv + (ens ? ' enseignant' : ' eleve'), zone.innerHTML) : window.print()) }, { label: ' Imprimer', onClick: () => window.print() }]);
  ctx.el.append(barre, zone);
  montrer();
}
