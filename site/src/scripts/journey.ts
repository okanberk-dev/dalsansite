// Yolculuk bölümünün (src/components/home/Journey.astro) mantığı.
// Referans davranışı: kaydırma ilerlemesi dört aşamaya bölünür; üstteki ray yaylarla sola kayar, aktif aşamanın
// etiketi tutulurken sağa esner, sahne katmanları aşamaya göre açılıp kapanır, son aşamada sayılar artar.
// Tek requestAnimationFrame döngüsü yayları, yazma efektini ve sayaçları birlikte yürütür; bölüm görünürken çalışır
// (IntersectionObserver). Dar ekranda ve kısa pencerede kaydırma yerine etiketlere dokunulur. Hareket azaltılmışsa
// betik hiçbir şey oynatmaz: CSS dört aşamayı alt alta, durağan gösterir.

// Sekme düzeni: dar ekran ya da kısa pencere (Journey.astro'daki sekme kurallarıyla aynı sorgu).
const NARROW = '(max-width: 767px), (max-height: 760px)';
const REDUCE = '(prefers-reduced-motion: reduce)';

type Mode = 'stack' | 'tabs' | 'scroll';
interface Spring { stiffness: number; damping: number }

// Yay sabitleri: ray konumu, turuncu dolgu, etiket esnemesi.
const SPRING_POS: Spring = { stiffness: 170, damping: 15 };
const SPRING_FILL: Spring = { stiffness: 120, damping: 10 };
const SPRING_LABEL: Spring = { stiffness: 120, damping: 12 };
// Zaman düzeni (ekran yüksekliği cinsinden): bekleme, geçiş, son aşamanın beklemesi, çıkış.
const HOLD = 0.8;
const MOVE = 0.6;
const LAST = 1.1;
const EXIT = 0.4;
// Beklerken dolgu, aktif noktadan bir sonraki aralığın bu kadarına kadar ilerler.
const LEAD = 0.24;
// Çıkışta sahne bu kadar söner.
const FADE = 0.7;
// Yazma efekti: harf başına milisaniye.
const KEYSTROKE = 36;
// Sayılar son aşamada (panoda) artar; süreler --duration-slow'un katıdır.
const LIVE_STAGE = 3;
const MOVE_SPAN = 1;
const GROW_SPAN = 3;
const NUMBER = /\d+(?:[.,]\d+)?/;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const pull = (x: number, v: number, target: number, spring: Spring) => (target - x) * spring.stiffness - v * spring.damping;

/** Kaydırma ilerlemesini (0-1) ray konumuna, dolguya ve çıkış oranına çevirir. */
function createPlan(count: number) {
  const total = (count - 1) * (HOLD + MOVE) + LAST + EXIT;
  const hold = HOLD / total;
  const move = MOVE / total;
  const exit = EXIT / total;
  const holdStart = (index: number) => index * (hold + move);
  return {
    holdStart,
    at(progress: number) {
      const p = clamp01(progress);
      const index = Math.min(count - 1, Math.floor(p / (hold + move)));
      const held = clamp01((p - holdStart(index)) / hold);
      const moved = index < count - 1 ? clamp01((p - holdStart(index) - hold) / move) : 0;
      const pos = index + smooth(moved);
      return { pos, fill: Math.max(pos, index + LEAD * held), exit: clamp01((p - 1 + exit) / exit) };
    },
  };
}

