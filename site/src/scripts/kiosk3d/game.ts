// İzleme oyunu: saha ekranındaki akışın durumu ve zaman çizelgesi. DOM'a ve çiziciye dokunmaz; saat ve
// bildirimler ev sahibinden (index.ts) gelir.
//   canlı izleme (bölüm, kamera) → kameraya dokunun ya da "Örnek ihlal": bant çıkar, anons çalar → "Kabul et" ya da
//   hoparlöre dokunun (birkaç saniye sonra kendiliğinden) → "Kabul edildi", kanıt kaydı → izlemeye dönüş.
// Canlandırmalar (dokunuş halkası, durum ışığı) saate bağlı saf işlevlerdir; doku yalnız
// durum değişince yeniden boyanır (host.repaint). Hareket azaltılmışsa (host.calm) her eylem anında sonuçlanır.
// Kendiliğinden gösteri de buradadır: aynı eylemleri sessizce (duyurusuz) ve beklemelerle oynar.
import type { Vec3 } from './math';
import { dot, translation } from './math';
import type { Model } from './model';
import type { Pose, Ripple } from './renderer';
import { type Action, CAMERAS, type Faces, PER_TAB, RULES, TABS, type UiState, initialState, itemCount } from './ui';

// Düğme etiketleri ve ekran okuyucu duyuruları (site Türkçe).
const SAY = {
  tab: (name: string) => `${name} bölümü`,
  alarm: (cam: string, rule: string) => `Uyarı: ${rule}, ${cam}. Anons çalıyor: ${RULES[rule]}`,
  back: 'İzlemeye dönüldü',
  paid: (no: number) => `Kabul edildi. Olay ${no} kanıt fotoğrafıyla kaydedildi`,
  torn: 'İzlemeye dönüldü, bütün kameralar normal',
  drawer: (_open: boolean) => '',
  reset: 'Sıfırlandı, bütün kameralar normal',
  pay: 'Örnek ihlal',
  take: 'İzlemeye dön',
};
const LANG = 'tr' as const;

export type By = 'user' | 'demo';
export type LightTone = 'accent' | 'wait' | 'ok';

export interface GameHost {
  /** Oyun saati (ms): yalnız model görünürken işler. */
  now(): number;
  /** Hareket azaltılmış mı. */
  calm(): boolean;
  /** Durum değişti: doku yeniden boyanmalı. */
  repaint(): void;
  /** Canlandırma başladı ya da zamanlayıcı kuruldu: kare döngüsü uyanmalı. */
  wake(): void;
  /** Kullanıcı eyleminin sonucu (aria-live satırı). */
  say(text: string): void;
  /** Sipariş durumu değişti (düğme etiketi, veri öznitelikleri). */
  change(): void;
  /** Modeli dinlenme açısından `yaw` kadar çevirip `ms` sonra bırakır (gösteri arkadaki ekranı gösterirken). */
  turn(yaw: number, ms: number): void;
}

export const TIMING = {
  /** Dokunulan kutucuğun vurgusu. */
  flashMs: 180,
  /** Boş adisyonda "Öde" titremesi: adım aralığı ve kaymalar (px). */
  shakeStepMs: 55,
  shake: [-10, 9, -7, 5, -2, 0],
  /** Kart okutulmazsa ödemenin kendiliğinden tamamlanması. */
  payAutoMs: 4200,
  /** Fiş: onaydan sonra bekleme, basılma süresi ve adım sayısı (yazıcı satır satır sürer). */
  printDelayMs: 260,
  printMs: 1250,
  printSteps: 9,
  /** Koparma ve yeni ucun gelmesi. */
  tearMs: 340,
  feedDelayMs: 160,
  feedMs: 260,
  /** Dokunuş halkası. */
  rippleMs: 420,
  /** Durum ışığının renk geçişi. */
  lightMs: 360,
  /** Çekmecenin açılıp kapanması. */
  drawerMs: 520,
} as const;

/** Gösterinin sırayla uyarı düşürdüğü kameralar (CAMERAS dizini); her turda bir sonraki. */
const DEMO_PICKS = [[0], [8], [13], [2], [20], [6]];
const DEMO = { stepMs: 1500, tabMs: 800, payMs: 1200, cardMs: 3600, readMs: 2600, restMs: 1800 };

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const unit = (t: number) => Math.min(1, Math.max(0, t));
const same = (a: Action, b: Action) => a.t === b.t && ('i' in a ? a.i : -1) === ('i' in b ? b.i : -1);

type PaperMode = 'stub' | 'print' | 'out' | 'tear' | 'feed';

