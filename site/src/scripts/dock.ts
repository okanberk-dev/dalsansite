// Dock.astro'nun davranışı. Çerçeve yok; tek dosya, tek rAF kuyruğu.
//   1. Açık/kapalı: sayfanın tepesinde (ilk %30) ve sonunda (son iki ekran) açık; aşağı kaydırınca kapanır,
//      yukarı kaydırınca 2,6 sn açılır; fare alt orta bölgedeyken, çubuğun üzerindeyken, odak içindeyken,
//      bir panel açıkken ya da dock yuvasına oturmuşken açık kalır.
//   2. Açılır paneller: fareyle üzerine gelince açılır (220 ms gecikmeyle kapanır), klavye/dokunmayla başlık
//      açıp kapatır; Esc ve dışarı tıklama kapatır. Ok tuşları satırlar arasında gezer.
//   3. Mini ekran: görünümdeki bölümün data-dock-glyph değeri; üzerine gelinen başlığın simgesi önceliklidir.
//   4. Tam ekran menü (≤ 991 px): düğme açar/kapatır, alt başlıklar akordeon; üst çubuğa `dock:menu` olayı gider.
//   5. Yuva: [data-dock-place] dock'un sabit konumuna ulaşınca dock oraya oturur ve sayfayla birlikte kayar.
import { presence } from './presence';
import { docLang } from '@/i18n';

// 13×7 nokta desenleri: "1" yanık, "0" sönük, "." boş. Dar desenler yatayda ortalanır.
const GLYPHS: Record<string, string[]> = {
  bars: ['........11.', '........11.', '.....11.11.', '.....11.11.', '..11.11.11.', '..11.11.11.', '11111111111'],
  heart: ['.11...11.', '1111.1111', '111111111', '.1111111.', '..11111..', '...111...', '....1....'],
  star: ['....1....', '...111...', '111111111', '.1111111.', '..11111..', '.111.111.', '11.....11'],
  arrow: ['.....1...', '......1..', '.......1.', '111111111', '.......1.', '......1..', '.....1...'],
  screen: ['111111111', '1.......1', '1.11.11.1', '1.......1', '111111111', '....1....', '..11111..'],
  chart: ['..........1', '.........1.', '...1....1..', '..1.1..1...', '.1...11....', '1..........', '00000000000'],
  cup: ['..1.1.1..', '.........', '1111111..', '11111111.', '1111111.1', '11111111.', '.11111...'],
  book: ['.1111.1111.', '1....1....1', '1.11.1.11.1', '1....1....1', '1.11.1.11.1', '1....1....1', '11111.11111'],
  team: ['..11...11..', '..11...11..', '...........', '.1111.1111.', '.1111.1111.', '.1111.1111.', '.1111.1111.'],
  check: ['..........1', '.........1.', '........1..', '1......1...', '.1....1....', '..1..1.....', '...11......'],
  receipt: ['1111111', '1.....1', '1.111.1', '1.....1', '1.111.1', '1.....1', '1.1.1.1'],
  play: ['11.....', '1111...', '111111.', '1111111', '111111.', '1111...', '11.....'],
  phone: ['.1111..1.', '.1..1...1', '.1..1.1.1', '.1..1.1.1', '.1..1.1.1', '.1..1...1', '.1111..1.'],
  chat: ['111111111', '1.......1', '1.1.1.1.1', '1.......1', '111111111', '.11......', '.1.......'],
  // NextGen Detector (DALSAN) bölümleri
  pin: ['...111...', '..11.11..', '..1...1..', '..11.11..', '...111...', '....1....', '....1....'],
  lock: ['..111..', '.1...1.', '.1...1.', '1111111', '111.111', '111.111', '1111111'],
  eye: ['...11111...', '.11.....11.', '1...111...1', '1..11111..1', '1...111...1', '.11.....11.', '...11111...'],
  shield: ['111111111', '1.......1', '1...1...1', '1..111..1', '.1..1..1.', '..1...1..', '...111...'],
  forklift: ['1....1111..', '1....1..1..', '1....1..1..', '1..11111111', '1..11111111', '1..11111111', '111.11..11.'],
  hat: ['....111....', '..1111111..', '.111111111.', '.111111111.', '.111111111.', '11111111111', '...........'],
  alert: ['....1....', '...111...', '...1.1...', '..11.11..', '..11111..', '.111.111.', '111111111'],
  cam: ['11111111...', '1......1.11', '1.111..1111', '1.111..1111', '1......1.11', '11111111...', '..1........'],
};
const DEFAULT_GLYPH = 'asil';
const COLS = 13;
const ROWS = 7;
const STEPS = /^(\d+)\/(\d+)$/;
const SVG_NS = 'http://www.w3.org/2000/svg';
const CLOSE_DELAY = 220;

