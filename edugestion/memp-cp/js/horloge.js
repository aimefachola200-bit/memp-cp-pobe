/* 3106 : date et heure en haut de l'application (heure de l'appareil, mise a jour chaque seconde). */
(function () {
  var J = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  var M = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  function d2(n) { return (n < 10 ? "0" : "") + n; }
  function maintenant() {
    var d = new Date();
    return { date: J[d.getDay()] + " " + d.getDate() + " " + M[d.getMonth()] + " " + d.getFullYear(),
             heure: d2(d.getHours()) + ":" + d2(d.getMinutes()) + ":" + d2(d.getSeconds()) };
  }
  function style() {
    if (document.getElementById("horloge-style")) return;
    var s = document.createElement("style"); s.id = "horloge-style";
    s.textContent = ".bh-horloge{display:inline-flex;flex-direction:column;align-items:flex-end;line-height:1.15;font-size:12px;white-space:nowrap;margin-left:auto;padding-left:10px;font-variant-numeric:tabular-nums}" +
      ".bh-horloge b{font-size:15px;font-weight:700;letter-spacing:.02em}" +
      "@media(max-width:600px){.bh-horloge{font-size:10px}.bh-horloge b{font-size:13px}}@media print{.bh-horloge{display:none!important}}";
    document.head.appendChild(s);
  }
  function cible() {
    return document.querySelector(".topbar") || document.querySelector("header.barre-haut .bh-droite") || document.querySelector("header.barre-haut") || document.querySelector("body > header") || document.querySelector("header");
  }
  function tic() {
    var t = maintenant();
    var vieux = document.getElementById("currentDate");      // Mon ecole / CS Pobe : la date existe deja, on y ajoute l'heure
    if (vieux) { vieux.textContent = t.date + " · " + t.heure; return; }
    var c = cible();
    if (!c) return;
    var h = c.querySelector(".bh-horloge");
    if (!h) {
      style();
      h = document.createElement("div"); h.className = "bh-horloge"; h.setAttribute("aria-label", "Date et heure");
      h.innerHTML = "<b></b><span></span>";
      c.appendChild(h);
    }
    h.firstChild.textContent = t.heure; h.lastChild.textContent = t.date;
  }
  function demarrer() { tic(); setInterval(tic, 1000); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else demarrer();
})();
