// LED ekran çizici. Sayfadaki her <canvas data-led> için bir çizim döngüsü kurar (LedMatrix.astro).
//
// Ekran iki kipte çalışır:
//   • glif  (data-glyph="pos")            48 × 48 çizim. Üzerine gelince ya da data-play ile glifin sahnesi oynar.
//   • metin (data-text="60+" data-density) 5 × 7 yazı tipi; sayaç ve harf ekranları.
// Ekranın dili "termal baskı"dır (sabitler ve gerekçeleri constants.ts):
//   • Hücreler yuvarlatılmış karedir; ışık taşması ekranın küçük bir kopyası yumuşatılıp alta serilerek verilir.
//   • Ekran ilk kez görününce ve glif değişince görüntü nokta vuruşlu yazıcı gibi basılır: kafa yedi satırlık
//     şeritleri sırayla, bir soldan sağa bir sağdan sola geçer; eski glif solgun kalır, üstüne yenisi basılır.
//   • Yeni yanan her hücre bir an sıcak (beyaza yakın) durur, sonra ana renge soğur. Sayaçta değişen rakam
//     hücreleri de böyle seçilir.
//   • Dinlenirken ekran durağandır ve çizilmez. İmleç yaklaşınca yakındaki hücreler hafifçe ısınır.
//   • data-on kapanınca bütün ekran birlikte söner; açılınca yeniden basılır.
//   • Cihaza tıklanınca / dokununca görüntü kendi solgun izinin üstüne yeniden basılır, ardından glifin sahnesi bir
//     tur oynar. Gövde (LedPanel) basılıyken hafifçe çöker. Sayaç cihazında tıklamayı counter.ts karşılar.
// Yalnız görünürken çizer; hareket azaltmada her şey tek karede yerine oturur; dokunmatikte ısınma yoktur,
// glif sahnesi baskıdan sonra bir tur oynar.
//
// Dışarıdan sürme: öznitelikleri değiştirmek yeter (data-glyph, data-text, data-play, data-on). Cihaz kökünde
// ([data-led-device]) data-glyph / data-play / data-label değişirse tuvale aktarılır. Olayla da olur:
//   el.dispatchEvent(new CustomEvent('led:glyph', { detail: { glyph: 'fis', label: 'Adisyon' } }))
//   el.dispatchEvent(new CustomEvent('led:play',  { detail: { play: true } }))
//   el.dispatchEvent(new CustomEvent('led:play',  { detail: { once: true } }))   yeniden bas, sahneyi bir tur oynat
import { CELL, CYCLE, HEAT, LIGHT, PACE, PLAY, POWER, REDUCED_QUERY, SEEN, SIZE, TOUCH_QUERY, WARM } from './constants';
import { approach, print, printMs } from './effects';
import { textBuffers } from './font';
import { clearBuffers, createBuffers, type Buffers, type Field, type Glyph, type GlyphFx } from './glyph';
import { frameLoop, onPointer, warmthTracker, type Warmth } from './pointer';

type Rgba = [number, number, number, number];
interface Palette {
  /** Yanık hücre. */
  on: Rgba;
  /** Sönük hücre (ekranın maskesi). */
  off: Rgba;
  /** Sıcak hücre. */
  heat: Rgba;
}

// --- Renkler: belirteçler CSS'ten okunur (LedMatrix.astro --led-* değişkenleri) ----------------------------
function readColor(el: HTMLElement, name: string): Rgba {
  // Değişken color-mix() içerebilir; tarayıcıya çözdürmek için geçici bir öğenin hesaplanmış rengine bakılır.
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  el.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  const parts = (value.match(/-?[\d.]+(?:e-?\d+)?%?/g) ?? []).map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v)));
  const scale = value.startsWith('color(') ? 1 : 255;
  return [(parts[0] ?? 0) / scale, (parts[1] ?? 0) / scale, (parts[2] ?? 0) / scale, parts[3] ?? 1];
}

