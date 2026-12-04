// Sayfa genelindeki küçük davranışlar (Base.astro yükler). Hepsi süs: betik yoksa içerik eksiksiz görünür.
//   1. Belirme: .reveal görünüme girince .is-revealed alır (bir kez; alt kenardan %10 içeride).
//   2. Üst çubuk: aşağı kaydırınca çekilir (.is-scrolled-away); tepede (ilk %30), yukarı kaydırınca 2,6 sn ve
//      fare üst 110 px'teyken görünür. Altından gece bölümü geçerken .theme-dark alır (açık renk yazı).
//      Mobil menü açıkken (dock.ts → `dock:menu`) çubuk görünür ve gece zeminlidir.
//   3. Nokta parıltısı: imleci izleyen 400 px'lik parıltı. Açık zeminde sabit .dot-glow katmanı, gece bölümlerde
//      bölümün kendi ::before katmanı yanar (--glow-x/--glow-y, data-glow). Bölümlerin nokta ızgarası sayfa
//      ızgarasıyla aynı hizada dursun diye her bölüme belge içindeki konumu yazılır (--room-x/--room-y).
//   4. Alt bilgi: dar ekranda bağlantı grupları başlığındaki düğmeyle açılır.
// Açılış yükleyicisini loader.ts kaldırır (ilk iş olarak yüklenir).
import './loader';
import { presence } from './presence';

const DARK_ROOMS = 'main .theme-dark, footer.theme-dark';

// 1. Belirme -----------------------------------------------------------------------------------------------
{
  const els = document.querySelectorAll<HTMLElement>('.reveal:not(.is-revealed)');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-revealed'));
  } else if (els.length) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-revealed');
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    els.forEach((el) => io.observe(el));
  }
}

// 2. Üst çubuk ---------------------------------------------------------------------------------------------
{
  const header = document.querySelector<HTMLElement>('[data-header]');
  if (header) {
    let shown = true;
    let overDark = header.classList.contains('theme-dark');
    let menuOpen = false;
    const render = () => {
      header.classList.toggle('is-scrolled-away', !(shown || menuOpen));
      header.classList.toggle('theme-dark', overDark || menuOpen);
      header.classList.toggle('is-menu-open', menuOpen);
    };
    presence(
      (_x, y) => y < 110,
      () => scrollY < innerHeight * 0.3,
      (v) => {
        shown = v;
        render();
      },
    );
    document.addEventListener('dock:menu', (e) => {
      menuOpen = !!(e as CustomEvent<{ open: boolean }>).detail?.open;
      render();
    });
    // Görünümün üst %5'lik şeridine değen bir gece bölümü varsa çubuk açık renk yazıya geçer. Bir bölüm çalışırken
    // açık zemine dönerse (ana sayfa açılışının sonu `.theme-dark` sınıfını bırakır) o sırada gece sayılmaz.
    if ('IntersectionObserver' in window) {
      const touching = new Set<Element>();
      const read = () => {
        overDark = [...touching].some((el) => el.classList.contains('theme-dark'));
        render();
      };
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) touching.add(entry.target);
            else touching.delete(entry.target);
          }
          read();
        },
        { rootMargin: '0px 0px -95% 0px' },
      );
      const tone = 'MutationObserver' in window ? new MutationObserver(read) : null;
      document.querySelectorAll(DARK_ROOMS).forEach((el) => {
        io.observe(el);
        tone?.observe(el, { attributes: true, attributeFilter: ['class'] });
      });
    }
  }
}

// 3. Nokta parıltısı -----------------------------------------------------------------------------------------
if (matchMedia('(prefers-reduced-motion: no-preference) and (pointer: fine)').matches && 'ResizeObserver' in window) {
  const root = getComputedStyle(document.documentElement);
  const pitch = parseFloat(root.getPropertyValue('--dot-pitch')) || 8;
  const half = (parseFloat(root.getPropertyValue('--dot-glow-size')) || 400) / 2;
  const glow = document.createElement('div');
  glow.className = 'dot-glow';
  glow.setAttribute('aria-hidden', 'true');
  document.body.append(glow);

  interface Room { el: HTMLElement; x: number; y: number; w: number; h: number; lit: boolean }
  let rooms: Room[] = [];
  let px = 0;
  let py = 0;
  let inside = false;
  let frame = 0;

  const paint = () => {
    frame = 0;
    // Parıltı nokta ızgarasına oturur: belge koordinatı ızgara aralığına yuvarlanır.
    const x = Math.round((px + scrollX) / pitch) * pitch;
    const y = Math.round((py + scrollY) / pitch) * pitch;
    glow.style.translate = `${x - scrollX - half}px ${y - scrollY - half}px`;
    glow.toggleAttribute('data-glow', inside);
    for (const room of rooms) {
      const lit = inside && x > room.x - half && x < room.x + room.w + half && y > room.y - half && y < room.y + room.h + half;
      if (lit) {
        room.el.style.setProperty('--glow-x', `${x}px`);
        room.el.style.setProperty('--glow-y', `${y}px`);
      }
      if (lit !== room.lit) {
        room.lit = lit;
        room.el.toggleAttribute('data-glow', lit);
      }
    }
  };
  const queue = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const measure = () => {
    rooms = [...document.querySelectorAll<HTMLElement>(DARK_ROOMS)].map((el) => {
      const r = el.getBoundingClientRect();
      const room = { el, x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, lit: false };
      el.style.setProperty('--room-x', `${room.x}px`);
      el.style.setProperty('--room-y', `${room.y}px`);
      el.removeAttribute('data-glow');
      return room;
    });
    queue();
  };
  // Sayfa yerleşimi değiştikçe (yazı tipi, görsel, akordeon) bölümlerin konumu yeniden ölçülür.
  const start = () => {
    const observe = () => new ResizeObserver(measure).observe(document.body);
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(observe, { timeout: 1500 });
    else setTimeout(observe, 200);
  };
  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });

  addEventListener(
    'pointermove',
    (e) => {
      px = e.clientX;
      py = e.clientY;
      inside = true;
      queue();
    },
    { passive: true },
  );
  addEventListener('scroll', queue, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    inside = false;
    queue();
  });
}

// 4. Alt bilgi akordeonu (yalnız dar ekranda görünen düğmeler) --------------------------------------------------
document.querySelectorAll<HTMLButtonElement>('[data-footer-toggle]').forEach((button) => {
  const list = document.getElementById(button.getAttribute('aria-controls') ?? '');
  if (!list) return;
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', String(open));
    list.toggleAttribute('data-open', open);
  });
});
