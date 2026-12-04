// Açılış sahnesinin sesi. Ses dosyası yok: hepsi Web Audio ile üretilir (gürültü + birkaç sinüs).
// Varsayılan kapalıdır; ziyaretçi "Ses" düğmesiyle açar. Tercih hatırlanır, ama tarayıcı kullanıcı dokunmadan ses
// başlatmaya izin vermediği için sonraki ziyarette ilk dokunuş ya da tuşla devreye girer.
//   wind    - koridorda ilerlerken hızla artan hava sesi (sürekli)
//   pass    - kapıdan geçiş: süpürülen hava + alçak vuruş
//   arrive  - durağa varış: termal yazıcı tıkırtısı + durağa özgü iki nota
//   open    - beyaza açılış: yükselen hava ve akor
//   tick    - düğme tıkı

const KEY = 'nextgen:ses';
/** Ana ses düzeyi: fon sesi olarak kalır, konuşmayı ya da müziği bastırmaz. */
const MASTER = 0.5;
/** Durakların notaları (Hz): sol, la, do, re. İkinci nota bir beşli üstüdür. */
const NOTES = [392, 440, 523.25, 587.33];

export interface Sound {
  /** Ziyaretçinin tercihi (ses bağlamı henüz başlamamış olabilir). */
  readonly on: boolean;
  toggle(): boolean;
  /** Hava sesi: 0 (durgun) - 1 (tam hız). */
  wind(level: number): void;
  pass(forward: boolean): void;
  arrive(stop: number): void;
  open(): void;
  tick(): void;
  close(): void;
}

const remembered = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
const remember = (on: boolean) => {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* özel sekmede depolama kapalı olabilir: tercih bu ziyaretle sınırlı kalır */
  }
};

export function createSound(): Sound | null {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  let on = remembered();
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let windGain: GainNode | null = null;
  let windTone: BiquadFilterNode | null = null;

  /** Ses bağlamını kurar (yalnız kullanıcı dokunuşundan çağrılır). */
  const start = () => {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return;
    }
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = MASTER;
    master.connect(ctx.destination);

    // İki saniyelik beyaz gürültü: hava sesi, geçişler ve yazıcı tıkları bundan süzülür.
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    windTone = ctx.createBiquadFilter();
    windTone.type = 'bandpass';
    windTone.frequency.value = 320;
    windTone.Q.value = 0.7;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    source.connect(windTone).connect(windGain).connect(master);
    source.start();
  };

  const stop = () => {
    if (!ctx) return;
    windGain?.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    void ctx.suspend();
  };

  // Tercih açık kaldıysa ilk dokunuş ya da tuş sesi başlatır.
  const arm = () => {
    if (on) start();
    removeEventListener('pointerdown', arm);
    removeEventListener('keydown', arm);
  };
  if (on) {
    addEventListener('pointerdown', arm);
    addEventListener('keydown', arm);
  }

  const live = () => on && ctx !== null && ctx.state === 'running';

  /** Süzülmüş gürültü parçası: `from` → `to` Hz arasında süpürülür. */
  const burst = (at: number, length: number, gain: number, type: BiquadFilterType, from: number, to: number, q = 1) => {
    if (!ctx || !master || !noise) return;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.08, length * 0.3));
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(amp).connect(master);
    source.start(at, Math.random() * 1.2, length + 0.05);
  };

  /** Tek nota: hızlı vuruş, üstel sönüş; `slide` verilirse frekans oraya kayar. */
  const tone = (at: number, freq: number, length: number, gain: number, type: OscillatorType = 'sine', slide?: number) => {
    if (!ctx || !master) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, at + length);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(amp).connect(master);
    osc.start(at);
    osc.stop(at + length + 0.05);
  };

  return {
    get on() {
      return on;
    },
    toggle() {
      on = !on;
      remember(on);
      if (on) {
        start();
        // Açıldığını duyur: kısa tık.
        if (ctx) tone(ctx.currentTime + 0.02, 880, 0.09, 0.05, 'triangle');
      } else stop();
      return on;
    },
    wind(level) {
      if (!live() || !ctx || !windGain || !windTone) return;
      const now = ctx.currentTime;
      windGain.gain.setTargetAtTime(level * 0.11, now, 0.12);
      windTone.frequency.setTargetAtTime(280 + level * 900, now, 0.18);
    },
    pass(forward) {
      if (!live() || !ctx) return;
      const now = ctx.currentTime;
      // İleri geçişte hava incelerek uzaklaşır, geri dönüşte kalınlaşır.
      if (forward) burst(now, 0.55, 0.2, 'bandpass', 380, 2600, 1.4);
      else burst(now, 0.55, 0.16, 'bandpass', 2200, 340, 1.4);
      tone(now, 96, 0.3, 0.2, 'sine', 44);
    },
    arrive(stop) {
      if (!live() || !ctx) return;
      const now = ctx.currentTime;
      // Glif kapıya satır satır basılır: beş kısa yazıcı tıkı.
      for (let i = 0; i < 5; i++) burst(now + i * 0.042, 0.022, 0.07, 'highpass', 3200, 5200, 0.6);
      const note = NOTES[stop % NOTES.length];
      tone(now + 0.24, note, 0.5, 0.055, 'triangle');
      tone(now + 0.34, note * 1.5, 0.6, 0.04, 'triangle');
    },
    open() {
      if (!live() || !ctx) return;
      const now = ctx.currentTime;
      burst(now, 1.5, 0.14, 'lowpass', 300, 7000, 0.5);
      for (const [i, freq] of [261.63, 392, 523.25].entries()) tone(now + 0.15 + i * 0.09, freq, 1.4, 0.035, 'sine');
    },
    tick() {
      if (!live() || !ctx) return;
      burst(ctx.currentTime, 0.02, 0.06, 'highpass', 2600, 4200, 0.6);
    },
    close() {
      removeEventListener('pointerdown', arm);
      removeEventListener('keydown', arm);
      if (ctx) void ctx.close();
      ctx = null;
    },
  };
}
