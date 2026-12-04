/* Yumuşak Kit davranışları (pano.css 13-21. bölümler). tema.js gibi <head>'de,
   defer'siz yüklenir: <html> öznitelikleri sayfa çizilmeden yazılır, yanıp
   sönme olmaz.

   Yazdıkları (<html>):
     data-ortam="masaustu"   Tauri / Electron / kurulu uygulama (PWA) penceresi
     data-kenar="genis|dar"  kenar menüsü (seçim bu cihazda saklanır,
                             localStorage "kenar"; seçim yoksa masaüstü
                             uygulamada 1440 px ve üstü pencerede geniş)
   Kit pano.html'de data-kit="yumusak" ile açıktır; "kapali" yazılırsa bütün kit
   kuralları devre dışı kalır (renk ve yazı tipi aynı kalır).

   Kısayol: Ctrl+B (Mac'te Cmd+B) kenar menüsünü genişletir / daraltır.
   window.panoKit.kenar("genis" | "dar" | "degistir") aynı işi kodla yapar.

   Konum ve oranlar satır içi stille verilemez (CSP style-src 'self'): bu betik
   data-guven, data-kutu ve data-konum özniteliklerini CSSOM ile CSS değişkenine
   çevirir; sonradan eklenen öğeleri de izler.
     data-guven="92"          -> --guven: 92        (güven ölçeri)
     data-kutu="x,y,en,boy"   -> --x --y --en --boy (tespit kutusu, yüzde)
     data-konum="34.5"        -> --konum: 34.5      (zaman şeridi işareti) */
"use strict";

(function () {
  const kok = document.documentElement;
  const ANAHTAR = "kenar";

  // ---- Ortam: masaüstü uygulama mı?
  function masaustuMu() {
    try {
      if (window.__TAURI__ || window.__TAURI_INTERNALS__) return true;
      if (/\bElectron\//.test(navigator.userAgent)) return true;
      if (window.matchMedia) {
        if (window.matchMedia("(display-mode: standalone)").matches) return true;
        if (window.matchMedia("(display-mode: window-controls-overlay)").matches) return true;
      }
    } catch (e) {
      /* sessiz */
    }
    return false;
  }
  if (masaustuMu()) kok.setAttribute("data-ortam", "masaustu");

  // ---- Kenar menüsü: dar (panonun rayı) ya da geniş (simge solda, ad sağda)
  let bellek = null; // depolama yazılamazsa seçim bu sayfada burada durur
  function okunan() {
    if (bellek) return bellek;
    try {
      const d = window.localStorage.getItem(ANAHTAR);
      return d === "genis" || d === "dar" ? d : null;
    } catch (e) {
      return null;
    }
  }
  function uygula() {
    const secim = okunan();
    const genis = secim
      ? secim === "genis"
      : kok.getAttribute("data-ortam") === "masaustu" && window.innerWidth >= 1440;
    kok.setAttribute("data-kenar", genis ? "genis" : "dar");
  }
  function kenar(deger) {
    const simdiki = kok.getAttribute("data-kenar") === "genis" ? "genis" : "dar";
    const yeni =
      deger === "degistir" ? (simdiki === "genis" ? "dar" : "genis") : deger === "genis" ? "genis" : "dar";
    bellek = null;
    try {
      window.localStorage.setItem(ANAHTAR, yeni);
    } catch (e) {
      bellek = yeni;
    }
    uygula();
    return yeni;
  }
  uygula();

  document.addEventListener("keydown", function (olay) {
    if (!(olay.ctrlKey || olay.metaKey) || olay.altKey || olay.shiftKey) return;
    if (olay.key !== "b" && olay.key !== "B") return;
    const hedef = olay.target;
    if (hedef && (hedef.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(hedef.tagName))) return;
    // Geniş menü yalnız 1024 px ve üstünde var: daha darda kısayol tercihi
    // sessizce çevirmesin, tarayıcının kendi Ctrl+B'si de çalışsın
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    olay.preventDefault();
    const yeni = kenar("degistir");
    // Ekran okuyucuya duyur (pano.html #duyuru, role="status")
    const duyuru = document.getElementById("duyuru");
    if (duyuru) duyuru.textContent = yeni === "genis" ? "Geniş menü" : "Dar menü";
  });
  // Başka sekmede değişince bu sekme de değişir
  window.addEventListener("storage", function (olay) {
    if (olay.key === ANAHTAR || olay.key === null) uygula();
  });

  // ---- Konum ve oran değişkenleri
  function sayi(deger) {
    const n = parseFloat(deger);
    return isFinite(n) ? n : 0;
  }
  function degiskenleriYaz(el) {
    const d = el.dataset;
    if (d.guven !== undefined) el.style.setProperty("--guven", String(sayi(d.guven)));
    if (d.konum !== undefined) el.style.setProperty("--konum", String(sayi(d.konum)));
    if (d.kutu !== undefined) {
      const p = d.kutu.split(",").map(sayi);
      el.style.setProperty("--x", String(p[0] || 0));
      el.style.setProperty("--y", String(p[1] || 0));
      el.style.setProperty("--en", String(p[2] || 0));
      el.style.setProperty("--boy", String(p[3] || 0));
    }
  }
  const SECICI = "[data-guven],[data-kutu],[data-konum]";
  function tara(kap) {
    if (!kap || !kap.querySelectorAll) return;
    if (kap.matches && kap.matches(SECICI)) degiskenleriYaz(kap);
    const ogeler = kap.querySelectorAll(SECICI);
    for (let i = 0; i < ogeler.length; i++) degiskenleriYaz(ogeler[i]);
  }
  function izle() {
    tara(document.body);
    if (!window.MutationObserver) return;
    new MutationObserver(function (degisiklikler) {
      for (let i = 0; i < degisiklikler.length; i++) {
        const d = degisiklikler[i];
        if (d.type === "attributes") degiskenleriYaz(d.target);
        else for (let j = 0; j < d.addedNodes.length; j++) tara(d.addedNodes[j]);
      }
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-guven", "data-kutu", "data-konum"],
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", izle);
  else izle();

  // Yakalama flaşı: panoKit.flas(hedef) -> görüntüde 480 ms beyaz parlama
  function flas(hedef) {
    if (!hedef) return;
    hedef.classList.remove("kit-flas");
    void hedef.offsetWidth; // animasyonu baştan başlat
    hedef.classList.add("kit-flas");
    setTimeout(function () {
      hedef.classList.remove("kit-flas");
    }, 520);
  }

  window.panoKit = { kenar: kenar, flas: flas, yaz: degiskenleriYaz };
})();