export function createGame(model: Model, host: GameHost) {
  let state: UiState = initialState();
  let faces: Faces | null = null;
  let paper: { mode: PaperMode; t0: number; from: number } = { mode: 'stub', t0: 0, from: model.paper.stub };
  let ripple: { region: string; x: number; y: number; t0: number } | null = null;
  let light: { from: LightTone; to: LightTone; t0: number } = { from: 'accent', to: 'accent', t0: -1e9 };
  let drawer = { open: false, t0: -1e9 };
  /** Erişilebilir "Ürün ekle" düğmesinin sıradaki ürünü (sekme içi sıra). */
  let nextPick = 1;
  let demo = false;
  let demoRound = 0;
  let holdUntil = 0;

  // --- Zamanlayıcılar (oyun saatinde) -----------------------------------------------------------------------
  const timers: { at: number; tag: string; run: () => void }[] = [];
  const after = (ms: number, tag: string, run: () => void) => {
    timers.push({ at: host.now() + ms, tag, run });
    host.wake();
  };
  const cancel = (...tags: string[]) => {
    for (let i = timers.length - 1; i >= 0; i--) if (tags.includes(timers[i].tag)) timers.splice(i, 1);
  };

  const touch = () => {
    faces = null;
    host.repaint();
  };
  const setLight = (to: LightTone) => {
    if (light.to === to) return;
    light = { from: light.to, to, t0: host.calm() ? -1e9 : host.now() };
  };

  // --- Fiş ---------------------------------------------------------------------------------------------------
  /** Kâğıdın yuvadan dışarıda kalan boyu (m). */
  const paperOut = (now: number) => {
    const { length, stub } = model.paper;
    const k = (now - paper.t0) / (paper.mode === 'print' ? TIMING.printMs : TIMING.feedMs);
    if (paper.mode === 'out') return length;
    if (paper.mode === 'tear') return paper.from;
    if (paper.mode === 'feed') return stub * easeOut(unit(k));
    if (paper.mode === 'print') {
      // Yazıcı kâğıdı adım adım sürer: her adım kısa bir itiş ve bekleme.
      const at = unit(k) * TIMING.printSteps;
      const step = Math.min(TIMING.printSteps - 1, Math.floor(at));
      return paper.from + (length - paper.from) * ((step + easeOut(unit((at - step) * 1.6))) / TIMING.printSteps);
    }
    return stub;
  };
  const setPaper = (mode: PaperMode, from = model.paper.stub) => {
    paper = { mode, t0: host.now(), from };
    host.wake();
  };
  const printReceipt = () => {
    cancel('paper');
    if (host.calm()) return setPaper('out');
    // Onaydan kısa süre sonra yazıcı çalışır; o ana dek yuvada yalnız uç görünür.
    setPaper('stub');
    after(TIMING.printDelayMs, 'paper', () => {
      setPaper('print');
      after(TIMING.printMs, 'paper', () => setPaper('out'));
    });
  };
  /** Fişi koparır; kâğıt gidince doku boşalır ve yuvadan yeni uç gelir. */
  const tearReceipt = () => {
    // Kâğıt zaten gidiyorsa süren canlandırma işini bitirir.
    if (paper.mode === 'tear' || paper.mode === 'feed') return;
    cancel('paper');
    const blank = () => {
      state.printed = null;
      touch();
    };
    if (paper.mode === 'stub') return blank();
    if (host.calm()) {
      blank();
      return setPaper('stub');
    }
    setPaper('tear', paperOut(host.now()));
    after(TIMING.tearMs, 'paper', () => {
      blank();
      paper = { mode: 'feed', t0: host.now() + TIMING.feedDelayMs, from: 0 };
      after(TIMING.feedDelayMs + TIMING.feedMs, 'paper', () => setPaper('stub'));
    });
  };

  // --- Eylemler ----------------------------------------------------------------------------------------------
  const can = (action: Action): boolean => {
    if (action.t === 'drawer') return !!model.drawer;
    if (action.t === 'tab') return state.phase === 'order' && action.i !== state.tab;
    if (action.t === 'add' || action.t === 'pay') return state.phase === 'order';
    if (action.t === 'back' || action.t === 'card') return state.phase === 'pay';
    return state.phase === 'done';
  };

  const newOrder = (advance: boolean) => {
    state = { ...state, phase: 'order', tab: 0, counts: CAMERAS.map(() => 0), orderNo: state.orderNo + (advance ? 1 : 0), flash: -1, shake: 0, cam: -1 };
    nextPick = 0;
    setLight('ok');
  };
  const setDrawer = (open: boolean) => {
    if (!model.drawer || drawer.open === open) return;
    drawer = { open, t0: host.calm() ? -1e9 : host.now() };
    host.wake();
  };

  const act = (action: Action, by: By): boolean => {
    if (!can(action)) return false;
    const say = (text: string) => by === 'user' && host.say(text);
    switch (action.t) {
      case 'tab':
        state.tab = action.i;
        nextPick = 0;
        say(SAY.tab(TABS[action.i]));
        break;
      case 'add':
      case 'pay': {
        // Kameraya dokunmak (ya da "Örnek ihlal") o kamerada kuralı bozar: bant çıkar, anons çalar.
        const index = action.t === 'add' ? action.i : state.tab * PER_TAB + (nextPick++ % PER_TAB);
        state.counts[index]++;
        state.cam = index;
        cancel('flash');
        if (!host.calm()) {
          state.flash = index;
          after(TIMING.flashMs, 'flash', () => {
            state.flash = -1;
            touch();
          });
        }
        state.phase = 'pay';
        setLight('accent');
        after(TIMING.payAutoMs, 'auto', () => act({ t: 'card' }, by));
        say(SAY.alarm(CAMERAS[index][0], CAMERAS[index][1]));
        break;
      }
      case 'back':
        cancel('auto');
        state.phase = 'order';
        setLight('accent');
        say(SAY.back);
        break;
      case 'card':
        cancel('auto');
        state.printed = { no: state.orderNo, lines: state.counts.filter(Boolean).length, total: itemCount(state) };
        state.phase = 'done';
        setLight('ok');
        printReceipt();
        setDrawer(true);
        say(SAY.paid(state.orderNo));
        break;
      case 'tear':
        tearReceipt();
        newOrder(true);
        setDrawer(false);
        say(SAY.torn);
        break;
      case 'drawer':
        setDrawer(!drawer.open);
        say(SAY.drawer(drawer.open));
        host.change();
        return true;
    }
    touch();
    host.change();
    return true;
  };

  /** Bir yüzün (x, y) noktasına dokunma. Karşılığı varsa halkayı başlatır ve eylemi uygular. */
  const tap = (name: string, x: number, y: number, by: By): boolean => {
    const face = api.faces()[name];
    if (!face) return name === 'drawer' && act({ t: 'drawer' }, by);
    const hit = face.hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    if (!hit || !can(hit.action)) return false;
    if (!host.calm()) ripple = { region: name, x, y, t0: host.now() };
    return act(hit.action, by);
  };
  const hover = (name: string, x: number, y: number): boolean => {
    const face = api.faces()[name];
    if (!face) return name === 'drawer';
    const hit = face.hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    return !!hit && can(hit.action);
  };

  // --- Gösteri -----------------------------------------------------------------------------------------------
  /** Eylemin ekrandaki yerine dokunur (halka oradan çıkar). */
  const demoTap = (action: Action) => {
    const all = api.faces();
    const order = Object.keys(all);
    for (const name of order) {
      const hit = all[name]?.hits.find((h) => same(h.action, action));
      if (hit) return tap(name, hit.x + hit.w / 2, hit.y + hit.h / 2, 'demo');
    }
    return act(action, 'demo');
  };
  const playDemo = (fresh: boolean) => {
    const steps: [number, () => void][] = [];
    if (fresh || state.phase !== 'order') steps.push([0, () => reset('demo')]);
    const [index] = DEMO_PICKS[demoRound % DEMO_PICKS.length];
    demoRound++;
    const wanted = Math.floor(index / PER_TAB);
    let tab = fresh || state.phase !== 'order' ? 0 : state.tab;
    if (wanted !== tab) {
      steps.push([DEMO.tabMs, () => demoTap({ t: 'tab', i: wanted })]);
      tab = wanted;
    }
    steps.push([DEMO.stepMs, () => demoTap({ t: 'add', i: index })]);
    steps.push([DEMO.cardMs, () => demoTap({ t: 'card' })]);
    steps.push([DEMO.readMs, () => demoTap({ t: 'tear' })]);
    steps.push([DEMO.restMs, () => playDemo(false)]);

    const run = (i: number) => {
      const [wait, step] = steps[i];
      const fire = () => {
        if (!demo) return;
        // İmleç modelin üstünde geziniyorsa adım bekler.
        const now = host.now();
        if (now < holdUntil) return after(holdUntil - now + 300, 'demo', fire);
        step();
        if (demo && i + 1 < steps.length) run(i + 1);
      };
      after(wait, 'demo', fire);
    };
    run(0);
  };

  const reset = (by: By) => {
    cancel('auto', 'flash', 'shake');
    const paid = state.phase === 'done';
    tearReceipt();
    newOrder(paid);
    setDrawer(false);
    if (by === 'user') host.say(SAY.reset);
    touch();
    host.change();
  };

  const api = {
    get state(): Readonly<UiState> {
      return state;
    },
    get demo() {
      return demo;
    },
    get paper(): PaperMode {
      return paper.mode;
    },
    get drawerOpen() {
      return drawer.open;
    },
    faces: (): Faces => (faces ??= model.faces(state)),
    can,
    act,
    tap,
    hover,
    reset,
    after,
    cancel,

    /** Sıradaki bölüme geçer (erişilebilir düğme). Uyarı ya da kabul ekranındaysa önce izlemeye döner. */
    addNext(by: By) {
      if (state.phase === 'pay') act({ t: 'card' }, 'demo');
      if (state.phase === 'done') act({ t: 'tear' }, 'demo');
      return act({ t: 'tab', i: (state.tab + 1) % TABS.length }, by);
    },
    /** Akışın sıradaki adımı: örnek ihlal → kabul et → izlemeye dön. */
    primary: (by: By) => act({ t: state.phase === 'order' ? 'pay' : state.phase === 'pay' ? 'card' : 'tear' }, by),
    primaryLabel: () => (state.phase === 'order' ? SAY.pay : state.phase === 'pay' ? model.payStep[LANG] : SAY.take),

    startDemo(fresh: boolean) {
      if (demo) return;
      demo = true;
      host.change();
      playDemo(fresh);
    },
    stopDemo() {
      if (!demo) return;
      demo = false;
      cancel('demo');
      host.change();
    },
    /** Gösterinin sıradaki adımını en az `ms` erteler. */
    hold(ms: number) {
      holdUntil = Math.max(holdUntil, host.now() + ms);
    },

    /** Vadesi gelen zamanlayıcıları sırayla çalıştırır. */
    tick() {
      for (let guard = 0; guard < 64; guard++) {
        const now = host.now();
        let next = -1;
        for (let i = 0; i < timers.length; i++) if (timers[i].at <= now && (next < 0 || timers[i].at < timers[next].at)) next = i;
        if (next < 0) return;
        timers.splice(next, 1)[0].run();
      }
    },
    /** En yakın zamanlayıcıya kalan süre (ms); yoksa Infinity. */
    dueIn() {
      const now = host.now();
      return timers.reduce((min, timer) => Math.min(min, Math.max(0, timer.at - now)), Infinity);
    },
    /** Kare kare çizilmesi gereken bir canlandırma sürüyor mu. */
    busy() {
      const now = host.now();
      return (
        (!!ripple && now - ripple.t0 < TIMING.rippleMs) ||
        paper.mode === 'print' || paper.mode === 'tear' || (paper.mode === 'feed' && now >= paper.t0) ||
        now - light.t0 < TIMING.lightMs ||
        now - drawer.t0 < TIMING.drawerMs
      );
    },

    /** Hareketli gövdelerin o anki duruşu. */
    poses(): Record<string, Pose> {
      const now = host.now();
      const { slot, dir, length, dyn } = model.paper;
      const shift = paperOut(now) - length;
      const at: Vec3 = [dir[0] * shift, dir[1] * shift, dir[2] * shift];
      let alpha = 1;
      if (paper.mode === 'tear') {
        // Kâğıt çekilir: çıkış yönünde biraz kayar, düşerken solar.
        const k = unit((now - paper.t0) / TIMING.tearMs);
        const pull = 0.05 * easeOut(k);
        at[0] += dir[0] * pull;
        at[1] += dir[1] * pull - 0.06 * k * k;
        at[2] += dir[2] * pull + 0.02 * k * k;
        alpha = 1 - k * k;
      }
      const poses: Record<string, Pose> = {
        [dyn]: { matrix: translation(...at), clip: [dir[0], dir[1], dir[2], -dot(dir, slot)], alpha, hidden: paper.mode === 'feed' && now < paper.t0 },
      };
      if (model.drawer) {
        const k = easeOut(unit((now - drawer.t0) / TIMING.drawerMs));
        const out = model.drawer.travel * (drawer.open ? k : 1 - k);
        poses[model.drawer.dyn] = { matrix: translation(model.drawer.dir[0] * out, model.drawer.dir[1] * out, model.drawer.dir[2] * out) };
      }
      return poses;
    },
    /** Dokunuş halkası (atlas pikseli) ya da null. */
    ripple(color: Ripple['color']): Ripple | null {
      if (!ripple) return null;
      const k = (host.now() - ripple.t0) / TIMING.rippleMs;
      const box = model.atlas.regions[ripple.region];
      if (k >= 1 || !box) return (ripple = null);
      return {
        x: box.x + ripple.x,
        y: box.y + ripple.y,
        radius: 8 + 46 * easeOut(k),
        alpha: 0.9 * (1 - k) ** 1.4,
        box: [box.x, box.y, box.x + box.w, box.y + box.h],
        color,
      };
    },
    /** Durum ışığı: iki ton ve aralarındaki karışım (0-1). */
    light() {
      return { from: light.from, to: light.to, mix: unit((host.now() - light.t0) / TIMING.lightMs) };
    },
  };
  return api;
}

export type Game = ReturnType<typeof createGame>;