const readPalette = (el: HTMLElement, tone: string | undefined): Palette => ({
  on: readColor(el, tone === 'muted' ? '--led-muted' : '--led-on'),
  off: readColor(el, '--led-off'),
  heat: readColor(el, tone === 'muted' ? '--led-muted-heat' : '--led-heat'),
});

const css = ([r, g, b, a]: Rgba) => `rgb(${255 * r} ${255 * g} ${255 * b} / ${a})`;
/** Mürekkep basamağından opaklığa. */
const glowOf = (ink: number) => (ink <= 0 ? 0 : Math.min(1, ink ** LIGHT.gamma));

// --- Hazır damgalar: hücre karesi ve sönük ızgara bir kez çizilir, sonra drawImage ile basılır --------------
const stamps = new Map<string, HTMLCanvasElement>();
const STAMP_LIMIT = 64;
function stampOf(key: string, width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const known = stamps.get(key);
  if (known) return known;
  if (stamps.size > STAMP_LIMIT) stamps.clear();
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(width));
  c.height = Math.max(1, Math.ceil(height));
  paint(c.getContext('2d')!);
  stamps.set(key, c);
  return c;
}

/** Tek hücre: `edge` piksel kenarlı yuvarlatılmış kare. */
const tile = (edge: number, color: Rgba) =>
  stampOf(`tile|${edge}|${color}`, edge, edge, (ctx) => {
    const r = edge * CELL.corner;
    ctx.fillStyle = css(color);
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(edge, 0, edge, edge, r);
    ctx.arcTo(edge, edge, 0, edge, r);
    ctx.arcTo(0, edge, 0, 0, r);
    ctx.arcTo(0, 0, edge, 0, r);
    ctx.closePath();
    ctx.fill();
  });

/** Izgaranın piksel yerleşimi. Kare kenarı ve konumu tam piksele yuvarlanır: kareler bulanmaz. */
interface Layout {
  pitch: number;
  edge: number;
  inset: number;
}
const layoutOf = (width: number, cols: number): Layout => {
  const pitch = width / cols;
  const edge = Math.max(1, Math.round(pitch * CELL.fill));
  return { pitch, edge, inset: (pitch - edge) / 2 };
};
const place = (index: number, l: Layout) => Math.round(index * l.pitch + l.inset);

const mask = (cols: number, rows: number, l: Layout, color: Rgba) =>
  stampOf(`mask|${cols}|${rows}|${l.pitch}|${color}`, cols * l.pitch, rows * l.pitch, (ctx) => {
    const cell = tile(l.edge, color);
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) ctx.drawImage(cell, place(col, l), place(row, l));
  });

