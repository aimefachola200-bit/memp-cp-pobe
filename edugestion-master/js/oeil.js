/* République du Bénin — MEMP — Voyant (œil) « afficher / masquer le mot de passe » sur tous les champs de mot de passe.
   Un appui sur l'œil montre le mot de passe saisi, un second appui le masque de nouveau. Aucune dépendance ; fonctionne aussi
   pour les fenêtres ouvertes plus tard (changement de mot de passe, création de compte…).   Conception : Maître Aimé FACHOLA */
(function () {
  'use strict';
  if (window.__oeilMdp) return; window.__oeilMdp = true;
  var OUVERT = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var FERME = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2"/><path d="M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  var st = document.createElement('style');
  st.textContent = '.mdp-boite{position:relative;display:block;width:100%;font:inherit;color:inherit}.mdp-boite>input{width:100%;box-sizing:border-box;padding-right:46px!important}'
    + '.mdp-oeil{position:absolute;top:50%;right:4px;transform:translateY(-50%);width:40px;height:40px;display:flex;align-items:center;justify-content:center;border:0;background:transparent;color:#667085;border-radius:8px;cursor:pointer;padding:0}'
    + '.mdp-oeil:hover,.mdp-oeil:focus-visible{color:#006633;background:rgba(0,102,51,.1);outline:none}.mdp-oeil[aria-pressed="true"]{color:#006633}';
  (document.head || document.documentElement).appendChild(st);
  function ajouter(input) {
    if (input.dataset.oeil || !input.parentNode) return;
    input.dataset.oeil = '1';
    var boite = document.createElement('span'); boite.className = 'mdp-boite';
    input.parentNode.insertBefore(boite, input); boite.appendChild(input);
    var b = document.createElement('button'); b.type = 'button'; b.className = 'mdp-oeil'; b.tabIndex = 0;
    function maj() {
      var visible = input.type === 'text';
      b.innerHTML = visible ? FERME : OUVERT;
      b.setAttribute('aria-label', visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
      b.title = b.getAttribute('aria-label'); b.setAttribute('aria-pressed', String(visible));
    }
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); input.type = input.type === 'password' ? 'text' : 'password'; maj(); input.focus(); });
    boite.appendChild(b); maj();
  }
  function partout(racine) {
    if (racine.matches && racine.matches('input[type=password]')) ajouter(racine);
    if (racine.querySelectorAll) Array.prototype.forEach.call(racine.querySelectorAll('input[type=password]'), ajouter);
  }
  new MutationObserver(function (muts) { muts.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) partout(n); }); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { partout(document); }); else partout(document);
})();
