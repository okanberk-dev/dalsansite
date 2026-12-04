// Açılış sahnesinin canlı hali: tek requestAnimationFrame döngüsü kaydırmayı ve zamanı okur, kareyi çizdirir
// (renderer.ts) ve sahnedeki gerçek metni (h1, cümle öbekleri) aynı kamerayla yerleştirir. Döngü yalnız bölüm
// görünürken ve sekme öndeyken döner. Metin DOM'dur: tuval yalnız ışığı ve noktaları çizer.
import { TIERS, createGovernor } from './governor';
import { createRenderer, type Frame, type Palette, type Renderer, type Rgb } from './renderer';
import { SIZE as GRID } from '@/scripts/led/constants';
import { glyph as ledGlyph } from '@/scripts/led/glyphs';
import { createSound, type Sound } from './sound';
import { CORRIDOR, GATE, buildCorridor, buildDust, buildFar, buildGates, buildMark } from './scene';
import { GAP, INTRO, READ, SCROLL, cameraZ, clamp, endAt, gateZ, mix, ramp, stopAt, stopPose } from './timeline';

/** Tuval çözünürlüğü üst sınırı. */
const MAX_RATIO = 2;
/** Odak uzaklığı / sahne yüksekliği: 0,9 ≈ 58° dikey görüş açısı; koridor derin görünür, kenarda nokta çok esnemez. */
const FOCAL = 0.9;
/** Kaydırmanın sahneye yumuşatılarak işlenme süresi (sn): teker tıkları sıçrama yapmaz. */
const FOLLOW = 0.09;
/** Cümlenin sahne ortasından aşağı payı (sahne yüksekliğinin oranı): kapının içinde, glifin altında okunur. */
const TEXT_Y = 0.165;
/** Işık izi: hızın (derinlik/sn) iz boyuna (derinlik) çarpanı, üst sınırı ve hızın yumuşatılma süresi (sn). */
const STREAK = { perSpeed: 0.032, max: 0.3, settle: 0.14 } as const;
/**
 * Bakış: imleç kamerayı birkaç derece çevirir ve biraz yana kaydırır (yakındaki nokta uzaktakinden çok oynar:
 * paralaks). `rest` ilk ekrandaki paydır: işaret başlığa göre az oynar, koridorda tam açılır.
 */
const LOOK = { yaw: 2.4, pitch: 1.6, shift: 14, follow: 0.22, rest: 0.4 } as const;
/** Dokunmatik cihazda eğim okunamıyorsa kamera kendiliğinden ağır ağır salınır (imleç biriminde genlik, açısal hız). */
const SWAY = { x: 0.5, y: 0.4, wx: 0.31, wy: 0.23 } as const;
/** Cihaz eğimi: bu kadar derece eğim tam sapma sayılır. */
const TILT = 18;
const RAD = Math.PI / 180;
/**
 * Kapıdan geçiş: kamera kapı düzlemine `lead` derinlik kala tetiklenir. Kaçış noktasından nokta ızgarasına bir ışık
 * halkası yayılır (`time` sn), kaçış noktası parlar (`flash` kat) ve noktalar kısa bir an ize uzar (`streak`).
 */
const PASS = { lead: 0.15, time: 1.1, gain: 0.7, flash: 1.4, streak: 0.16 } as const;
/** Hava sesinin tam düzeye vardığı hız (derinlik/sn). */
const WIND_SPEED = 6;
/**
 * Yükleme anı bittikten sonra kalan ışık: sütun tamamen çekilmez, tepeden T'nin çubuğuna inen sönük bir ışık olarak
 * durur (`gain`, ağır ağır nefes alır). T kalıcı yanmaz: gövdesi yalnız sütun üstünden geçerken yanar, sütun
 * çekilince sönük haline döner (işaretin içindeki T bir an görünür, sonra A kalır).
 */
const REST = { gain: 0.5, breath: 0.9 } as const;
/** Beyaza açılışın başladığı an, bitişten kaç ekran önce. */
const WHITE_LEAD = 0.42;

let sound: Sound | null = null;

export interface Live {
  stop(): void;
}

export interface Parts {
  root: HTMLElement;
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Yavaş cihazda son çare: sahne kapanır, durağan düzen kalır. */
  onStuck(): void;
}

