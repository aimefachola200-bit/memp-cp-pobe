/* Mise à jour automatique de l'application : vérifie régulièrement qu'une nouvelle version existe, la prend toute seule et
   recharge la page au bon moment (jamais pendant une saisie).   Conception : Maître Aimé FACHOLA */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || window.__majAuto) return;
  window.__majAuto = true;
  var CLE = 'maj-auto:dernier', recharge = false, pret = false;
  function occupe() {
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'button' && a.type !== 'checkbox' && a.value) return true;
    return !!document.querySelector('.overlay, .modal.show, dialog[open], [role="dialog"]');
  }
  function bandeau() {
    if (document.getElementById('maj-auto-bandeau')) return;
    var b = document.createElement('div'); b.id = 'maj-auto-bandeau'; b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:100000;background:#1F4E79;color:#fff;padding:10px 14px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.35);display:flex;gap:10px;align-items:center;justify-content:space-between;font:14px system-ui,sans-serif';
    b.innerHTML = '<span>Une nouvelle version est prête.</span><button type="button" style="border:0;border-radius:6px;padding:7px 12px;background:#fff;color:#1F4E79;font-weight:600;cursor:pointer">Actualiser maintenant</button>';
    b.querySelector('button').onclick = function () { recharge = true; location.reload(); };
    document.body.appendChild(b);
  }
  function recharger() {
    if (recharge) return;
    var t = 0; try { t = +sessionStorage.getItem(CLE) || 0; } catch (e) { /* stockage indisponible */ }
    if (Date.now() - t < 60000) return;                    // jamais deux rechargements en moins d'une minute
    if (occupe()) { bandeau(); return; }                   // saisie en cours : on propose, sans rien perdre
    recharge = true; try { sessionStorage.setItem(CLE, String(Date.now())); } catch (e) { /* ignoré */ }
    location.reload();
  }
  var avait = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () { if (avait) recharger(); avait = true; });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && pret) recharger(); });
  navigator.serviceWorker.getRegistration().then(function (reg) {
    if (!reg) return;
    function verifier() { try { reg.update(); } catch (e) { /* hors ligne */ } }
    function prendre(sw) { if (sw && navigator.serviceWorker.controller) sw.postMessage('SKIP_WAITING'); }
    prendre(reg.waiting);
    reg.addEventListener('updatefound', function () {
      var n = reg.installing; if (!n) return;
      n.addEventListener('statechange', function () { if (n.state === 'installed') prendre(n); });
    });
    verifier(); pret = true;
    setInterval(verifier, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) verifier(); });
    window.addEventListener('online', verifier);
  }).catch(function () { /* ignoré */ });
})();