const wrap = document.querySelector<HTMLElement>('[data-dock-wrap]');
if (wrap) init(wrap);

function init(wrap: HTMLElement) {
  const dock = wrap.querySelector<HTMLElement>('[data-dock]')!;
  const bar = dock.querySelector<HTMLElement>('nav')!;
  const line = dock.querySelector<HTMLElement>('[data-dock-line]');
  const home = dock.querySelector<HTMLElement>('[data-dock-home]');
  const cta = dock.querySelector<HTMLElement>('[data-dock-cta]');
  const triggers = [...dock.querySelectorAll<HTMLAnchorElement>('[data-dock-trigger]')];
  const plain = [...dock.querySelectorAll<HTMLAnchorElement>('[data-dock-link]')];
  const panels = [...dock.querySelectorAll<HTMLElement>('[data-dock-panel]')];
  const screen = dock.querySelector<HTMLElement>('[data-dock-screen]');
  const mark = dock.querySelector<HTMLElement>('[data-dock-mark]');
  const matrix = dock.querySelector<SVGSVGElement>('[data-dock-matrix]');
  const menuButton = dock.querySelector<HTMLButtonElement>('[data-dock-menu-button]');
  const sheet = document.querySelector<HTMLElement>('[data-dock-sheet]');
  const narrow = matchMedia('(max-width: 991px)');

  let near = true; // presence(): tepe/son, yukarı kaydırma, fare yakın
  let inside = false; // fare çubuğun üzerinde
  let focused = false; // klavye odağı içeride
  let docked = false; // yuvaya oturdu
  let open: number | null = null; // açık panel
  let menuOpen = false; // tam ekran menü
  let hoverGlyph: string | null = null;
  let sectionGlyph = DEFAULT_GLYPH;
  let closeTimer = 0;

  const render = () => {
    dock.toggleAttribute('data-expanded', near || inside || focused || docked || open !== null);
    drawScreen(hoverGlyph ?? (docked ? 'arrow' : sectionGlyph));
  };

  // ---- mini ekran -------------------------------------------------------------------------------------
  let drawn = DEFAULT_GLYPH;
  const rowsOf = (name: string): string[] | null => {
    const m = STEPS.exec(name);
    if (!m) return GLYPHS[name] ?? null;
    // Adım göstergesi: her adım bir çubuk (4 adıma kadar iki sütun, 7'ye kadar tek sütun); geçilenler yanık.
    const done = Number(m[1]);
    const total = Math.max(1, Math.min(Number(m[2]), 7));
    const width = total <= 4 ? 2 : 1;
    const bars = Array.from({ length: total }, (_, i) => (i < done ? '1' : '0').repeat(width)).join('.');
    const blank = '.'.repeat(bars.length);
    return [blank, bars, bars, bars, bars, bars, blank];
  };
  function drawScreen(name: string) {
    if (!screen || !mark || !matrix || name === drawn) return;
    const rows = rowsOf(name);
    const steps = STEPS.exec(name);
    const wasSteps = STEPS.test(drawn);
    drawn = name;
    screen.toggleAttribute('data-steps', !!steps && !!rows);
    screen.toggleAttribute('data-full', !!steps && steps[1] === steps[2]);
    if (!rows) {
      // Bilinmeyen ad ya da varsayılan: NextGen işareti (gizliden görünüre geçince yanma animasyonu baştan oynar).
      matrix.setAttribute('hidden', '');
      mark.hidden = false;
      return;
    }
    const offset = Math.floor((COLS - Math.max(...rows.map((r) => r.length))) / 2);
    const cls = (i: number) => {
      const ch = rows[i % ROWS]?.[Math.floor(i / ROWS) - offset];
      return ch === '1' ? 'on' : ch === '0' ? 'dim' : 'off';
    };
    if (steps && wasSteps && matrix.childElementCount === COLS * ROWS) {
      // Adımlar arasında noktalar yerinde kalır; yalnız yeni yanan çubuk canlanır.
      [...matrix.children].forEach((c, i) => c.setAttribute('class', cls(i)));
    } else {
      const dots = Array.from({ length: COLS * ROWS }, (_, i) => {
        const x = Math.floor(i / ROWS);
        const y = i % ROWS;
        const c = document.createElementNS(SVG_NS, 'circle');
        c.setAttribute('cx', String(x + 0.5));
        c.setAttribute('cy', String(y + 0.5));
        c.setAttribute('r', '0.36');
        c.setAttribute('class', cls(i));
        c.style.setProperty('--x', String(x));
        c.style.setProperty('--y', String(y));
        return c;
      });
      matrix.replaceChildren(...dots);
    }
    mark.hidden = true;
    matrix.removeAttribute('hidden'); // SVG öğesinde .hidden özelliği yok; öznitelik kullanılır
  }

  // Görünümün ortasını geçmiş son [data-dock-glyph] bölümü ekranı belirler. Dar ekranda ekran yok.
  let glyphSelector = '[data-dock-glyph], section:has([data-dock-place])';
  try { document.querySelector(glyphSelector); } catch { glyphSelector = '[data-dock-glyph]'; }
  const isShown = (el: HTMLElement) => (typeof el.checkVisibility === 'function' ? el.checkVisibility() : el.getClientRects().length > 0);
  const readSection = () => {
    let glyph = DEFAULT_GLYPH;
    if (!narrow.matches) {
      for (const el of document.querySelectorAll<HTMLElement>(glyphSelector)) {
        if (!isShown(el) || el.getBoundingClientRect().top >= 0.5 * innerHeight) continue;
        glyph = el.dataset.dockGlyph || DEFAULT_GLYPH;
      }
    }
    if (glyph !== sectionGlyph) {
      sectionGlyph = glyph;
      render();
    }
  };

  // ---- yuva: [data-dock-place] ------------------------------------------------------------------------
  const place = [...document.querySelectorAll<HTMLElement>('[data-dock-place]')].find(isShown);
  let shift = 0; // uygulanan kaydırma (px, negatif = yukarı)
  let restTop = 0; // dock'un sabit duruştaki üst kenarı (görünüm koordinatı)
  let pinned = false; // yuvaya mutlak konumla tutturuldu
  let placeTop = place ? place.getBoundingClientRect().top + scrollY : 0;
  const unpin = () => {
    pinned = false;
    wrap.style.position = wrap.style.top = wrap.style.bottom = '';
  };
  const readPlace = () => {
    if (!place) return;
    if (!pinned) restTop = wrap.getBoundingClientRect().top - shift;
    const top = place.getBoundingClientRect().top;
    const docTop = top + scrollY;
    const lift = Number(place.dataset.lift ?? 1);
    const next = Math.min(0, top - restTop) * lift;
    // Yuva sayfada sabit duruyorsa (canlandırılmıyorsa) dock mutlak konuma alınır: kaydırmayı tarayıcı yapar.
    const settle = next < 0 && lift === 1 && Math.abs(docTop - placeTop) < 1;
    placeTop = docTop;
    if (docked !== next < 0) {
      docked = next < 0;
      render();
    }
    if (settle) {
      shift = 0;
      wrap.style.translate = '';
      wrap.style.position = 'absolute';
      wrap.style.top = `${docTop}px`;
      wrap.style.bottom = 'auto';
      pinned = true;
      return;
    }
    if (pinned) unpin();
    if (next !== shift) {
      shift = next;
      wrap.style.translate = next ? `0 ${next.toFixed(1)}px` : '';
    }
  };

  // ---- tek rAF kuyruğu: kaydırma ve yeniden boyutlanma -----------------------------------------------------
  let frame = 0;
  const tick = () => {
    frame = 0;
    readSection();
    readPlace();
  };
  const queue = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', () => {
    unpin();
    if (!narrow.matches) setMenu(false);
    queue();
  });
  new MutationObserver(queue).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-dock-glyph'] });

  presence(
    (x, y) => y > innerHeight - 150 && Math.abs(x - innerWidth / 2) < 480,
    () => scrollY < innerHeight * 0.3 || scrollY > document.documentElement.scrollHeight - 2 * innerHeight,
    (shown) => {
      near = shown;
      render();
    },
  );

  // ---- çizgi ve paneller -------------------------------------------------------------------------------
  const showLine = (el: HTMLElement) => {
    if (!line) return;
    const b = bar.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    line.style.setProperty('--line-x', `${r.left - b.left}px`);
    line.style.setProperty('--line-width', `${r.width}px`);
    line.dataset.shown = '';
  };
  const hideLine = () => {
    if (line) delete line.dataset.shown;
  };

  const setOpen = (next: number | null) => {
    if (next === open) return;
    // Yön: ilk açılış aşağıdan yükselir; başlıklar arasında geçerken panel geldiği yönden kayar.
    const from = next !== null && open !== null ? (next > open ? 'right' : 'left') : 'rise';
    open = next;
    panels.forEach((p, i) => {
      if (i === next) p.dataset.from = from;
      p.hidden = i !== next;
    });
    triggers.forEach((t, i) => t.setAttribute('aria-expanded', String(i === next)));
    render();
  };
  const closeAll = () => {
    setOpen(null);
    setMenu(false);
    hideLine();
  };

  dock.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(closeTimer);
    inside = true;
    render();
  });
  dock.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    inside = false;
    hoverGlyph = null;
    closeTimer = window.setTimeout(() => {
      setOpen(null);
      hideLine();
    }, CLOSE_DELAY);
    render();
  });
  dock.addEventListener('focusin', () => {
    focused = true;
    render();
  });
  dock.addEventListener('focusout', (e) => {
    if (e.relatedTarget instanceof Node && dock.contains(e.relatedTarget)) return;
    focused = false;
    setOpen(null);
    hideLine();
    render();
  });
  home?.addEventListener('pointerenter', () => {
    hoverGlyph = null;
    setOpen(null);
    hideLine();
    render();
  });
  cta?.addEventListener('pointerenter', () => {
    hoverGlyph = cta.dataset.glyph ?? null;
    render();
  });
  cta?.addEventListener('pointerleave', () => {
    hoverGlyph = null;
    render();
  });

  triggers.forEach((t, i) => {
    let lastPointer = '';
    t.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      showLine(t);
      hoverGlyph = t.dataset.glyph ?? null;
      setOpen(i);
      render();
    });
    t.addEventListener('pointerdown', (e) => {
      lastPointer = e.pointerType;
    });
    // Fareyle tıklama bağlantıya gider; klavye (Enter) ve dokunma paneli açıp kapatır.
    t.addEventListener('click', (e) => {
      if (lastPointer === 'mouse' && e.detail > 0) return closeAll();
      e.preventDefault();
      setOpen(open === i ? null : i);
    });
    // Açık panelin satırlarına ok tuşuyla inilir.
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      setOpen(i);
      const rows = panels[i]?.querySelectorAll<HTMLAnchorElement>('[data-dock-rows] a');
      (panels[i]?.querySelector<HTMLAnchorElement>('[data-dock-rows] a[data-shown]') ?? rows?.[0])?.focus();
    });
  });
  plain.forEach((l) => {
    l.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      showLine(l);
      hoverGlyph = l.dataset.glyph ?? null;
      setOpen(null);
      render();
    });
    l.addEventListener('click', closeAll);
  });

  panels.forEach((panel, pi) => {
    const list = panel.querySelector<HTMLElement>('[data-dock-rows]');
    const rows = [...panel.querySelectorAll<HTMLAnchorElement>('[data-dock-rows] a')];
    const layers = [...panel.querySelectorAll<HTMLElement>('.layer')];
    const stage = panel.querySelector<HTMLAnchorElement>('[data-dock-stage]');
    const led = panel.querySelector<HTMLElement>('[data-led-slot]');
    let shown = Math.max(rows.findIndex((r) => r.hasAttribute('data-shown')), 0);
    const show = (n: number) => {
      if (n === shown || !rows[n]) return;
      const direction = n > shown ? 'up' : 'down';
      shown = n;
      list?.style.setProperty('--shown', String(n));
      rows.forEach((r, i) => r.toggleAttribute('data-shown', i === n));
      layers.forEach((l, i) => {
        l.dataset.state = i === n ? 'in' : 'out';
        if (i === n) l.dataset.direction = direction;
        else delete l.dataset.direction;
      });
      if (stage) stage.href = rows[n].href;
      if (led && rows[n].dataset.led) {
        led.dataset.ledSlot = rows[n].dataset.led;
        // Sahnedeki LED cihaz: kökte data-glyph değişince ekran tarama çizgisiyle yeni glife geçer (led/matrix.ts).
        const device = led.querySelector<HTMLElement>('[data-led-device]');
        if (device) device.dataset.glyph = rows[n].dataset.led;
        led.dispatchEvent(new CustomEvent('dock:led', { bubbles: true, detail: { glyph: rows[n].dataset.led, label: rows[n].textContent } }));
      }
    };
    rows.forEach((r, n) => {
      r.addEventListener('pointerenter', () => show(n));
      r.addEventListener('focus', () => show(n));
    });
    list?.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      rows[(shown + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
    });
    panel.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('a')) closeAll();
    });
    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      // Odak panelin içindeyse kapanınca başlığına döner.
      e.stopPropagation();
      triggers[pi]?.focus();
      setOpen(null);
      hideLine();
    });
  });

  document.addEventListener('pointerdown', (e) => {
    if (open !== null && e.target instanceof Node && !dock.contains(e.target)) {
      setOpen(null);
      hideLine();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || (open === null && !menuOpen)) return;
    const wasMenu = menuOpen;
    closeAll();
    if (wasMenu) menuButton?.focus();
  });

  // ---- tam ekran menü ----------------------------------------------------------------------------------
  const toggles = sheet ? [...sheet.querySelectorAll<HTMLButtonElement>('[data-dock-sub-toggle]')] : [];
  const setSub = (active: HTMLButtonElement | null) => {
    for (const t of toggles) {
      const on = t === active;
      t.setAttribute('aria-expanded', String(on));
      const links = document.getElementById(t.getAttribute('aria-controls') ?? '');
      if (links) links.hidden = !on;
    }
  };
  function setMenu(next: boolean) {
    if (!sheet || !menuButton || next === menuOpen) return;
    menuOpen = next;
    sheet.hidden = !next;
    menuButton.setAttribute('aria-expanded', String(next));
    const en = docLang() === 'en';
    menuButton.setAttribute('aria-label', next ? (en ? 'Close menu' : 'Menüyü kapat') : (en ? 'Open menu' : 'Menüyü aç'));
    document.documentElement.style.overflow = next ? 'hidden' : '';
    // Menü açıkken arkadaki içerik klavyeyle ve ekran okuyucuyla gezilmez.
    document.querySelectorAll<HTMLElement>('main, footer').forEach((el) => {
      el.inert = next;
    });
    if (!next) setSub(null);
    document.dispatchEvent(new CustomEvent('dock:menu', { detail: { open: next } }));
  }
  menuButton?.addEventListener('click', () => (menuOpen ? closeAll() : setMenu(true)));
  toggles.forEach((t) => t.addEventListener('click', () => setSub(t.getAttribute('aria-expanded') === 'true' ? null : t)));
  sheet?.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('a')) closeAll();
  });

  tick();
}