const hex = (value: string, fallback: Rgb): Rgb => {
  const m = /^#?([0-9a-f]{6})/i.exec(value.trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Renkler CSS belirteçlerinden okunur (global.css). */
function readPalette(el: HTMLElement): { palette: Palette; pitch: number } {
  const css = getComputedStyle(el);
  const tone = (name: string, fallback: Rgb) => hex(css.getPropertyValue(name), fallback);
  return {
    palette: {
      neutral: tone('--color-paper', [0.93, 0.94, 0.93]),
      accent: tone('--color-orange', [1, 0.35, 0.12]),
      cool: tone('--color-cyan', [0.18, 0.84, 1]),
      mist: tone('--color-mist', [0.98, 0.98, 0.97]),
      black: tone('--color-black', [0.02, 0.02, 0.03]),
    },
    pitch: parseFloat(css.getPropertyValue('--dot-pitch')) || 8,
  };
}

let renderer: Renderer | null = null;

/** Sahneyi kurar ve döngüyü başlatır. WebGL2 kurulamazsa null döner (durağan düzen kalır). */
export function startLive({ root, stage, canvas, onStuck }: Parts): Live | null {
  const { palette, pitch } = readPalette(stage);
  renderer ??= createRenderer(canvas, palette, pitch);
  if (!renderer) return null;
  const gl = renderer;

  const mark = root.querySelector<SVGElement>('[data-opening-sign] svg');
  const intro = root.querySelector<HTMLElement>('[data-opening-intro]');
  const paper = root.querySelector<HTMLElement>('[data-opening-paper]');
  const lines = [...root.querySelectorAll<HTMLElement>('[data-opening-stop]')];
  const rail = root.querySelector<HTMLElement>('[data-opening-rail]');
  const railStops = rail ? [...rail.querySelectorAll<HTMLButtonElement>('[data-opening-rail-stop]')] : [];
  const railLinks = rail ? [...rail.querySelectorAll<HTMLElement>('[data-opening-rail-link]')] : [];
  const soundButton = root.querySelector<HTMLButtonElement>('[data-opening-sound]');
  sound ??= createSound();
  const audio: Sound | null = sound;
  if (soundButton) {
    soundButton.hidden = !audio;
    soundButton.setAttribute('aria-pressed', String(audio?.on ?? false));
  }
  const stops = Math.min(lines.length, 4);
  const screens = Number(root.dataset.screens) || 6;
  const travel = screens - 1;
  const end = endAt(stops);
  const gates: [number, number, number, number] = [1e6, 1e6, 1e6, 1e6];
  for (let k = 0; k < stops; k++) gates[k] = gateZ(k);
  const lastZ = stops ? gateZ(stops - 1) : 0;

  // Durakların glifleri: LED gliflerinin durağan hali (yalnız okunur; src/scripts/led/glyphs.ts).
  const fields = lines.slice(0, stops).map((el) => (el.dataset.glyph ? ledGlyph(el.dataset.glyph).rest() : null));

  gl.layer('mark', buildMark());
  gl.layer('walls', buildCorridor());
  gl.layer('far', buildFar());
  gl.layer('dust', buildDust());

  // ---- ölçüler -------------------------------------------------------------------------------------------
  let width = 1;
  let height = 1;
  let top = 0;
  let markX = 0;
  let markY = 0;
  let markUnit = 1;
  const governor = createGovernor(
    gl.software ? 2 : 0,
    () => measure(),
    () => onStuck(),
  );
  function measure() {
    const box = stage.getBoundingClientRect();
    if (box.width !== width || box.height !== height) gl.layer('gates', buildGates(fields, GRID, box.width, box.height));
    width = box.width;
    height = box.height;
    top = root.getBoundingClientRect().top + scrollY;
    if (mark) {
      const m = mark.getBoundingClientRect();
      markX = m.left + m.width / 2 - (box.left + width / 2);
      markY = m.top + m.height / 2 - (box.top + height / 2);
      markUnit = m.width / 36;
    }
    gl.resize(width, height, Math.min(devicePixelRatio || 1, MAX_RATIO) * TIERS[governor.tier].scale);
  }
  measure();
  const sizes = new ResizeObserver(measure);
  sizes.observe(stage);

  // ---- durum ---------------------------------------------------------------------------------------------
  const readScroll = () => clamp((scrollY - top) / height, 0, travel);
  let s = readScroll();
  // Sayfa ortasında açıldıysa (yenileme, geri dönüş) yükleme anı oynamaz: işaret yanık başlar. Betiğin geç gelmesi
  // artık atlatmaz: sahnenin saati ilk çizilen kareden başlar, ışık sütunu kullanıcı sahneyi ilk gördüğünde iner
  // (masaüstünde ağır yüklemede ışığın hiç görünmemesinin nedeni buydu).
  const skipIntro = s > 0.15;
  // Sahnenin saati yalnız çizilen karelerde ilerler: sekme arkada açıldıysa ya da sayfa geç göründüyse yükleme
  // anı (ışık sütunu) kullanıcı sahneyi ilk gördüğünde oynar, görünmeden bitmiş olmaz.
  let clock = 0;
  // Açılış yükleyicisi (Loader.astro) üstteyken saat durur: ışık sütunu yükleyici kalkınca iner, arkada oynayıp bitmez.
  const html = document.documentElement;
  const veiled = document.querySelector('[data-loader]') ? () => !html.classList.contains('is-loaded') : () => false;
  let last = performance.now();
  let raf = 0;
  let running = false;
  let visible = true;
  let dark = true;
  let lastZ0 = Number.NaN;
  let speed = 0;
  // Bakış: hedef (imleç, eğim ya da salınım; -1…1) ve yumuşatılmış hali.
  const touch = matchMedia('(hover: none)').matches;
  let aimX = 0;
  let aimY = 0;
  let lookX = 0;
  let lookY = 0;
  let level: { gamma: number; beta: number } | null = null;
  let exitShown = -1;
  let paperShown = -1;
  const shown = lines.map(() => false);
  let railOn = false;
  let railAt = -1;
  const railFill = railLinks.map(() => -1);
  // Kapı geçişleri: kaç kapının ardında olunduğu izlenir; sayı değişince halka ve ses tetiklenir.
  let crossed = -1;
  let pulseAt = -10;
  let pulseDir = 1;
  let opened = false;
  let soundOn = false;

  const frame: Frame = {
    time: 0, focal: 1, camX: 0, camY: 0, camZ: -READ, yaw: 0, pitch: 0, streak: 0,
    markX: 0, markY: 0, markUnit: 1, tee: 0, fly: 0, sinceTouch: 0, orderSpan: INTRO.span, lit: skipIntro,
    corridor: 0, halfX: 1, halfY: 1, from: 0.5, to: lastZ + GAP, stops: gates, door: 0, detail: 1,
    column: [0, 0, 0, 0], pool: [0, 0, 0], ring: [0, 0, 0, 0], vp: [0, 0, 1, 0], veil: 0, warm: 0, white: [0, 0, 0, 1],
  };

  /** Dünya noktasının ekrandaki yeri (sahne ortasına göre px) ve ölçeği; çiziciyle aynı izdüşüm. */
  const project = (x: number, y: number, depth: number): [number, number, number] => {
    const f = frame.focal;
    const qx = x - frame.camX;
    const qy = y - frame.camY;
    const qz = depth * f;
    const cy = Math.cos(frame.yaw);
    const sy = Math.sin(frame.yaw);
    const cp = Math.cos(frame.pitch);
    const sp = Math.sin(frame.pitch);
    const x1 = qx * cy - qz * sy;
    const z1 = qx * sy + qz * cy;
    const y2 = qy * cp - z1 * sp;
    const z2 = qy * sp + z1 * cp;
    const k = f / Math.max(z2, 1);
    return [x1 * k, y2 * k, k];
  };

  function tick(now: number) {
    const gap = now - last;
    last = now;
    governor.sample(gap);
    const dt = Math.min(Math.max(gap, 0) / 1000, 0.1);
    if (!veiled()) clock += dt;
    const time = clock;

    const target = readScroll();
    s += (target - s) * (1 - Math.exp(-dt / FOLLOW));
    if (Math.abs(target - s) < 0.0005) s = target;
    const z = cameraZ(s, stops);

    frame.time = time;
    frame.focal = FOCAL * height;
    frame.camZ = z;
    // Kaydırma hızı (derinlik/sn) yumuşatılır; noktalar hızla orantılı kısa izlere uzar, durunca toparlanır.
    const moved = Number.isNaN(lastZ0) || dt <= 0 ? 0 : (z - lastZ0) / dt;
    lastZ0 = z;
    speed += (moved - speed) * (1 - Math.exp(-dt / STREAK.settle));
    frame.streak = clamp(speed * STREAK.perSpeed, -STREAK.max, STREAK.max);
    frame.detail = TIERS[governor.tier].detail;
    frame.halfX = (width / 2) * CORRIDOR.half;
    frame.halfY = (height / 2) * CORRIDOR.half;
    frame.door = width * GATE.halfX;
    frame.corridor = ramp(-0.7, 0.4, z);

    // -- bakış: imleç, cihaz eğimi ya da kendiliğinden salınım --
    if (touch && !level) {
      aimX = Math.sin(time * SWAY.wx) * SWAY.x;
      aimY = Math.sin(time * SWAY.wy + 1.3) * SWAY.y;
    }
    const turn = 1 - Math.exp(-dt / LOOK.follow);
    lookX += (aimX - lookX) * turn;
    lookY += (aimY - lookY) * turn;
    const reachOut = mix(LOOK.rest, 1, frame.corridor);
    frame.yaw = lookX * LOOK.yaw * RAD * reachOut;
    frame.pitch = lookY * LOOK.pitch * RAD * reachOut;
    frame.camX = lookX * LOOK.shift * reachOut;
    frame.camY = lookY * LOOK.shift * 0.6 * reachOut;
    // Kaçış noktasının ekrandaki yeri: eksenin sonsuzdaki noktası.
    const [vpX, vpY] = project(0, 0, 1e5);

    // -- işaret: kamera yaklaşırken sahnenin ortasına gelir, içinden geçilirken dağılır --
    const centre = 1 - ramp(-READ, -0.25, z);
    frame.markX = markX * centre;
    frame.markY = markY * centre;
    frame.markUnit = markUnit;
    frame.fly = ramp(-0.55, 0.2, z);
    // İşaretin ekrandaki yeri ve ölçeği: ışık sütunu, parıltı ve halka ona göre durur.
    const [signX, signY, signK] = project(frame.markX, frame.markY, Math.max(0.2, -z));
    const unit = markUnit * signK;

    // -- yükleme anı: ışık sütunu, yanma, parıltı --
    const t = skipIntro ? INTRO.done + 1 : time;
    const leave = 1 - ramp(0.02, 0.3, s);
    const topY = -height / 2 - 120;
    const barY = signY + 1.8 * unit; // göz bebeğinin alt satırı (data/mark.ts)
    const baseY = signY + 18 * unit;
    const drop = clamp((t - INTRO.drop) / (INTRO.touch - INTRO.drop));
    const land = clamp((t - INTRO.touch) / (INTRO.land - INTRO.touch));
    const head = t < INTRO.touch ? mix(topY, barY, drop ** 2.2) : mix(barY, baseY + 10, land);
    const tail = mix(topY - 200, baseY + 60, ramp(INTRO.retract, INTRO.done, t));
    const beam = ramp(INTRO.drop, INTRO.drop + 0.2, t) * (1 - ramp(INTRO.retract + 0.35, INTRO.done, t)) * leave;
    // Yükleme anından sonra ışık yukarıdan gelmeye devam eder: tepeden T'nin çubuğuna inen sönük sütun.
    const breath = 0.86 + 0.14 * Math.sin(time * REST.breath);
    const rest = ramp(INTRO.done - 0.5, INTRO.done + 0.7, t) * REST.gain * breath * leave;
    frame.column = rest > beam ? [signX, barY, topY - 200, rest] : [signX, head, tail, beam];
    // T: sütunun ucu çubuğa değince gövde yanar; sütun çekilirken söner.
    frame.tee = ramp(INTRO.touch, INTRO.land + 0.2, t) * (1 - ramp(INTRO.retract, INTRO.done, t));
    frame.pool = [signX, baseY + 22, ramp(INTRO.touch, INTRO.done, t) * leave];
    frame.sinceTouch = t - INTRO.touch;
    const wave = clamp((t - INTRO.touch) / INTRO.ring);
    frame.ring = [signX, barY, 24 + 620 * (1 - (1 - wave) ** 2), t > INTRO.touch ? (1 - wave) ** 1.6 * 0.9 * leave : 0];

    // -- koridor --
    frame.veil = ramp(-0.85, 0.3, z) * 0.92;
    let warm = 0;
    for (let k = 0; k < stops; k++) warm = Math.max(warm, Math.exp(-(((z + READ - gates[k]) / 0.85) ** 2)));
    frame.warm = warm;
    const arrive = ramp(lastZ + GAP - 5, lastZ + GAP - 1.2, z);
    frame.vp = [vpX, vpY, (70 + 260 * arrive) * (height / 900), frame.corridor * (0.3 + 0.9 * arrive)];

    // -- beyaza açılış --
    const white = ramp(end - WHITE_LEAD, end, s);
    const reach = Math.hypot(width, height) * 0.62;
    frame.white = [vpX, vpY, white > 0 ? white ** 1.6 * reach * 1.9 : 0, 40 + white * reach * 0.7];

    // -- kapıdan geçiş: halka, parıltı, iz ve ses --
    let behind = 0;
    for (let k = 0; k < stops; k++) if (z > gates[k] - PASS.lead) behind++;
    if (crossed >= 0 && behind !== crossed) {
      pulseAt = time;
      pulseDir = behind > crossed ? 1 : -1;
      audio?.pass(pulseDir > 0);
    }
    // Kaç kapının geçildiği kökte de okunur (stil ve sınama için).
    if (behind !== crossed) root.dataset.gate = String(behind);
    crossed = behind;
    const pulse = clamp((time - pulseAt) / PASS.time);
    if (pulse < 1 && frame.ring[3] <= 0.001) {
      const fade = 1 - pulse;
      const out = 1 - fade ** 1.7;
      // İleri geçişte halka kaçış noktasından dışarı yayılır, geri dönüşte dışarıdan içeri toplanır.
      const spread = pulseDir > 0 ? out : 1 - out;
      frame.ring = [vpX, vpY, frame.door * 0.25 + spread * reach, fade ** 1.5 * PASS.gain * (1 - white)];
      frame.vp = [frame.vp[0], frame.vp[1], frame.vp[2], frame.vp[3] * (1 + PASS.flash * fade ** 2)];
      frame.streak = clamp(frame.streak + pulseDir * PASS.streak * fade ** 2, -STREAK.max, STREAK.max);
    }
    // Hava sesi hızla artar; ilk ekranda ve beyaza açılırken susar.
    audio?.wind(clamp(Math.abs(speed) / WIND_SPEED) * frame.corridor * (1 - white));
    if (white > 0.05 !== opened) {
      opened = white > 0.05;
      if (opened && s < end) audio?.open();
    }

    // Beyaz tamamlandıysa tuval kâğıt katmanının altındadır: çizmeye gerek yok.
    if (white < 1 || paperShown < 1) gl.draw(frame);

    // -- DOM --
    const exit = ramp(0, 0.24, s);
    if (intro && exit !== exitShown) {
      exitShown = exit;
      intro.style.setProperty('--exit', exit.toFixed(3));
    }
    for (let k = 0; k < lines.length; k++) {
      const el = lines[k];
      const dist = (k < stops ? gates[k] : 1e6) - z;
      const pose = stopPose(dist);
      if (pose.opacity < 0.004) {
        if (shown[k]) {
          shown[k] = false;
          el.style.opacity = '0';
        }
        continue;
      }
      shown[k] = true;
      const [x, y, scale] = project(0, TEXT_Y * height, dist);
      el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(4)})`;
      el.style.opacity = pose.opacity.toFixed(3);
      const blur = Math.round(pose.blur * 2) / 2;
      el.style.filter = blur > 0 ? `blur(${blur}px)` : '';
    }
    // Durak göstergesi: koridora girilince belirir, beyaza açılırken çekilir. Okunan durak, cümlesi en net olandır
    // (kaydırma konumu duraklar arasının ortasını geçince sıradakine döner); aradaki hat geçilen yol kadar dolar.
    if (rail) {
      const on = s > stopAt(0) - 0.55 && white < 0.2;
      if (on !== railOn) {
        railOn = on;
        rail.toggleAttribute('data-on', on);
      }
      const at = clamp(Math.round((s - stopAt(0)) / SCROLL.step), 0, stops - 1);
      if (at !== railAt) {
        if (railAt >= 0 && on) audio?.arrive(at);
        railAt = at;
        railStops.forEach((button, k) => {
          if (k === at) button.setAttribute('aria-current', 'step');
          else button.removeAttribute('aria-current');
          button.toggleAttribute('data-passed', k < at);
        });
      }
      railLinks.forEach((link, k) => {
        const fill = Math.round(clamp((s - stopAt(k)) / SCROLL.step) * 50) / 50;
        if (fill !== railFill[k]) {
          railFill[k] = fill;
          link.style.setProperty('--fill', String(fill));
        }
      });
    }
    if (soundButton && white < 0.2 !== soundOn) {
      soundOn = white < 0.2;
      soundButton.toggleAttribute('data-on', soundOn);
    }
    const light = white >= 0.5;
    if (light === dark) {
      // Sahne açık zemine döndü: tema sınıfı kalkar, üst çubuk da koyu yazıya geçer (fx.ts sınıfı izler).
      dark = !light;
      stage.classList.toggle('theme-dark', dark);
    }
    const sheet = ramp(0.8, 1, white);
    if (paper && sheet !== paperShown) {
      paperShown = sheet;
      paper.style.opacity = sheet.toFixed(3);
    }
  }

  // ---- döngü: yalnız bölüm görünürken ve sekme öndeyken ----------------------------------------------------
  const loop = (now: number) => {
    raf = 0;
    if (!running) return;
    tick(now);
    raf = requestAnimationFrame(loop);
  };
  const wake = () => {
    const should = visible && !document.hidden;
    if (should && !running) {
      running = true;
      last = performance.now();
      governor.rest();
      raf = requestAnimationFrame(loop);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
      audio?.wind(0);
    }
  };
  const seen = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    wake();
  });
  seen.observe(root);
  document.addEventListener('visibilitychange', wake);

  // ---- bakış girdileri ---------------------------------------------------------------------------------------
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    aimX = clamp((e.clientX / innerWidth) * 2 - 1, -1, 1);
    aimY = clamp((e.clientY / innerHeight) * 2 - 1, -1, 1);
  };
  const onLeave = () => {
    aimX = aimY = 0;
  };
  // Eğim: ilk okunan duruş "düz" sayılır. Olay hiç gelmezse (izin yok, algılayıcı yok) salınım sürer.
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    level ??= { gamma: e.gamma, beta: e.beta };
    aimX = clamp((e.gamma - level.gamma) / TILT, -1, 1);
    aimY = clamp((e.beta - level.beta) / TILT, -1, 1);
  };
  if (touch) addEventListener('deviceorientation', onTilt);
  else {
    addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
  }
  // Göstergedeki düğme, durağın okunduğu kaydırma konumuna götürür (sahne kaydırmayı yumuşak izlediği için
  // geçiş koridorun içinden akar).
  const onRail = (event: Event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-opening-rail-stop]');
    const k = button ? railStops.indexOf(button) : -1;
    if (k < 0) return;
    audio?.tick();
    scrollTo({ top: Math.round(top + stopAt(k) * height), behavior: 'smooth' });
  };
  rail?.addEventListener('click', onRail);
  const onSound = () => {
    if (audio && soundButton) soundButton.setAttribute('aria-pressed', String(audio.toggle()));
  };
  soundButton?.addEventListener('click', onSound);
  wake();

  return {
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      seen.disconnect();
      sizes.disconnect();
      document.removeEventListener('visibilitychange', wake);
      removeEventListener('deviceorientation', onTilt);
      removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      // Durağan düzene dönüş: sahnenin yazdığı satır içi stiller silinir.
      intro?.style.removeProperty('--exit');
      for (const el of lines) el.style.transform = el.style.opacity = el.style.filter = '';
      if (paper) paper.style.opacity = '';
      rail?.removeEventListener('click', onRail);
      soundButton?.removeEventListener('click', onSound);
      soundButton?.removeAttribute('data-on');
      audio?.wind(0);
      rail?.removeAttribute('data-on');
      delete root.dataset.gate;
      for (const button of railStops) {
        button.removeAttribute('aria-current');
        button.removeAttribute('data-passed');
      }
      for (const link of railLinks) link.style.removeProperty('--fill');
      stage.classList.add('theme-dark');
    },
  };
}

/** WebGL bağlamı kayboldu: çizici atılır, bağlam dönünce yeniden kurulur. */
export function dropRenderer(): void {
  renderer = null;
}