// --- Tuval çizici ------------------------------------------------------------------------------------------
function createRenderer(canvas: HTMLCanvasElement, palette: () => Palette) {
  const ctx = canvas.getContext('2d')!;
  // Taşma katmanı: hücre başına bir piksel.
  const small = document.createElement('canvas');
  const smallCtx = small.getContext('2d')!;
  let image: ImageData | null = null;
  let source = new Float32Array(0);
  let blurred = new Float32Array(0);
  let width = 0;

  const paintBloom = (b: Buffers, p: Palette) => {
    const { cols, rows } = b;
    const n = cols * rows;
    if (small.width !== cols || small.height !== rows || !image) {
      small.width = cols;
      small.height = rows;
      image = smallCtx.createImageData(cols, rows);
      source = new Float32Array(n);
      blurred = new Float32Array(n);
    }
    let any = false;
    for (let i = 0; i < n; i++) {
      source[i] = Math.max(glowOf(b.lit[i]), b.heat[i]);
      if (source[i] > LIGHT.floor) any = true;
    }
    if (!any) return;
    // 1-2-1 yumuşatma, önce yatay sonra dikey: ışık komşu hücrelere bir adım yayılır.
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        blurred[i] = ((col ? source[i - 1] : 0) + 2 * source[i] + (col < cols - 1 ? source[i + 1] : 0)) / 4;
      }
    const [r, g, bl, a] = p.on;
    const data = image.data;
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const v = ((row ? blurred[i - cols] : 0) + 2 * blurred[i] + (row < rows - 1 ? blurred[i + cols] : 0)) / 4;
        data[4 * i] = 255 * r;
        data[4 * i + 1] = 255 * g;
        data[4 * i + 2] = 255 * bl;
        data[4 * i + 3] = 255 * a * Math.min(1, v);
      }
    smallCtx.putImageData(image, 0, 0);
    ctx.globalAlpha = LIGHT.bloom;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
  };

  /** İmleç ısınması: yakındaki yanık hücreler sıcak renge döner, sönükler ana renkle hafifçe aydınlanır. */
  const paintWarmth = (b: Buffers, l: Layout, p: Palette, warm: Warmth) => {
    const cool = tile(l.edge, p.on);
    const hot = tile(l.edge, p.heat);
    const col0 = Math.max(0, Math.floor(warm.x - WARM.reach));
    const col1 = Math.min(b.cols - 1, Math.ceil(warm.x + WARM.reach));
    const row0 = Math.max(0, Math.floor(warm.y - WARM.reach));
    const row1 = Math.min(b.rows - 1, Math.ceil(warm.y + WARM.reach));
    for (let row = row0; row <= row1; row++)
      for (let col = col0; col <= col1; col++) {
        const d = Math.hypot(col + 0.5 - warm.x, row + 0.5 - warm.y);
        if (d >= WARM.reach) continue;
        const near = (1 - d / WARM.reach) ** 2 * warm.amount;
        const ink = b.lit[row * b.cols + col];
        const alpha = ink > LIGHT.floor ? near * WARM.heat * Math.min(1, 2 * ink) : near * WARM.lift;
        if (alpha < LIGHT.floor) continue;
        ctx.globalAlpha = alpha;
        ctx.drawImage(ink > LIGHT.floor ? hot : cool, place(col, l), place(row, l));
      }
  };

  return {
    resize(pixels: number) {
      width = Math.round(pixels);
    },
    /** Kareyi çizer. Tuvalin ölçüsü yoksa (gizli) çizmez ve yanlış döner. */
    draw(b: Buffers, warm: Warmth | null): boolean {
      if (!width) return false;
      const l = layoutOf(width, b.cols);
      const height = Math.round(b.rows * l.pitch);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const p = palette();
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(mask(b.cols, b.rows, l, p.off), 0, 0);
      paintBloom(b, p);
      const cool = tile(l.edge, p.on);
      const hot = tile(l.edge, p.heat);
      for (let row = 0; row < b.rows; row++) {
        const y = place(row, l);
        for (let col = 0; col < b.cols; col++) {
          const i = row * b.cols + col;
          const ink = b.lit[i];
          const heat = b.heat[i];
          if (ink > LIGHT.floor) {
            ctx.globalAlpha = glowOf(ink);
            ctx.drawImage(cool, place(col, l), y);
          }
          if (heat > LIGHT.floor) {
            ctx.globalAlpha = Math.min(1, heat);
            ctx.drawImage(hot, place(col, l), y);
          }
        }
      }
      if (warm && warm.amount > LIGHT.floor) paintWarmth(b, l, p, warm);
      ctx.globalAlpha = 1;
      return true;
    },
  };
}

// --- Glif kaydı: çizimler ayrı parçada durur, ilk glif istenince yüklenir ----------------------------------
let registry: typeof import('./glyphs') | undefined;
let loading: Promise<void> | undefined;
const loadGlyphs = () =>
  (loading ??= import('./glyphs').then((m) => {
    registry = m;
  }));
const glyphOf = (name: string): Glyph | undefined => registry?.glyph(name);

// --- Bir tuvali canlandırma --------------------------------------------------------------------------------
const reduced = matchMedia(REDUCED_QUERY);
const touch = matchMedia(TOUCH_QUERY).matches;
const mounted = new Map<HTMLCanvasElement, () => void>();

