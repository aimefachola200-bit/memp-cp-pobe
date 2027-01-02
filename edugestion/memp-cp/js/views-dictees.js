/* République du Bénin — MEMP — Cahiers de dictées CE1 à CM2 : une dictée par notion, « Je retiens », cinq exercices, mots à apprendre, corrigés. Conception : Maître Aimé FACHOLA */
import { h } from './util.js';
import { DICTEES } from './dictees-data.js';

export async function render(id, ctx) {
  ctx.title && ctx.title('Cahiers de dictées CE1 à CM2', 'Une dictée par notion, avec exercices, mots à apprendre et corrigés');
  let niv = 'CM2', n = 0, ens = true;
  const barre = h('div', { class: 'tbl-tools', style: { flexWrap: 'wrap' } });
  const zone = h('div', {});
  const bt = (t, on, f) => h('button', { class: 'btn' + (on ? ' primary' : ''), type: 'button', onclick: f }, t);
  const carte = d => h('div', { class: 'card' }, h('h3', {}, 'Dictée n°' + d.rang + ' — ' + d.titre),
        ...d.notions.flatMap(no => [h('p', {}, h('b', {}, 'Notion : ' + no.titre), ' (' + no.type + ')'), h('p', { style: { background: 'rgba(128,160,190,.2)', padding: '6px 8px', borderRadius: '6px' } }, h('b', {}, 'Je retiens : '), no.regle)]),
        ...d.exercices.map((e, j) => h('div', { style: { margin: '8px 0' } }, h('b', {}, 'Exercice ' + (j + 1) + '. '), e.consigne,
          ...e.items.map(([q, a]) => h('div', { style: { margin: '3px 0 3px 12px' } }, q, ens ? h('div', { style: { color: '#2e9e5b', fontStyle: 'italic', marginLeft: '12px' } }, '→ ' + a) : null))))
        , h('p', {}, h('b', {}, 'Mots à apprendre : '), d.mots.join(' - ')),
        ens ? h('div', {}, h('b', {}, 'Texte de la dictée (' + d.nb_mots + ' mots) :'), h('p', { style: { background: 'rgba(128,160,190,.2)', padding: '8px', borderRadius: '6px', fontSize: '1.05em' } }, d.texte))
            : h('div', {}, h('b', {}, 'Ma dictée :'), ...Array.from({ length: 6 }, () => h('div', { style: { borderBottom: '1px solid #999', height: '24px' } }))),
        h('p', { class: 'petit' }, 'Barème : une faute d’orthographe = 1 point en moins ; une faute sur un mot à apprendre ou sur la notion étudiée = 2 points en moins (sur 20).'));
  function complet() {
    return h('div', {}, h('h2', {}, 'Cahier de dictées — ' + niv + (ens ? ' (enseignant)' : ' (élève)')), ens ? '' : h('p', {}, 'Nom et prénoms : ______________________________   Classe : ________   Date : ____________'), ...DICTEES[niv].map(carte)).outerHTML;
  }
  const telecharger = () => (window.DocExport ? window.DocExport.choisir('Cahier de dictées ' + niv + (ens ? ' enseignant' : ' eleve'), complet()) : window.print());
  function montrer() {
    const L = DICTEES[niv]; if (n >= L.length) n = 0;
    const d = L[n];
    barre.replaceChildren(
      ...Object.keys(DICTEES).map(k => bt(k, niv === k, () => { niv = k; n = 0; montrer(); })),
      bt('Cahier de l’élève', !ens, () => { ens = false; montrer(); }), bt('Cahier de l’enseignant (corrigés)', ens, () => { ens = true; montrer(); }),
      bt(' Télécharger PDF / Word', false, telecharger), bt(' Imprimer', false, () => window.print()));
    const sel = h('select', { onchange: e => { n = +e.target.value; montrer(); } }, ...L.map((x, i) => h('option', { value: i, selected: i === n }, (i + 1) + '. ' + x.titre)));
    zone.replaceChildren(
      h('div', { class: 'tbl-tools' }, sel, h('button', { class: 'btn', type: 'button', onclick: () => { n = (n + L.length - 1) % L.length; montrer(); } }, '←'), h('button', { class: 'btn', type: 'button', onclick: () => { n = (n + 1) % L.length; montrer(); } }, '→')),
      carte(d));
  }
  ctx.el.append(barre, zone);
  montrer();
}