function init(root: HTMLElement) {
  const scene = root.querySelector<HTMLElement>('[data-jr-scene]');
  const rail = root.querySelector<HTMLElement>('[data-jr-rail]');
  const box = root.querySelector<HTMLElement>('[data-jr-box]');
  if (!scene || !rail || !box) return;

  const ticks = [...root.querySelectorAll<HTMLElement>('[data-at]')].map((el) => ({ el, at: Number(el.dataset.at) }));
  const stages = [...root.querySelectorAll<HTMLElement>('[data-jr-stage]')];
  const tabs = [...root.querySelectorAll<HTMLElement>('[data-jr-tab]')];
  const titles = [...root.querySelectorAll<HTMLElement>('[data-jr-title]')];
  const layers = [...box.querySelectorAll<HTMLElement | SVGElement>('[data-min]')].map((el) => ({
    el,
    min: Number(el.dataset.min),
    max: el.dataset.max === undefined ? Infinity : Number(el.dataset.max),
  }));
  const pop = box.querySelector<HTMLElement>('[data-jr-pop]');
  const typed = box.querySelector<HTMLElement>('[data-jr-typing] [data-jr-typed]');
  const rest = box.querySelector<HTMLElement>('[data-jr-typing] [data-jr-rest]');
  const letters = [...(typed?.textContent ?? '')];
  const counters = [...box.querySelectorAll<HTMLElement>('[data-count]')].map((el) => {
    const text = el.textContent ?? '';
    const number = text.match(NUMBER)?.[0] ?? '0';
    const mark = number.includes(',') ? ',' : '.';
    return { el, text, mark, value: Number(number.replace(',', '.')), digits: number.split(mark)[1]?.length ?? 0, wait: Number(el.dataset.wait) || 0 };
  });

  const count = stages.length;
  const plan = createPlan(count);
  const narrow = matchMedia(NARROW);
  const reduce = matchMedia(REDUCE);

  let mode: Mode = 'stack';
  let stage = 0;
  let visible = false;
  let listening = false;
  let frame = 0;
  let dirty = false;

  // --- Ray: yaylar ---
  const state = { pos: 0, fill: 0, vPos: 0, vFill: 0, ox: stages.map(() => 0), vx: stages.map(() => 0) };
  const target = { pos: 0, fill: 0 };
  let gap = 400;
  let springing = false;
  let lastTick = 0;

  const readGap = () => {
    gap = parseFloat(getComputedStyle(rail).getPropertyValue('--timeline-gap')) || gap;
  };
  // Aktif etiket beklerken 26 px'e kadar sağa esner; ray hızlanınca bütün etiketler hızın yönüne yatar (en çok 40 px).
  const labelGoals = () => {
    const current = Math.round(state.pos);
    const held = clamp01((state.fill - state.pos) / LEAD);
    const lean = 34 * Math.tanh((state.vPos * gap) / 1600);
    return state.ox.map((_, i) => 40 * Math.tanh(((i === current ? ((1 - Math.exp(-2.2 * held)) / (1 - Math.exp(-2.2))) * 26 : 0) + lean) / 40));
  };
  const paintRail = () => {
    rail.style.setProperty('--pos', state.pos.toFixed(4));
    rail.style.setProperty('--fill', state.fill.toFixed(4));
    stages.forEach((button, i) => {
      button.style.transform = `translateX(${state.ox[i].toFixed(2)}px)`;
    });
  };
  const snapRail = () => {
    Object.assign(state, { pos: target.pos, fill: target.fill, vPos: 0, vFill: 0 });
    state.ox = labelGoals();
    state.vx.fill(0);
    springing = false;
    paintRail();
  };
  const stepRail = (now: number) => {
    const dt = lastTick ? Math.min(0.032, (now - lastTick) / 1000) : 0.016;
    lastTick = now;
    state.vPos += pull(state.pos, state.vPos, target.pos, SPRING_POS) * dt;
    state.vFill += pull(state.fill, state.vFill, target.fill, SPRING_FILL) * dt;
    state.pos += state.vPos * dt;
    state.fill += state.vFill * dt;
    const goals = labelGoals();
    let unrest = 0;
    state.ox.forEach((x, i) => {
      state.vx[i] += pull(x, state.vx[i], goals[i], SPRING_LABEL) * dt;
      state.ox[i] += state.vx[i] * dt;
      unrest += Math.abs(goals[i] - state.ox[i]) + Math.abs(state.vx[i]);
    });
    if (unrest / gap + Math.abs(target.pos - state.pos) + Math.abs(target.fill - state.fill) + Math.abs(state.vPos) + Math.abs(state.vFill) < 5e-4) {
      snapRail();
      return;
    }
    paintRail();
  };
  const moveRail = (pos: number, fill: number, instant: boolean) => {
    target.pos = pos;
    target.fill = fill;
    if (instant) return snapRail();
    if (!springing) {
      springing = true;
      lastTick = 0;
    }
  };

  // --- Yazma efekti: mesaj, bölüm görünürken ve ilk aşamadayken harf harf belirir ---
  let typingFrom = -1; // koşul sağlandığı an (ms); -1: koşul sağlanmıyor
  let typing = false; // yazma sürüyor mu
  let shown = -1;
  const showLetters = (n: number) => {
    if (!typed || !rest || n === shown) return;
    shown = n;
    typed.textContent = letters.slice(0, n).join('');
    rest.textContent = letters.slice(n).join('');
  };
  // Koşul bozulup yeniden sağlanınca (bölüm yeniden görünür, ilk aşamaya dönülür) mesaj baştan yazılır.
  const syncTyping = () => {
    const wanted = mode !== 'stack' && visible && stage === 0;
    if (!wanted) {
      typingFrom = -1;
      typing = false;
      showLetters(letters.length);
    } else if (typingFrom < 0) {
      typingFrom = performance.now();
      typing = true;
      showLetters(1);
      request();
    }
  };
  const stepTyping = (now: number) => {
    const n = Math.min(letters.length, Math.floor((now - typingFrom) / KEYSTROKE) + 1);
    showLetters(n);
    return n < letters.length;
  };

  // --- Sayaçlar: panoya geçince 0'dan değerine artar ---
  let countingFrom = -1;
  let slow = 0.8;
  const resetCounters = () => {
    countingFrom = -1;
    counters.forEach((c) => {
      if (c.el.textContent !== c.text) c.el.textContent = c.text;
    });
  };
  const startCounters = () => {
    slow = parseFloat(getComputedStyle(root).getPropertyValue('--duration-slow')) || 0.8;
    countingFrom = performance.now();
    request();
  };
  const stepCounters = (now: number) => {
    const span = GROW_SPAN * slow * 1000;
    let running = false;
    counters.forEach((c) => {
      const t = clamp01((now - countingFrom - (c.wait + MOVE_SPAN * slow) * 1000) / span);
      const text = c.text.replace(NUMBER, (c.value * (1 - (1 - t) ** 4)).toFixed(c.digits).replace('.', c.mark));
      if (c.el.textContent !== text) c.el.textContent = text;
      if (t < 1) running = true;
    });
    if (!running) countingFrom = -1;
    return running;
  };

  // --- Aşama ---
  const setStage = (next: number, force = false) => {
    if (next === stage && !force) return;
    const from = stage;
    stage = next;
    root.dataset.display = `${next + 1}/${count}`;
    // Dock menünün mini ekranı adımı buradan okur (dock.ts: "2/4" → adım çubukları).
    root.dataset.dockGlyph = root.dataset.display;
    stages.forEach((button, i) => {
      button.toggleAttribute('data-done', i < next);
      if (i === next) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    tabs.forEach((button, i) => button.setAttribute('aria-pressed', String(i === next)));
    titles.forEach((title, i) => title.toggleAttribute('data-active', i === next));
    layers.forEach(({ el, min, max }) => el.toggleAttribute('data-on', next >= min && next <= max));
    pop?.toggleAttribute('data-on', next === 1 && from === 0);
    if (next >= LIVE_STAGE && (from < LIVE_STAGE || force) && mode !== 'stack') startCounters();
    else if (next < LIVE_STAGE) resetCounters();
    syncTyping();
  };

  // --- Kaydırma ölçümü ---
  // Son ölçülen ilerleme (bölümdeyken 0-1) ve bölüm boyu: pencere boyu değişince okuyucu aynı ilerlemeye geri konur.
  let progress = -1;
  let measured = 0;
  const measure = (instant: boolean) => {
    const rect = root.getBoundingClientRect();
    progress = -rect.top / (rect.height - innerHeight);
    measured = rect.height;
    const { pos, fill, exit } = plan.at(progress);
    moveRail(pos, fill, instant);
    scene.style.opacity = String(1 - FADE * exit);
    // Aşamanın kaydırma yeri kesirli çıkar (ör. 1065,47); tarayıcı tam piksele yuvarlayınca dolgu aşamanın bir
    // tık altında kalıp etkin noktayı gri bırakmasın diye küçük bir pay
    ticks.forEach(({ el, at }) => el.toggleAttribute('data-reached', fill >= at - 1e-3));
    setStage(Math.round(pos));
  };

  // --- Tek döngü ---
  function request() {
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    frame = 0;
    if (dirty) {
      dirty = false;
      if (mode === 'scroll') measure(false);
    }
    if (springing) stepRail(now);
    if (typing) typing = stepTyping(now);
    const counting = countingFrom >= 0 && stepCounters(now);
    if (springing || typing || counting) request();
  }
  const onScroll = () => {
    dirty = true;
    request();
  };
  // Pencere boyu sürüklenince bölüm (6,7 ekran) kısalıp uzar, kaydırma yeri yerinde kalır: okuyucu bölümün altından
  // kayıp gider, aşaması da kayardı; kısa pencerede sekme düzenine geçerken bölümün binlerce px dışında kalırdı. Bölüm
  // boyu değiştiyse okuyucu aynı ilerlemeye geri konur. Adres çubuğu açılıp kapanınca (svh değişmez) dokunulmaz.
  const onResize = () => {
    readGap();
    if (!narrow.matches && !reduce.matches && progress >= 0 && progress <= 1 && root.offsetHeight !== measured) {
      scrollTo({ top: root.getBoundingClientRect().top + scrollY + progress * (root.offsetHeight - innerHeight), behavior: 'instant' });
    }
    onScroll();
  };
  const listen = (wanted: boolean) => {
    if (wanted === listening) return;
    listening = wanted;
    if (wanted) {
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('resize', onResize);
    } else {
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
    }
  };

  // --- Görünürlük ---
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    box.toggleAttribute('data-visible', visible);
    if (mode === 'scroll') {
      listen(visible);
      if (visible) {
        readGap();
        measure(true);
      }
    }
    syncTyping();
  });

  // --- Okuyucu bölümde mi: ekranın orta çizgisi bölümün üstündeyse. Düzen değişince (pencere boyu 760 px'i geçince,
  // genişlik 767 px'i ya da hareket tercihi değişince) bölümün boyu binlerce px değişir; okuyucu bölümden atılmasın
  // diye yeri ve aşaması korunur. Değer kaydırmada kare başına bir kez ölçülür: düzen değiştiğinde elde eski düzene
  // göre son ölçüm kalır (IntersectionObserver yeni düzeni düzen olayından önce bildirip okuyucuyu "dışarıda"
  // sayabiliyordu).
  let reading = false;
  let readFrame = 0;
  const readNow = () => {
    readFrame = 0;
    const rect = root.getBoundingClientRect();
    const mid = innerHeight / 2;
    reading = rect.top <= mid && rect.bottom >= mid;
  };
  addEventListener('scroll', () => {
    if (!readFrame) readFrame = requestAnimationFrame(readNow);
  }, { passive: true });
  readNow();
  // Aşamanın sayfadaki konumu: kaydırma düzeninde aşamanın başladığı yer; sekme düzeninde etiketler pencerenin 16 px
  // altında (bölümün 64 px'lik üst payı boşa gitmez: kısa pencerede kutu ve "Pano canlı" hapı dock'un üstünde kalır).
  const tags = root.querySelector<HTMLElement>('.jr-tags');
  const stageTop = (index: number) =>
    mode === 'scroll'
      ? root.getBoundingClientRect().top + scrollY + plan.holdStart(index) * (root.offsetHeight - innerHeight)
      : (tags ?? root).getBoundingClientRect().top + scrollY - (tags ? 16 : 0);
  const returnTo = (index: number) => {
    if (mode === 'stack') titles[index]?.scrollIntoView({ block: 'start', behavior: 'instant' });
    else scrollTo({ top: stageTop(index), behavior: 'instant' });
  };

  // --- Düzen seçimi: ekran genişliği ya da hareket tercihi değişince yeniden kurulur ---
  const pick = (index: number) => {
    if (mode === 'tabs') return setStage(index);
    if (mode === 'scroll') scrollTo({ top: stageTop(index), behavior: 'smooth' });
  };
  const arrange = () => {
    const next: Mode = reduce.matches ? 'stack' : narrow.matches ? 'tabs' : 'scroll';
    if (next === mode) return;
    // Yığında aşama izlenmez: oradan gelen okuyucu bölümün başına döner.
    const keep = reading && mode !== 'stack' ? stage : 0;
    mode = next;
    progress = -1;
    listen(false);
    observer.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    dirty = false;
    typing = false;
    visible = false;
    box.removeAttribute('data-visible');
    scene.style.opacity = '';
    moveRail(keep, keep, true);
    ticks.forEach(({ el, at }) => el.toggleAttribute('data-reached', at <= keep));
    setStage(keep, true);
    if (reading) returnTo(keep);
    if (mode !== 'stack') observer.observe(root);
  };

  stages.forEach((button, i) => {
    button.addEventListener('click', () => pick(i));
    // Klavye odağı ray dışındaki adıma gelince o adıma git: 3. ve 4. adım ekran dışında kalıyordu
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) pick(i);
    });
  });
  tabs.forEach((button, i) => button.addEventListener('click', () => pick(i)));
  narrow.addEventListener('change', arrange);
  reduce.addEventListener('change', arrange);
  arrange();
}

document.querySelectorAll<HTMLElement>('[data-journey]').forEach(init);