function mount(canvas: HTMLCanvasElement): () => void {
  const host = canvas.closest<HTMLElement>('[data-led-device]');
  const panel = canvas.closest<HTMLElement>('[data-led-panel]');

  let tone = canvas.dataset.tone;
  let palette = readPalette(canvas, tone);
  const renderer = createRenderer(canvas, () => palette);
  const tracker = warmthTracker();

  // Özniteliklerden okunan durum.
  let text: Buffers | null = null;
  let textKey = '';
  let glyphName: string | undefined;
  let play = false;
  let on = true;
  let delay = 0;
  let waitingForView = canvas.dataset.on === 'view';

  let cols = SIZE;
  let rows = SIZE;
  let frame = createBuffers(cols, rows);
  /** Bir önceki karede ekranda duran mürekkep ve hücrelerin soğumakta olan sıcaklığı. */
  let shown = new Float32Array(cols * rows);
  let temper = new Float32Array(cols * rows);
  let dirty = true;

  const sync = () => {
    const d = canvas.dataset;
    glyphName = d.glyph || undefined;
    if (glyphName) {
      text = null;
      textKey = '';
      [cols, rows] = [SIZE, SIZE];
    } else {
      const density = Math.max(1, Math.round(Number(d.density) || 1));
      const key = `${d.text ?? ''}|${density}`;
      if (key !== textKey) {
        text = textBuffers(d.text ?? '', density);
        textKey = key;
      }
      [cols, rows] = [text!.cols, text!.rows];
    }
    if (frame.cols !== cols || frame.rows !== rows) {
      frame = createBuffers(cols, rows);
      shown = new Float32Array(cols * rows);
      temper = new Float32Array(cols * rows);
      canvas.style.setProperty('--led-cols', String(cols));
      canvas.style.setProperty('--led-rows', String(rows));
    }
    play = d.play !== undefined && d.play !== 'false';
    on = waitingForView ? false : d.on !== 'false';
    delay = Number(d.delay) || 0;
    if (d.tone !== tone) {
      tone = d.tone;
      palette = readPalette(canvas, tone);
    }
    if (panel?.hasAttribute('data-status-auto')) panel.dataset.status = on ? 'on' : 'off';
    dirty = true;
  };
  sync();

  // Çizim döngüsünün kendi durumu.
  let seen = false; // ekran yeterince göründü mü (ilk baskı bunu bekler)
  let powered = false; // ekran açık sayılıyor mu
  let level = 0; // kapanırken sönen parlaklık (0-1)
  let printing: { ms: number; total: number; under: Field | null } | null = null;
  let shownGlyph: string | undefined; // ekrandaki glif
  let fx: GlyphFx | null = null;
  let fxOf: string | undefined;
  let amount = 0; // sahnenin yumuşatılmış ağırlığı (0-1)
  let playTime = 0;
  let encore = 0; // baskıdan sonra oynanacak süre (sn): dokunmatikte ve tıklanınca bir tur
  let encoreNext = false; // süren baskı bitince bir tur oynat
  let cooling = false;
  let wasMoving = false;
  let lastDraw = 0;
  let owed = 0; // atlanan karelerin süresi (sahne adımına eklenir)

  const beginPrint = (under: Field | null, wait: number) => {
    printing = reduced.matches ? null : { ms: -wait * 1000, total: printMs(rows), under: under?.length === cols * rows ? under : null };
    [amount, playTime, encore] = [0, 0, 0];
  };

  const loop = frameLoop(canvas, (now, dt) => {
    const glyph = glyphName ? glyphOf(glyphName) : undefined;
    if (glyphName && !glyph) {
      void loadGlyphs().then(loop.kick);
      return false;
    }
    const calm = reduced.matches;
    const warmMoving = !touch && tracker.step(canvas.getBoundingClientRect(), cols, rows, dt, calm);

    // Glif değişti: eskisi solgun kalır, üstüne yenisi basılır.
    if (glyphName !== shownGlyph) {
      const before = shownGlyph ? (glyphOf(shownGlyph)?.rest() ?? null) : null;
      shownGlyph = glyphName;
      if (powered) beginPrint(before, 0);
    }
    // Açılma baskıyla, kapanma sönmeyle.
    const want = on && seen;
    if (want && !powered) {
      [powered, level] = [true, 1];
      beginPrint(null, delay);
    } else if (!want && powered) {
      powered = false;
      printing = null;
    }
    if (!powered && level > 0) level = calm ? 0 : Math.max(0, level - (dt * 1000) / POWER.offMs);
    if (printing) {
      printing.ms += dt * 1000;
      if (printing.ms >= printing.total) {
        printing = null;
        if (touch || encoreNext) encore = CYCLE;
        encoreNext = false;
      }
    }

    // Glif sahnesi: imleç üstündeyken, data-play ile ya da dokunmatikte baskının ardından bir tur.
    if (fxOf !== glyphName) [fx, fxOf, amount, playTime] = [glyph?.fx?.() ?? null, glyphName, 0, 0];
    const playing = !!fx && !calm && powered && !printing && (play || tracker.over || encore > 0);
    if (playing) encore = Math.max(0, encore - dt);
    amount += (+playing - amount) * approach(playing ? PLAY.inMs : PLAY.outMs, dt, calm);
    if (!playing && amount < LIGHT.floor) [amount, playTime] = [0, 0];
    else playTime += dt;
    const acting = !!fx && (amount > 0 || fx.busy);

    // Yalnız sahne oynuyorsa kare hızı sınırlanır.
    owed += dt;
    const onlyActing = acting && !printing && !warmMoving && !cooling && !dirty;
    if (onlyActing && now - lastDraw < 1000 / PACE.playFps) return true;

    // Kareyi kur.
    clearBuffers(frame);
    if (text) frame.lit.set(text.lit);
    else if (glyph && acting) fx!.step(frame, amount, playTime, owed);
    else if (glyph) frame.lit.set(glyph.rest());
    owed = 0;
    if (printing) print(frame, printing.under, Math.max(0, printing.ms) / printing.total);
    if (level < 1)
      for (let i = 0; i < frame.lit.length; i++) {
        frame.lit[i] *= level;
        frame.heat[i] *= level;
      }

    // Sıcaklık: yeni yanan hücre ısınır, sonra soğur. Sahne oynarken ısıyı sahne kendisi verir.
    const fresh = !calm && !acting && powered;
    const keep = calm ? 0 : 0.5 ** ((dt * 1000) / HEAT.coolMs);
    cooling = false;
    for (let i = 0; i < shown.length; i++) {
      let t = temper[i] * keep;
      if (fresh && frame.lit[i] - shown[i] > HEAT.rise) t = 1;
      // Sönen hücre sıcaklığını da bırakır (sayaçta eski rakamın izi kalmasın).
      if (t < LIGHT.floor || frame.lit[i] < LIGHT.floor) t = 0;
      else cooling = true;
      temper[i] = t;
      shown[i] = frame.lit[i];
      if (t > frame.heat[i]) frame.heat[i] = t;
    }

    // Hareket bittiği karede de çizilir: son kare tam yerine oturmuş hali gösterir (sönme sıfıra iner).
    const moving = !!printing || acting || (!powered && level > 0) || warmMoving || cooling;
    if ((dirty || moving || wasMoving) && renderer.draw(frame, touch ? null : tracker.spot)) {
      dirty = false;
      lastDraw = now;
    }
    wasMoving = moving;
    return moving;
  });

  const refresh = () => {
    sync();
    loop.kick();
  };

  const resizes = new ResizeObserver(([entry]) => {
    renderer.resize(entry.contentRect.width * Math.min(PACE.maxDpr, devicePixelRatio || 1));
    dirty = true;
    loop.kick();
  });
  resizes.observe(canvas);

  const attributes = new MutationObserver(refresh);
  attributes.observe(canvas, {
    attributes: true,
    attributeFilter: ['data-glyph', 'data-text', 'data-density', 'data-tone', 'data-on', 'data-delay', 'data-play'],
  });

  // Cihaz kökündeki öznitelikler tuvale aktarılır (hizmet vitrini kökü sürer).
  const forward = () => {
    if (!host) return;
    const h = host.dataset;
    if (h.glyph !== undefined && h.glyph !== canvas.dataset.glyph) canvas.dataset.glyph = h.glyph;
    if (h.label !== undefined && canvas.getAttribute('aria-label') !== h.label && canvas.hasAttribute('aria-label'))
      canvas.setAttribute('aria-label', h.label);
    if (h.play !== undefined && h.play !== canvas.dataset.play) canvas.dataset.play = h.play;
  };
  const hostAttributes = new MutationObserver(forward);
  if (host) hostAttributes.observe(host, { attributes: true, attributeFilter: ['data-glyph', 'data-label', 'data-play'] });

  const target = host ?? canvas;
  const onGlyph = (e: Event) => {
    const detail = (e as CustomEvent<{ glyph?: string; label?: string }>).detail;
    if (detail?.label !== undefined) target.dataset.label = detail.label;
    if (detail?.glyph) target.dataset.glyph = detail.glyph;
    if (target === canvas && detail?.label !== undefined && canvas.hasAttribute('aria-label'))
      canvas.setAttribute('aria-label', detail.label);
  };
  /** Görüntüyü kendi solgun izinin üstüne yeniden basar; baskı bitince glifin sahnesi bir tur oynar. */
  const replay = () => {
    if (reduced.matches || !powered) return;
    const glyph = glyphName ? glyphOf(glyphName) : undefined;
    beginPrint(glyph ? glyph.rest() : (text?.lit ?? null), 0);
    encoreNext = true;
    loop.kick();
  };
  const onPlay = (e: Event) => {
    const detail = (e as CustomEvent<{ play?: boolean; once?: boolean }>).detail;
    if (detail?.once) return replay();
    target.dataset.play = String(!!detail?.play);
  };
  // Basma: gövdeye (yoksa tuvale) tıklanınca. Süs cihazı sekme sırasına girmez; etkileşim işaretçiyledir.
  const pressable = canvas.closest('[data-led-counter]') ? null : (panel ?? canvas);
  pressable?.addEventListener('click', replay);
  pressable?.setAttribute('data-led-press', '');
  for (const el of host ? [host, canvas] : [canvas]) {
    el.addEventListener('led:glyph', onGlyph);
    el.addEventListener('led:play', onPlay);
  }

  // İlk görünüş: ekran basılmaya başlar. data-on="view" ise durum ışığı da o an yanar (harf cihazları).
  let seenTimer = 0;
  const see = () => {
    if (seen) return;
    seen = true;
    views.disconnect();
    clearTimeout(seenTimer);
    if (waitingForView) {
      waitingForView = false;
      canvas.dataset.on = 'true';
    }
    loop.kick();
  };
  const views = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      if (entry.intersectionRatio >= SEEN.ratio) see();
      else seenTimer ||= window.setTimeout(see, SEEN.waitMs);
    },
    { threshold: [0, SEEN.ratio] },
  );
  views.observe(panel ?? canvas);

  const offPointer = touch ? () => {} : onPointer(loop.kick);
  const onMotion = () => {
    dirty = true;
    loop.kick();
  };
  reduced.addEventListener('change', onMotion);

  return () => {
    offPointer();
    reduced.removeEventListener('change', onMotion);
    resizes.disconnect();
    attributes.disconnect();
    hostAttributes.disconnect();
    views.disconnect();
    clearTimeout(seenTimer);
    for (const el of host ? [host, canvas] : [canvas]) {
      el.removeEventListener('led:glyph', onGlyph);
      el.removeEventListener('led:play', onPlay);
    }
    pressable?.removeEventListener('click', replay);
    loop.stop();
  };
}

/** Sayfadaki bütün LED tuvallerini kurar; DOM'dan çıkmış olanları bırakır. Yinelenen çağrı zararsızdır. */
export function mountAll(root: ParentNode = document): void {
  for (const [canvas, unmount] of mounted)
    if (!canvas.isConnected) {
      unmount();
      mounted.delete(canvas);
    }
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas[data-led]'))
    if (!mounted.has(canvas)) mounted.set(canvas, mount(canvas));
}

mountAll();
// İstemci yönlendirmesi (görünüm geçişi) kullanılırsa yeni sayfanın tuvalleri de kurulur.
document.addEventListener('astro:page-load', () => mountAll());
