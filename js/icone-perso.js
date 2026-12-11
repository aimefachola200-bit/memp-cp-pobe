/* République du Bénin — MEMP — Icône personnalisable de l'application (Conseiller Pédagogique de chaque circonscription / zone).
   Chaque CP choisit la couleur, le sigle (ex. CP3) et la mention (nom de sa circonscription) de SON icône : l'icône de l'onglet, l'icône
   Apple et le manifeste de l'application sont régénérés sur l'appareil (aucune donnée n'est envoyée).   Conception : Maître Aimé FACHOLA */
(function (global) {
  'use strict';
  if (global.IconePerso) return;
  var CLE = 'icone-app:', COULEURS = ['#0b5d3b', '#1d3b8b', '#6a1b9a', '#b4530a', '#a31621', '#00695c', '#37474f', '#795548'];
  var lire = function (c) { try { return JSON.parse(localStorage.getItem(CLE + c) || 'null'); } catch (e) { return null; } };
  var ecrire = function (c, v) { try { if (v) localStorage.setItem(CLE + c, JSON.stringify(v)); else localStorage.removeItem(CLE + c); } catch (e) { /* stockage indisponible */ } };

  /** Dessine l'icône (taille px) : carré arrondi (ou plein pour « maskable »), bandeau tricolore, sigle, mention */
  function dessiner(cfg, taille, plein) {
    var c = document.createElement('canvas'); c.width = c.height = taille; var g = c.getContext('2d'), S = taille, k = plein ? 0.68 : 1, o = plein ? (1 - k) / 2 * S : 0;
    var X = function (v) { return o + v / 1024 * S * k; };
    g.fillStyle = cfg.couleur;
    if (plein) g.fillRect(0, 0, S, S); else { var r = 190 / 1024 * S, a = 20 / 1024 * S, b = S - a; g.beginPath(); g.moveTo(a + r, a); g.arcTo(b, a, b, b, r); g.arcTo(b, b, a, b, r); g.arcTo(a, b, a, a, r); g.arcTo(a, a, b, a, r); g.closePath(); g.fill(); }
    ['#008751', '#FCD116', '#E8112D'].forEach(function (col, i) { g.fillStyle = col; g.fillRect(X(250 + i * 174.7), X(170), 174.7 / 1024 * S * k + 1, 45 / 1024 * S * k); });
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
    var taillePolice = 430, t = (cfg.sigle || 'CP').toUpperCase();
    do { g.font = 'bold ' + (taillePolice / 1024 * S * k) + 'px "Times New Roman",Times,serif'; taillePolice -= 8; } while (g.measureText(t).width > 700 / 1024 * S * k && taillePolice > 60);
    g.fillText(t, X(512), X(600));
    var pw = 604, ph = 160; g.fillStyle = '#fff'; var px = X(210), py = X(690), w = pw / 1024 * S * k, hh = ph / 1024 * S * k, rr = hh / 2;
    g.beginPath(); g.moveTo(px + rr, py); g.arcTo(px + w, py, px + w, py + hh, rr); g.arcTo(px + w, py + hh, px, py + hh, rr); g.arcTo(px, py + hh, px, py, rr); g.arcTo(px, py, px + w, py, rr); g.closePath(); g.fill();
    g.fillStyle = cfg.couleur; var m = (cfg.mention || 'BÉNIN').toUpperCase(), tp = 110;
    do { g.font = 'bold ' + (tp / 1024 * S * k) + 'px "Times New Roman",Times,serif'; tp -= 6; } while (g.measureText(m).width > 520 / 1024 * S * k && tp > 30);
    g.fillText(m, X(512), X(800));
    return c;
  }
  var url = function (cfg, n, plein) { return dessiner(cfg, n, plein).toDataURL('image/png'); };

  var manifesteOrigine = null, blobUrl = null;
  function lien(rel, sizes) {
    var s = 'link[rel="' + rel + '"]' + (sizes ? '[sizes="' + sizes + '"]' : ''), l = document.head.querySelector(s);
    if (!l) { l = document.createElement('link'); l.rel = rel; if (sizes) l.sizes = sizes; document.head.appendChild(l); }
    return l;
  }
  /** Applique la configuration à la page : icônes d'onglet, icône Apple et manifeste (utilisé à l'installation de l'application) */
  function appliquer(cfg) {
    if (!cfg || !cfg.couleur) return;
    try {
      var l32 = lien('icon', '32x32'); l32.type = 'image/png'; l32.href = url(cfg, 32);
      var l48 = lien('icon', '48x48'); l48.type = 'image/png'; l48.href = url(cfg, 48);
      lien('apple-touch-icon').href = url(cfg, 180);
      var m = document.head.querySelector('link[rel="manifest"]'); if (!m) return;
      if (!manifesteOrigine) manifesteOrigine = m.href;
      fetch(manifesteOrigine).then(function (r) { return r.json(); }).then(function (j) {
        var base = new URL(manifesteOrigine);
        ['start_url', 'scope', 'id'].forEach(function (k) { if (j[k]) j[k] = new URL(j[k], base).href; });
        (j.shortcuts || []).forEach(function (s) { if (s.url) s.url = new URL(s.url, base).href; delete s.icons; });
        j.icons = [{ src: url(cfg, 192), sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: url(cfg, 512), sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: url(cfg, 512, true), sizes: '512x512', type: 'image/png', purpose: 'maskable' }];
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        blobUrl = URL.createObjectURL(new Blob([JSON.stringify(j)], { type: 'application/manifest+json' })); m.href = blobUrl;
      }).catch(function () { /* hors ligne : on garde le manifeste d'origine */ });
    } catch (e) { /* canevas indisponible */ }
  }
  function defauts(ctx) {
    ctx = ctx || {}; var num = ctx.numZone ? String(+ctx.numZone) : '', nom = String(ctx.nomCs || '').replace(/^(CS|CIRCONSCRIPTION SCOLAIRE)\s+/i, '').trim();
    return { couleur: COULEURS[0], sigle: 'CP' + num, mention: (nom || 'BÉNIN').slice(0, 12) };
  }
  /** Boîte de choix : aperçu en direct, 8 couleurs, sigle (4 signes), mention (12 signes) */
  function ouvrir(ctx) {
    var cle = (ctx && ctx.cle) || 'defaut', cfg = Object.assign(defauts(ctx), lire(cle) || {});
    var ov = document.createElement('div'); ov.className = 'overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    var fermer = function () { ov.remove(); };
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) fermer(); });
    var box = document.createElement('div'); box.className = 'dialog';
    box.innerHTML = '<div class="dialog-head"><h3>Icône de mon application</h3><button class="icon-btn" title="Fermer" type="button">✕</button></div>' +
      '<div class="dialog-body"><p class="notes">Choisissez la couleur, le sigle et la mention de votre icône (par exemple celle de votre circonscription et de votre zone). Elle apparaît dans l’onglet du navigateur et sur l’écran d’accueil lors de l’installation de l’application : si l’application est déjà installée, désinstallez-la puis réinstallez-la pour voir la nouvelle icône sur l’écran d’accueil.</p>' +
      '<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><canvas width="128" height="128" style="width:128px;height:128px" aria-label="Aperçu de l’icône"></canvas><div style="flex:1;min-width:200px">' +
      '<label>Sigle (4 signes max.)<br><input class="input" data-k="sigle" maxlength="4" style="width:100%"></label><br><br>' +
      '<label>Mention (12 signes max.)<br><input class="input" data-k="mention" maxlength="12" style="width:100%"></label></div></div>' +
      '<p style="margin:12px 0 4px"><b>Couleur</b></p><div data-c style="display:flex;gap:8px;flex-wrap:wrap"></div></div>' +
      '<div class="dialog-foot"><button class="btn" type="button" data-a="def">Icône par défaut</button><button class="btn" type="button" data-a="non">Annuler</button><button class="btn primary" type="button" data-a="ok">Appliquer</button></div>';
    ov.appendChild(box); document.body.appendChild(ov);
    var cv = box.querySelector('canvas'), refaire = function () { var g = cv.getContext('2d'); g.clearRect(0, 0, 128, 128); g.drawImage(dessiner(cfg, 128), 0, 0); };
    ['sigle', 'mention'].forEach(function (k) { var i = box.querySelector('[data-k="' + k + '"]'); i.value = cfg[k]; i.addEventListener('input', function () { cfg[k] = i.value; refaire(); }); });
    var zc = box.querySelector('[data-c]');
    COULEURS.forEach(function (col) { var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Couleur ' + col); b.style.cssText = 'width:36px;height:36px;border-radius:50%;border:3px solid transparent;cursor:pointer;background:' + col; b.addEventListener('click', function () { cfg.couleur = col; [].forEach.call(zc.children, function (x) { x.style.borderColor = 'transparent'; }); b.style.borderColor = '#000'; refaire(); }); if (col === cfg.couleur) b.style.borderColor = '#000'; zc.appendChild(b); });
    refaire();
    box.querySelector('.icon-btn').addEventListener('click', fermer);
    box.querySelector('[data-a="non"]').addEventListener('click', fermer);
    box.querySelector('[data-a="def"]').addEventListener('click', function () { ecrire(cle, null); ecrire('derniere', null); fermer(); global.location.reload(); });
    box.querySelector('[data-a="ok"]').addEventListener('click', function () { ecrire(cle, cfg); ecrire('derniere', cfg); appliquer(cfg); fermer(); });
  }
  /** À la connexion d'un CP : applique SON icône (clé = code CP ou nom d'utilisateur) */
  function pour(cle) { var c = lire(cle); if (c) { ecrire('derniere', c); appliquer(c); } }
  global.IconePerso = { ouvrir: ouvrir, appliquer: appliquer, pour: pour, dessiner: dessiner, defauts: defauts };
  var d = lire('derniere'); if (d) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { appliquer(d); }); else appliquer(d); }
})(window);
