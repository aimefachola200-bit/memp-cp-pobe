/* République du Bénin — MEMP — Cahiers de calcul CE1 à CM2 : leçons, exercices, évaluation sur 20, cahier de l'élève et de l'enseignant (corrigés).
   Exercices originaux ; corrigés calculés. Conception : Maître Aimé FACHOLA */
import { h } from './util.js';
import { CALCUL } from './calcul-data.js';

export async function render(id, ctx) {
  ctx.title && ctx.title('Cahiers de calcul CE1 à CM2', 'Exercices par leçon et évaluation sur 20 — cahier de l’élève ou de l’enseignant (avec corrigés)');
  let niv = 'CE2', ens = true;
  const barre = h('div', { class: 'tbl-tools', style: { flexWrap: 'wrap' } });
  const zone = h('div', {});
  function montrer() {
    barre.replaceChildren(
      ...Object.keys(CALCUL).map(n => h('button', { class: 'btn' + (niv === n ? ' primary' : ''), type: 'button', onclick: () => { niv = n; montrer(); } }, n)),
      h('button', { class: 'btn' + (!ens ? ' primary' : ''), type: 'button', onclick: () => { ens = false; montrer(); } }, 'Cahier de l’élève'),
      h('button', { class: 'btn' + (ens ? ' primary' : ''), type: 'button', onclick: () => { ens = true; montrer(); } }, 'Cahier de l’enseignant (corrigés)'));
    const d = CALCUL[niv]; let k = 0;
    const ligne = (q, a, extra) => h('div', { style: { margin: '6px 0' } }, h('div', {}, q + (ens ? '' : '  ______________________')),
      ens ? h('div', { style: { color: '#2e9e5b', fontStyle: 'italic', marginLeft: '14px' } }, 'Corrigé : ' + a + (extra ? '  —  Barème : ' + extra : '')) : '');
    zone.replaceChildren(
      h('div', { class: 'card' }, h('h3', {}, 'Cahier de calcul — ' + niv + (ens ? ' (enseignant)' : ' (élève)')),
        h('p', {}, ens ? 'Corrigés calculés. Exercices originaux, situations d’aujourd’hui (francs CFA, transferts mobiles, forages, lotissements).' : 'Nom et prénoms : ______________________________   Classe : ________   Date : ____________')),
      ...d.chapitres.map((c, j) => h('div', { class: 'card' }, h('h3', {}, (j + 1) + '. ' + c.titre),
        h('p', { style: { background: 'rgba(128,160,190,.2)', padding: '6px 8px', borderRadius: '6px' } }, h('b', {}, 'Retiens : '), c.regle),
        ...c.items.map(([q, a]) => { k++; return ligne(k + '. ' + q, a); }))),
      h('div', { class: 'card' }, h('h3', {}, 'Évaluation (20 points)'),
        h('p', {}, ens ? 'Chaque question est notée sur 5 points.' : 'Durée : 45 minutes. Chaque question est notée sur 5 points ; soigne la présentation et écris les unités.'),
        ...d.evaluation.map(([q, a, b], j) => ligne((j + 1) + '. ' + q + ' (5 pts)', a, b))));
  }
  ctx.actions && ctx.actions([{ label: ' Télécharger PDF / Word', onClick: () => (window.DocExport ? window.DocExport.choisir('Cahier de calcul ' + niv + (ens ? ' enseignant' : ' eleve'), zone.innerHTML) : window.print()) }, { label: ' Imprimer', onClick: () => window.print() }]);
  ctx.el.append(barre, zone);
  montrer();
}
