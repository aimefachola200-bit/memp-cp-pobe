/* République du Bénin — MEMP — Livrets de conjugaison CE1 à CM2 : leçons, tableaux, exercices, évaluation sur 20. Conception : Maître Aimé FACHOLA */
import { h } from './util.js';
import { LIVRET } from './conjugaison-data.js';

export async function render(id, ctx) {
  ctx.title && ctx.title('Livrets de conjugaison CE1 à CM2', 'Leçons, tableaux modèles, exercices et évaluation sur 20');
  let niv = 'CM2', n = 0, ens = true;
  const barre = h('div', { class: 'tbl-tools', style: { flexWrap: 'wrap' } });
  const zone = h('div', {});
  const bt = (t, on, f) => h('button', { class: 'btn' + (on ? ' primary' : ''), type: 'button', onclick: f }, t);
  function montrer() {
    const L = LIVRET.lecons[niv], ev = n === L.length;
    barre.replaceChildren(
      ...Object.keys(LIVRET.lecons).map(k => bt(k, niv === k, () => { niv = k; n = 0; montrer(); })),
      bt('Livret de l’élève', !ens, () => { ens = false; montrer(); }), bt('Livret de l’enseignant (corrigés)', ens, () => { ens = true; montrer(); }),
      bt(' Imprimer', false, () => window.print()));
    const sel = h('select', { onchange: e => { n = +e.target.value; montrer(); } }, ...L.map((x, i) => h('option', { value: i, selected: i === n }, (i + 1) + '. ' + x.titre)), h('option', { value: L.length, selected: ev }, 'Évaluation (20 points)'));
    let corps;
    if (ev) {
      corps = h('div', { class: 'card' }, h('h3', {}, 'Évaluation (20 points)'), h('p', {}, 'Durée : 45 minutes. Chaque question est notée sur 5 points.'),
        ...LIVRET.evaluation[niv].map(([q, a, p], i) => h('div', { style: { margin: '6px 0' } }, h('b', {}, (i + 1) + '. '), q + ' (' + p + ' pts)', ens ? h('div', { style: { color: '#2e9e5b', fontStyle: 'italic', marginLeft: '12px' } }, 'Corrigé : ' + a) : null)));
    } else {
      const l = L[n];
      corps = h('div', { class: 'card' }, h('h3', {}, 'Leçon ' + (n + 1) + ' — ' + l.titre), h('p', { style: { background: 'rgba(128,160,190,.2)', padding: '6px 8px', borderRadius: '6px' } }, h('b', {}, 'Je retiens : '), l.regle),
        h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap', margin: '6px 0' } }, ...l.tableaux.map(t => h('table', { class: 'tbl' }, h('tr', {}, h('th', {}, t.inf + ' (' + t.temps + ')')), ...t.lignes.map(x => h('tr', {}, h('td', {}, x)))))),
        ...l.exercices.map((e, j) => h('div', { style: { margin: '8px 0' } }, h('b', {}, 'Exercice ' + (j + 1) + '. '), e.consigne,
          ...e.items.map(([q, a]) => h('div', { style: { margin: '3px 0 3px 12px' } }, q, ens ? h('div', { style: { color: '#2e9e5b', fontStyle: 'italic', marginLeft: '12px' } }, '→ ' + a) : null)))));
    }
    zone.replaceChildren(h('div', { class: 'tbl-tools' }, sel, h('button', { class: 'btn', type: 'button', onclick: () => { n = (n + L.length) % (L.length + 1); montrer(); } }, '←'), h('button', { class: 'btn', type: 'button', onclick: () => { n = (n + 1) % (L.length + 1); montrer(); } }, '→')), corps);
  }
  ctx.el.append(barre, zone);
  montrer();
}
