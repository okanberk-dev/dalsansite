// Fiş yuvası (LedPanel.astro, `paper`): gövdeye tıklanınca / dokununca yuvadaki fiş ucu biraz daha çıkar, kopup
// düşerken söner ve yuvadan yeni uç gelir. Hareketin kendisi CSS'tedir (.led-paper[data-feed]); bu betik yalnız
// canlandırmayı baştan başlatır. Tek dinleyici bütün sayfaya yeter; hareket azaltmada CSS canlandırmayı kapatır.
document.addEventListener('click', (event) => {
  const paper = (event.target as Element | null)?.closest?.('[data-led-panel]')?.querySelector<HTMLElement>('.led-paper');
  if (!paper) return;
  paper.removeAttribute('data-feed');
  // Yeniden akış: aynı canlandırma art arda tıklamada da baştan oynar.
  void paper.offsetWidth;
  paper.setAttribute('data-feed', '');
});
