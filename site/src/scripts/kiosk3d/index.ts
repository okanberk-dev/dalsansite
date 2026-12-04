// Kiosk3D denetleyicisi: sayfadaki her [data-kiosk3d] kökü için çiziciyi kurar, etkileşimi ve sipariş oyununu yönetir.
//   - Görünüme yaklaşınca kurulur, yalnız görünürken ve sekme öndeyken çizer. Kare döngüsü yalnız bir canlandırma
//     sürerken döner (sürükleme, yay, salınım, halka); boştayken sıradaki zamanlayıcıya kadar uyur.
//   - Sürükleme yatayda döndürür (farede dikey sürükleme bakışı da eğer); bırakınca model yay gibi salınarak
//     dinlenme açısına döner. Sol/sağ ok tuşları döndürür, Home sıfırlar. Dokunmada dikey kaydırma sayfaya kalır
//     (CSS: touch-action: pan-y).
//   - Tıklama (≤ 6 px, ≤ 400 ms): işaretçiden geçen ışın modelin tıklanabilir yüzleriyle kesiştirilir (hit.ts),
//     sonuç oyuna dokunuş olarak gider (game.ts): bölüm, kamera, "Örnek ihlal", "Kabul et", hoparlör. Tıklanabilir
//     yerin üstünde kökte data-hot belirir (imleç).
//   - Ekran dokusu yalnız oyunun durumu değişince yeniden boyanır.
//   - Kendiliğinden gösteri: model görünürken ve bir süredir dokunulmamışsa akışı oyun kendi oynar; dokununca
//     durur, bir süre sonra baştan başlar. Kökteki [data-kiosk3d-demo] düğmesi gösteriyi kalıcı durdurur.
//   - Modelin altındaki düğmeler ([data-kiosk3d-act]) aynı akışı klavyeyle oynatır; sonuç [data-kiosk3d-live]
//     satırına yazılır (aria-live).
//   - Hareket azaltılmışsa tek durağan kare çizilir: salınım, gösteri ve canlandırmalar kapalıdır; tıklamalar
//     anında sonuç verir.
//   - WebGL2 yoksa kök data-nogl alır; bağlam kaybolursa data-mode="live" kalkar: durağan SVG görünür kalır.
// Kök öğe durumu dışarıya da bildirir: data-phase (order | pay | done), data-count, data-total, data-order,
// data-paper, data-demo ve her değişimde `kiosk3d:change` olayı (detail: { phase, count, total, order, demo }).
import { type GameHost, type LightTone, createGame } from './game';
import { pick } from './hit';
import { clamp } from './math';
import { ASPECT, MODELS, type ModelName } from './model';
import { type Palette, type Renderer, type Rgb, createRenderer } from './renderer';
import { TONES, type Tone, itemCount, money, paintAtlas, totalOf } from './ui';

const MOTION = {
  /** En çok piksel oranı; yavaş çizicide 1'e iner. */
  maxPixelRatio: 2,
  /** Yay: sertlik ve sönüm (sönüm oranı ≈ 0,4: iki üç salınımda durur). */
  stiffness: 7,
  damping: 2.1,
  /** Sürükleme duyarlılığı (radyan / piksel). */
  dragYaw: 0.0085,
  dragElevation: 0.0035,
  /** Boştaki hafif salınım: genlik (radyan) ve tur süresi (sn). */
  swayAmplitude: 0.09,
  swayPeriod: 9,
  /** İmleç üstündeyken ve dokunuştan sonra salınım bu kadar süre durur: hedefler elin altından kaymasın. */
  swayRestMs: 4000,
  /** Boştayken kare aralığı (ms): yaklaşık 30 kare/sn. */
  idleFrameMs: 32,
  /** Ok tuşu adımı ve tuşla verilen açının bırakılma süresi. */
  keyStep: 0.35,
  keyHoldMs: 4000,
  /** Kare aralığının ortancası bunu aşarsa (yazılım çizici) düşük güç kipine geçilir. */
  slowFrameMs: 50,
} as const;
/** Tıklama eşiği: işaretçi bundan az oynadıysa ve bu sürede kalktıysa sürükleme değil dokunuştur. */
const TAP = { px: 6, ms: 400 } as const;
/** Gösteri: ilk başlama, dokunuştan sonra yeniden başlama ve imleç üstündeyken bekleme süreleri (ms). */
const DEMO = { startMs: 1500, resumeMs: 9000, hoverHoldMs: 1800 } as const;
/** Hız ölçümü: toplanan kare sayısı ve baştan atılanlar. */
const SAMPLES = 30;
const SKIPPED = 6;
const LIGHTS: Record<LightTone, string> = { accent: '--k-accent', wait: '--k-wait', ok: '--k-ok' };

