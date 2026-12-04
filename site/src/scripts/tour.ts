// Tıklanabilir ürün turu (components/shots/DeviceTour.astro). Her cihazın kendi geçerli ekranı vardır; ekrandaki
// noktaya ya da listedeki ekrana dokununca o ekrana geçilir, açıklama son dokunulan cihazınkini gösterir.
// Görselleri tembel yüklenir; tur görünüme girince (ve sekme değişince) görünen cihazın bütün ekranları önden indirilir,
// geçişte boş kare kalmasın. "Büyüt" geçerli ekranın büyük dosyasını pencerede açar.
for (const root of document.querySelectorAll<HTMLElement>('[data-tour]')) {
  if (root.dataset.tourReady) continue;
  root.dataset.tourReady = '1';
  const devs = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>('[data-dev]').forEach((d) => devs.set(d.dataset.dev!, d));
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-tab]')];
  const cap = {
    dev: root.querySelector<HTMLElement>('[data-cap-dev]')!,
    name: root.querySelector<HTMLElement>('[data-cap-name]')!,
    title: root.querySelector<HTMLElement>('[data-cap-title]')!,
    body: root.querySelector<HTMLElement>('[data-cap-body]')!,
    href: root.querySelector<HTMLAnchorElement>('[data-cap-href]')!,
  };
  const tabName = (key: string) => tabs.find((t) => t.dataset.tab === key)?.textContent?.trim() ?? '';
  let last = tabs[0]?.dataset.tab ?? 'pano';
  const wide = matchMedia('(min-width: 992px)');

  const active = (key: string) => devs.get(key)?.querySelector<HTMLElement>('.scr[data-active]');
  const caption = (key: string) => {
    const s = active(key);
    if (!s) return;
    last = key;
    cap.dev.textContent = tabName(key);
    cap.name.textContent = s.dataset.name ?? '';
    cap.title.textContent = s.dataset.title ?? '';
    cap.body.textContent = s.dataset.body ?? '';
    if (s.dataset.href) cap.href.href = s.dataset.href;
  };
  const warm = (key: string) => devs.get(key)?.querySelectorAll<HTMLImageElement>('img').forEach((img) => { img.loading = 'eager'; });

  const go = (key: string, step: string) => {
    const dev = devs.get(key);
    if (!dev) return;
    for (const s of dev.querySelectorAll<HTMLElement>('.scr')) {
      const on = s.dataset.step === step;
      s.toggleAttribute('data-active', on);
      if (on) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
      s.querySelectorAll<HTMLButtonElement>('.spot').forEach((b) => (on ? b.removeAttribute('tabindex') : b.setAttribute('tabindex', '-1')));
    }
    // Ara durumda (açılan pencere) üst ekranın düğmesi seçili kalır.
    const parent = dev.querySelector<HTMLElement>(`.scr[data-step="${step}"]`)?.dataset.parent;
    root.querySelectorAll<HTMLButtonElement>(`[data-list="${key}"] [data-go]`).forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.go === step || c.dataset.go === parent)));
    caption(key);
  };

  const view = (key: string) => {
    root.dataset.view = key;
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === key)));
    warm(key);
    if (key === 'pano' && wide.matches) warm('telefon');
    caption(key);
  };

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => view(t.dataset.tab!));
    t.addEventListener('keydown', (e) => {
      const visible = tabs.filter((x) => x.offsetParent);
      const j = visible.indexOf(t);
      const next = e.key === 'ArrowRight' ? visible[(j + 1) % visible.length] : e.key === 'ArrowLeft' ? visible[(j - 1 + visible.length) % visible.length] : null;
      if (next) { e.preventDefault(); next.focus(); view(next.dataset.tab!); }
    });
    if (i === 0) t.tabIndex = 0;
  });
  // Geniş ekranda "Garson telefonu" sekmesi gizlidir; o görünümdeyken genişlerse kasa görünümüne dönülür.
  wide.addEventListener('change', () => { if (wide.matches && root.dataset.view === 'telefon') view('pano'); });

  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const spot = target.closest<HTMLButtonElement>('.spot');
    if (spot) {
      const key = spot.closest<HTMLElement>('[data-dev]')!.dataset.dev!;
      go(key, spot.dataset.to!);
      return;
    }
    const chip = target.closest<HTMLButtonElement>('[data-go]');
    if (chip) go(chip.closest<HTMLElement>('[data-list]')!.dataset.list!, chip.dataset.go!);
  });
  // Cihaza dokunulunca açıklama o cihaza geçer (telefon ve bilgisayar yan yanayken).
  devs.forEach((d, key) => d.addEventListener('pointerdown', () => { if (last !== key) caption(key); }));

  // Büyüt
  const dialog = root.querySelector<HTMLDialogElement>('[data-zoom-dialog]');
  const zoomImg = root.querySelector<HTMLImageElement>('[data-zoom-img]');
  const zoomTitle = root.querySelector<HTMLElement>('[data-zoom-title]');
  root.querySelector('[data-zoom]')?.addEventListener('click', () => {
    const s = active(last);
    if (!dialog || !zoomImg || !s) return;
    zoomImg.removeAttribute('width');
    zoomImg.removeAttribute('height');
    zoomImg.src = s.dataset.full ?? '';
    zoomImg.alt = s.querySelector('img')?.alt ?? '';
    if (zoomTitle) zoomTitle.textContent = `${tabName(last)} · ${s.dataset.name ?? ''}`;
    dialog.classList.toggle('is-phone', devs.get(last)?.classList.contains('dev-phone') ?? false);
    dialog.showModal();
  });
  dialog?.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      view(root.dataset.view ?? last);
      io.disconnect();
    }, { rootMargin: '400px 0px' });
    io.observe(root);
  }
}
