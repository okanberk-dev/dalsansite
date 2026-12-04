/* Betik çalışıyor: <html class="js">. Satır içi betik yok (CSP script-src self); <head>da ilk yüklenir.
   Açılış yükleyicisi (Loader.astro) bu sekmede bir kez tam oynar; sonraki yüklemelerde kısa sürümü çizilir
   (sınıf ilk boyamadan önce yazılır, yükleyici yarıda hızlanmaz). */
document.documentElement.classList.add("js");
try {
  if (sessionStorage.getItem("acilis") === "1") document.documentElement.classList.add("acilis-tekrar");
} catch (e) {
  /* depolama kapalı: her yüklemede tam sürüm */
}