/** CSS rengini (değişken, color-mix…) 0-1 sRGB üçlüsüne çözer: tarayıcıya boyatıp geri okur. */
function colorReader(root: HTMLElement) {
  const probe = document.createElement('i');
  probe.style.display = 'none';
  root.append(probe);
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const css = (variable: string) => {
    probe.style.color = `var(${variable})`;
    return getComputedStyle(probe).color;
  };
  const rgb = (variable: string): Rgb => {
    if (!ctx) return [0, 0, 0];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css(variable);
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
  };
  return { css, rgb, done: () => probe.remove() };
}

/** Ekran teması düğmeleri (koyu / beyaz). WebGL olmasa da çalışır: durağan SVG renkleri aynı değişkenlerden okur. */
function bindScreenToggle(root: HTMLElement) {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-kiosk3d-screen]')];
  for (const button of buttons) {
    button.addEventListener('click', () => {
      root.dataset.screen = button.dataset.kiosk3dScreen ?? 'dark';
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    });
  }
}

function setup(root: HTMLElement) {
  bindScreenToggle(root);
  const stage = root.querySelector<HTMLElement>('[data-kiosk3d-stage]');
  const canvas = root.querySelector<HTMLCanvasElement>('canvas');
  const model = MODELS[root.dataset.model as ModelName] ?? MODELS.kiosk;
  const atlas = document.createElement('canvas');
  atlas.width = model.atlas.width;
  atlas.height = model.atlas.height;
  const atlasCtx = atlas.getContext('2d');
  if (!stage || !canvas || !atlasCtx || typeof WebGL2RenderingContext === 'undefined') {
    root.dataset.nogl = '';
    return;
  }

  const interactive = root.dataset.interactive !== 'false';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const live = root.querySelector<HTMLElement>('[data-kiosk3d-live]');
  const primary = root.querySelector<HTMLButtonElement>('[data-kiosk3d-act="next"]');
  const demoButton = root.querySelector<HTMLButtonElement>('[data-kiosk3d-demo]');

  let renderer: Renderer | null = null;
  let tones: Record<Tone, string> | null = null;
  let lights: Record<LightTone, Rgb> | null = null;
  let ink: Rgb = [1, 1, 1];
  let font = 'sans-serif';
  let started = false;
  let visible = false;
  let frame = 0;
  let sleep = 0;
  let dirty = true;
  /** Doku eskidi: sıradaki karede yeniden boyanır. */
  let stale = true;
  let lowPower = false;

  // Oyun saati: yalnız model çizilebilirken (görünür, sekme önde) işler.
  let clockBase = 0;
  let clockFrom = 0;
  let running = false;
  const gameNow = () => clockBase + (running ? performance.now() - clockFrom : 0);
  const syncClock = () => {
    const on = !!renderer && visible && !document.hidden;
    if (on === running) return;
    if (on) clockFrom = performance.now();
    else clockBase = gameNow();
    running = on;
  };

  // Duruş.
  let yaw = model.restYaw;
  let yawSpeed = 0;
  let elevation = model.camera.elevation;
  let elevationSpeed = 0;
  let keyYaw = 0;
  let keyUntil = 0;
  let dragging = false;
  let settling = false;
  let pointer = -1;
  let lastX = 0;
  let lastY = 0;
  let lastMove = 0;
  let downX = 0;
  let downY = 0;
  let downAt = 0;
  let travel = 0;
  let lastFrame = 0;
  let lastDraw = 0;
  let swayClock = 0;
  let swayGain = 1;
  /** Son dokunuş ya da imleç hareketi (salınımı dinlendirir). */
  let lastNear = -1e9;
  const samples: number[] = [];

  // Gösteri.
  let touched = false;
  let paused = false;

  const queue = () => {
    if (!frame && running) frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    dirty = true;
    lastFrame = 0;
    queue();
  };

  const host: GameHost = {
    now: gameNow,
    calm: () => reduced.matches,
    repaint: () => {
      stale = true;
      wake();
    },
    wake: queue,
    say: (text) => {
      if (!live) return;
      // Aynı cümle art arda gelirse de okunsun diye satır önce boşaltılır.
      live.textContent = '';
      setTimeout(() => (live.textContent = text), 40);
    },
    change: () => syncControls(),
    turn: (delta, ms) => {
      keyYaw = delta;
      keyUntil = performance.now() + ms;
      wake();
    },
  };
  const game = createGame(model, host);

  function syncControls() {
    const { state } = game;
    const detail = { phase: state.phase, count: itemCount(state), total: totalOf(state), order: state.orderNo, demo: game.demo };
    root.dataset.phase = detail.phase;
    root.dataset.count = String(detail.count);
    root.dataset.total = money(detail.total);
    root.dataset.order = String(detail.order);
    root.dataset.paper = game.paper;
    root.dataset.demo = game.demo ? 'on' : paused ? 'paused' : 'off';
    if (model.drawer) root.dataset.drawer = game.drawerOpen ? 'open' : 'closed';
    if (primary && primary.textContent !== game.primaryLabel()) primary.textContent = game.primaryLabel();
    root.dispatchEvent(new CustomEvent('kiosk3d:change', { bubbles: true, detail }));
  }

  const armDemo = (ms: number) => {
    game.cancel('idle');
    if (paused) return;
    game.after(ms, 'idle', () => {
      if (reduced.matches || paused) return;
      // Klavyeyle içeride gezinen birinin siparişi silinmesin.
      if (root.querySelector(':focus-visible')) return armDemo(DEMO.resumeMs);
      game.startDemo(touched);
    });
  };
  /** Kullanıcı modele dokundu: gösteri durur, bir süre sonra baştan başlar. */
  const interact = () => {
    touched = true;
    lastNear = performance.now();
    game.stopDemo();
    armDemo(DEMO.resumeMs);
  };

  const readColors = () => {
    const read = colorReader(root);
    tones = Object.fromEntries((Object.keys(TONES) as Tone[]).map((tone) => [tone, read.css(TONES[tone])])) as Record<Tone, string>;
    lights = { accent: read.rgb(LIGHTS.accent), wait: read.rgb(LIGHTS.wait), ok: read.rgb(LIGHTS.ok) };
    ink = read.rgb(TONES.ink);
    return read;
  };
  const paint = () => {
    if (!renderer || !tones) return;
    paintAtlas(atlasCtx, model.atlas, game.faces(), tones, font);
    renderer.setTexture(atlas);
    stale = false;
    dirty = true;
  };
  const repaint = () => {
    stale = true;
    wake();
  };

  // Ekran teması değişince (data-screen) arayüz renkleri yeniden okunur, doku yeniden boyanır.
  new MutationObserver(() => {
    if (!renderer) return;
    readColors().done();
    repaint();
  }).observe(root, { attributes: true, attributeFilter: ['data-screen'] });

  const resize = () => {
    if (!renderer) return;
    const width = stage.clientWidth;
    if (!width) return;
    const ratio = Math.min(devicePixelRatio || 1, lowPower ? 1 : MOTION.maxPixelRatio);
    renderer.resize(Math.round(width * ratio), Math.round((width / ASPECT) * ratio));
    dirty = true;
  };

  const draw = (now: number) => {
    if (!renderer || renderer.isLost()) return;
    const still = reduced.matches;
    const { phase } = game.state;
    const glow = game.light();
    const a = lights?.[glow.from];
    const b = lights?.[glow.to];
    renderer.draw({
      yaw,
      elevation,
      // Durum ışığı: sipariş alırken ağır ağır soluklanır, kart beklerken hızlanır, onayda sabit yanar.
      pulse: still || phase === 'done' ? 1 : 0.5 + 0.5 * Math.sin(now / (phase === 'pay' ? 240 : 900)),
      light: a && b ? [a[0] + (b[0] - a[0]) * glow.mix, a[1] + (b[1] - a[1]) * glow.mix, a[2] + (b[2] - a[2]) * glow.mix] : undefined,
      poses: game.poses(),
      ripple: game.ripple(ink),
    });
    dirty = false;
    lastDraw = now;
    if (root.dataset.mode !== 'live') root.dataset.mode = 'live';
  };

  function tick(now: number) {
    frame = 0;
    if (!renderer || !running) return;
    const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    const still = reduced.matches;

    game.tick();
    if (stale) paint();
    if (root.dataset.paper !== game.paper) root.dataset.paper = game.paper;

    if (!dragging && !still) {
      if (keyYaw && now > keyUntil) keyYaw = 0;
      // İmleç üstündeyken ve dokunuştan sonra salınım kısılır, sonra yumuşakça geri gelir.
      const resting = lowPower || now - lastNear < MOTION.swayRestMs;
      swayGain += ((resting ? 0 : 1) - swayGain) * Math.min(1, dt * 2.5);
      const sway = swayGain * MOTION.swayAmplitude * Math.sin((swayClock / MOTION.swayPeriod) * Math.PI * 2);
      swayClock += dt;
      const target = model.restYaw + keyYaw + sway;
      yawSpeed += (-MOTION.stiffness * (yaw - target) - MOTION.damping * yawSpeed) * dt;
      yaw += yawSpeed * dt;
      elevationSpeed += (-MOTION.stiffness * (elevation - model.camera.elevation) - MOTION.damping * 1.6 * elevationSpeed) * dt;
      elevation += elevationSpeed * dt;
    }

    settling = !still && (Math.abs(yawSpeed) > 0.02 || Math.abs(elevationSpeed) > 0.02 || Math.abs(yaw - model.restYaw - keyYaw) > 0.12 || Math.abs(elevation - model.camera.elevation) > 0.01);
    const active = dragging || settling || game.busy();
    // Boştayken (yalnız hafif salınım ve durum ışığı) her kare çizilmez; düşük güç kipinde hiç çizilmez.
    if (dirty || active || (!still && !lowPower && now - lastDraw >= MOTION.idleFrameMs)) {
      const before = lastDraw;
      draw(now);
      // İlk karelerde hız ölçülür: yazılım çizicide çözünürlük ve boştaki salınım kısılır.
      if (!lowPower && before && samples.length < SAMPLES) {
        samples.push(now - before);
        // Sayfa yüklenirken takılan ilk kareler sayılmaz; ortanca birkaç uzun kareye aldırmaz.
        if (samples.length === SAMPLES && samples.slice(SKIPPED).sort((x, y) => x - y)[(SAMPLES - SKIPPED) >> 1] > MOTION.slowFrameMs) {
          lowPower = true;
          resize();
        }
      }
    }

    // Bir canlandırma sürüyorsa sıradaki kare istenir; yoksa döngü sıradaki zamanlayıcıya kadar uyur.
    if (dirty || active || stale || (!still && !lowPower)) return queue();
    const due = Math.min(game.dueIn(), keyYaw ? Math.max(0, keyUntil - now) : Infinity);
    clearTimeout(sleep);
    if (due < Infinity) sleep = window.setTimeout(queue, due + 4);
  }

  const start = () => {
    if (renderer) return;
    const read = readColors();
    const ground = read.rgb('--background-default');
    const palette: Palette = {
      materials: { body: read.rgb('--k-body'), trim: read.rgb('--k-trim'), glass: read.rgb('--k-glass'), accent: read.rgb('--k-accent'), slot: read.rgb('--k-slot') },
      key: read.rgb('--k-key'),
      rim: read.rgb('--k-rim'),
      glow: read.rgb('--k-glow'),
      dark: ground[0] + ground[1] + ground[2] < 1.2,
    };
    font = getComputedStyle(root).fontFamily || font;
    read.done();
    renderer = createRenderer(canvas, palette, model);
    if (!renderer) {
      root.dataset.nogl = '';
      return;
    }
    syncClock();
    resize();
    syncControls();
    repaint();
    if (!reduced.matches) armDemo(DEMO.startMs);
  };

  // Bağlam kaybı: durağan çizime dön; geri gelirse yeniden kur.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    renderer = null;
    syncClock();
    delete root.dataset.mode;
  });
  canvas.addEventListener('webglcontextrestored', start);

  // Yazı tipi sonradan yüklenirse ekran dokusu yeniden çizilir.
  document.fonts?.load('600 34px "Space Grotesk Variable"').then(repaint, () => {});
  document.fonts?.ready.then(repaint, () => {});

  new ResizeObserver(() => {
    resize();
    queue();
  }).observe(stage);
  new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting && !started) {
        started = true;
        // İlk boyamayı geciktirmemek için kurulum tarayıcı boşken yapılır.
        if (typeof requestIdleCallback === 'function') requestIdleCallback(start, { timeout: 1200 });
        else setTimeout(start, 200);
      }
    },
    { rootMargin: '50% 0px' },
  ).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncClock();
    if (visible) wake();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => {
    syncClock();
    if (!document.hidden) wake();
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) game.stopDemo();
    else armDemo(DEMO.startMs);
    wake();
  });

  // Gösteriyi durdur / oynat.
  demoButton?.addEventListener('click', () => {
    paused = !paused;
    demoButton.setAttribute('aria-pressed', String(paused));
    demoButton.setAttribute('aria-label', paused ? 'Gösteriyi oynat' : 'Gösteriyi durdur');
    game.stopDemo();
    game.cancel('idle');
    if (!paused) armDemo(400);
    syncControls();
  });

  if (!interactive) return;

  // Erişilebilir eşdeğer: modelin altındaki düğmeler aynı akışı oynatır.
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-kiosk3d-act]')) {
    button.addEventListener('click', () => {
      if (!renderer) return;
      interact();
      const kind = button.dataset.kiosk3dAct;
      if (kind === 'add') game.addNext('user');
      else if (kind === 'next') game.primary('user');
      else game.reset('user');
    });
  }

  const pickAt = (clientX: number, clientY: number) => {
    const box = stage.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const ndc: [number, number] = [((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2];
    return pick(model, { yaw, elevation, aspect: box.width / box.height }, ndc, game.poses());
  };
  const setHot = (hot: boolean) => {
    if (hot !== root.hasAttribute('data-hot')) root.toggleAttribute('data-hot', hot);
  };

  const release = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== pointer) return;
    dragging = false;
    delete root.dataset.dragging;
    // Kısa yoldan dönsün: açı dinlenme açısının ±180° çevresine sarılır.
    const turn = Math.PI * 2;
    yaw = model.restYaw + ((((yaw - model.restYaw + Math.PI) % turn) + turn) % turn) - Math.PI;
    if (performance.now() - lastMove > 120) yawSpeed = 0;
    swayClock = 0;
    lastNear = performance.now();
    wake();
  };
  stage.addEventListener('pointerdown', (event) => {
    if (!renderer || (event.pointerType === 'mouse' && event.button !== 0)) return;
    interact();
    dragging = true;
    pointer = event.pointerId;
    lastX = downX = event.clientX;
    lastY = downY = event.clientY;
    lastMove = downAt = performance.now();
    travel = 0;
    yawSpeed = elevationSpeed = 0;
    keyYaw = 0;
    root.dataset.dragging = '';
    stage.setPointerCapture?.(event.pointerId);
    wake();
  });
  stage.addEventListener('pointermove', (event) => {
    if (!renderer) return;
    if (!dragging) {
      // Gezinen imleç: tıklanabilir yerde imleç değişir, gösteri bekler, salınım dinlenir.
      if (event.pointerType !== 'mouse') return;
      const hit = pickAt(event.clientX, event.clientY);
      setHot(!!hit && game.hover(hit.name, hit.x, hit.y));
      lastNear = performance.now();
      game.hold(DEMO.hoverHoldMs);
      return;
    }
    if (event.pointerId !== pointer) return;
    const now = performance.now();
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    const dt = Math.max(0.008, (now - lastMove) / 1000);
    lastX = event.clientX;
    lastY = event.clientY;
    lastMove = now;
    travel = Math.max(travel, Math.hypot(event.clientX - downX, event.clientY - downY));
    yaw += dx * MOTION.dragYaw;
    // Bırakınca model aynı yönde biraz daha dönüp yaya teslim olur.
    yawSpeed = clamp(0.6 * yawSpeed + (0.4 * dx * MOTION.dragYaw) / dt, -6, 6);
    if (event.pointerType !== 'touch') {
      elevation = clamp(elevation + dy * MOTION.dragElevation, model.camera.minElevation, model.camera.maxElevation);
    }
    wake();
  });
  stage.addEventListener('pointerup', (event) => {
    const tapped = dragging && event.pointerId === pointer && travel <= TAP.px && performance.now() - downAt <= TAP.ms;
    release(event);
    if (!tapped) return;
    yawSpeed = 0;
    const hit = pickAt(event.clientX, event.clientY);
    if (hit) game.tap(hit.name, hit.x, hit.y, 'user');
    if (event.pointerType === 'mouse') {
      const after = pickAt(event.clientX, event.clientY);
      setHot(!!after && game.hover(after.name, after.x, after.y));
    }
  });
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('lostpointercapture', release);
  stage.addEventListener('pointerleave', () => setHot(false));

  stage.addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!step && event.key !== 'Home') return;
    event.preventDefault();
    keyYaw = step ? clamp(keyYaw + step * MOTION.keyStep, -Math.PI, Math.PI) : 0;
    keyUntil = performance.now() + MOTION.keyHoldMs;
    if (reduced.matches) {
      yaw = model.restYaw + keyYaw;
      yawSpeed = 0;
    }
    wake();
  });
}

document.querySelectorAll<HTMLElement>('[data-kiosk3d]').forEach(setup);
