// LED sayaç (LedCounter.astro). Kök öğe [data-led-counter]; içindeki tuvalin data-text'ini sürer.
//
//   data-to        hedef değer                    data-from     başlangıç (0)
//   data-suffix    rakamdan sonra ("+")           data-mode     view | scroll | manual
//   data-duration  sayma süresi, sn               data-ease     out (yavaşlayarak) | linear
//   data-until     ortak tavan: birden çok sayaç aynı hızda saysın diye saat `until` değerine kadar işler,
//                  ekranda min(saat, to) görünür (119'a sayan ekranın yanında 90'da duran ekran); ekran
//                  `until` değerinin basamak sayısı kadar geniş açılır (iki sayaç aynı genişlikte durur)
//   data-status="auto"  gövdenin durum ışığı: görünene dek kapalı, sayarken yanıp söner, bitince yanar ve
//                  cihaz "canlı" parıltısını alır
//
// Kipler: `view` ilk kez görününce sayar; `scroll` cihaz görünüm alanında ilerledikçe sayar (alt kenardan
// girerken başlangıç, ekranın ortasına varınca hedef); `manual` kendiliğinden saymaz.
// Dışarıdan sürme: kökte data-value="37" yazılırsa kendi sayımı durur, o değer gösterilir.
// Hedefe varınca kökte data-done belirir ve `led:done` olayı yayılır. Hareket azaltmada doğrudan hedef görünür.
// Cihaza tıklanınca / dokununca sayaç baştan sayar (aynı `until` tavanını paylaşan sayaçlar birlikte); dışarıdan
// sürülen (data-value) sayaç ve hareket azaltılmış kip tıklamaya tepki vermez.
import { COUNT, REDUCED_QUERY } from './constants';
import { clamp } from './effects';

const reduced = matchMedia(REDUCED_QUERY);
// Yavaşlayarak sayma: son rakamlar tek tek seçilsin diye dördüncü dereceden.
const easeOut = (t: number) => 1 - (1 - t) ** 4;
const linear = (t: number) => t;
const mounted = new Map<HTMLElement, () => void>();
/** Ortak tavanlı sayaçların yeniden sayma işlevleri (tavan değeri → işlevler): biri tıklanınca hepsi baştan sayar. */
const paced = new Map<string, Set<() => void>>();

function mount(root: HTMLElement): () => void {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas[data-led]');
  const panel = root.querySelector<HTMLElement>('[data-led-panel]');
  const spoken = root.querySelector<HTMLElement>('[data-led-spoken]');
  if (!canvas) return () => {};

  const d = root.dataset;
  const to = Number(d.to) || 0;
  const from = Number(d.from) || 0;
  const until = d.until === undefined ? to : Number(d.until);
  const suffix = d.suffix ?? '';
  const mode = d.mode ?? 'view';
  const duration = Number(d.duration) || (d.until === undefined ? COUNT.seconds : COUNT.pacedSeconds);
  const curve = d.ease === 'linear' ? linear : easeOut;
  const autoStatus = d.status === 'auto';
  const digits = Math.max(...[from, to, until].map((n) => String(Math.round(n)).length));
  const rising = to >= from;

  let raf = 0;
  let done = false;

  const status = (value: 'off' | 'blink' | 'on') => {
    if (!autoStatus || !panel) return;
    panel.dataset.status = value;
    panel.toggleAttribute('data-live', value === 'on');
  };

  const show = (value: number) => {
    const n = Math.round(value);
    const text = String(n).padStart(digits, ' ') + suffix;
    if (canvas.dataset.text !== text) canvas.dataset.text = text;
    const reached = rising ? n >= to : n <= to;
    if (reached !== done) {
      done = reached;
      root.toggleAttribute('data-done', done);
      if (done) root.dispatchEvent(new CustomEvent('led:done', { bubbles: true, detail: { value: n } }));
    }
  };

  /** Sayım saatinin 0-1 ilerlemesine karşılık gelen değer; hedefi aşmaz. */
  const at = (progress: number) => {
    const clock = from + (until - from) * curve(progress);
    return rising ? Math.min(clock, to) : Math.max(clock, to);
  };

  // view: görününce bir kez say ---------------------------------------------------------------------------
  const run = () => {
    const start = performance.now();
    status('blink');
    const tick = (now: number) => {
      const progress = reduced.matches ? 1 : Math.min(1, (now - start) / 1000 / duration);
      show(at(progress));
      if (done) status('on');
      raf = progress < 1 && !done ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };

  // scroll: cihazın görünüm alanındaki yoluna göre say ----------------------------------------------------
  const measure = () => {
    raf = 0;
    const box = root.getBoundingClientRect();
    const progress = reduced.matches ? 1 : clamp((innerHeight - box.top) / (innerHeight / 2 + box.height / 2));
    show(at(progress));
    status(done ? 'on' : progress > 0 ? 'blink' : 'off');
  };
  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(measure);
  };

  let io: IntersectionObserver | undefined;
  const stopOwn = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    io?.disconnect();
    removeEventListener('scroll', onScroll);
    removeEventListener('resize', onScroll);
  };

  status('off');
  show(from);
  if (mode === 'view') {
    io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io?.disconnect();
      run();
    });
    io.observe(root);
  } else if (mode === 'scroll') {
    io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        addEventListener('scroll', onScroll, { passive: true });
        addEventListener('resize', onScroll, { passive: true });
        onScroll();
      } else {
        removeEventListener('scroll', onScroll);
        removeEventListener('resize', onScroll);
      }
    });
    io.observe(root);
  }

  // Tıklama: baştan say. Kaydırmayla sayan ekran sıradaki kaydırmada yine konumuna döner.
  const recount = () => {
    cancelAnimationFrame(raf);
    show(from);
    run();
  };
  const group = d.until === undefined ? null : (paced.get(d.until) ?? paced.set(d.until, new Set()).get(d.until)!);
  group?.add(recount);
  const onPress = () => {
    if (reduced.matches || root.dataset.value !== undefined) return;
    if (group) group.forEach((fn) => fn());
    else recount();
  };
  root.addEventListener('click', onPress);
  panel?.setAttribute('data-led-press', '');

  // Dışarıdan sürme: data-value yazılınca kendi sayımı bırakır.
  const driven = new MutationObserver(() => {
    if (root.dataset.value === undefined) return;
    stopOwn();
    const value = Number(root.dataset.value) || 0;
    show(value);
    status(done ? 'on' : 'blink');
    if (spoken) spoken.textContent = `${Math.round(value)}${suffix} ${spoken.dataset.label ?? ''}`.trim();
  });
  driven.observe(root, { attributes: true, attributeFilter: ['data-value'] });

  return () => {
    stopOwn();
    driven.disconnect();
    group?.delete(recount);
    root.removeEventListener('click', onPress);
  };
}

/** Sayfadaki sayaçları kurar. Yinelenen çağrı zararsızdır. */
export function mountAll(root: ParentNode = document): void {
  for (const [el, unmount] of mounted)
    if (!el.isConnected) {
      unmount();
      mounted.delete(el);
    }
  for (const el of root.querySelectorAll<HTMLElement>('[data-led-counter]'))
    if (!mounted.has(el)) mounted.set(el, mount(el));
}

mountAll();
document.addEventListener('astro:page-load', () => mountAll());
