// Açılış yükleyicisini kaldırır (Loader.astro). Yazı tipleri ve sayfa (görseller, betikler) yüklenince ya da en çok
// 2,6 sn sonra; sekmedeki ilk açılışta en az 1,3 sn, sonrakilerde 0,45 sn görünür (LED işaret yanmayı bitirsin, yükleyici
// bir an yanıp sönmesin). <html> `is-loaded` alır: CSS soldurur, açılış sahnesinin saati işler (opening/live.ts).
const el = document.querySelector<HTMLElement>('[data-loader]');
if (el) {
  const html = document.documentElement;
  const again = html.classList.contains('acilis-tekrar');
  const least = again ? 450 : 1300;
  const loaded = new Promise<void>((done) => {
    if (document.readyState === 'complete') done();
    else addEventListener('load', () => done(), { once: true });
  });
  const fonts = document.fonts ? document.fonts.ready.then(() => undefined) : Promise.resolve();
  const cap = new Promise<void>((done) => setTimeout(done, 2600));
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    html.classList.add('is-loaded');
    try {
      sessionStorage.setItem('acilis', '1');
    } catch {
      /* depolama kapalı */
    }
    // Solma bitince öğe kaldırılır (geçiş olayı gelmezse 1 sn sonra).
    const remove = () => el.remove();
    el.addEventListener('transitionend', (e) => e.target === el && e.propertyName === 'opacity' && remove());
    setTimeout(remove, 1000);
  };
  Promise.race([Promise.all([loaded, fonts]), cap]).then(() => {
    setTimeout(finish, Math.max(0, least - performance.now()));
  });
  // Geri / ileri önbelleğinden dönüşte yükleyici yeniden görünmez.
  addEventListener('pageshow', (e) => e.persisted && finish());
}
