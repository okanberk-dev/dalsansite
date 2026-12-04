// Kare süresi bekçisi: sahne sürekli yavaş çiziliyorsa önce çözünürlüğü ve katman sayısını düşürür (basamak
// basamak); en alt basamakta da çok kötüyse sahneyi kapatıp durağan düzene dönmeyi önerir (son çare).
// Ölçü: art arda `WINDOW` karenin ortanca aralığı. Tek tük takılma (sayfa yüklenirken, sekme dönerken) sayılmaz.

/** Basamaklar: tuval ölçeği (cihaz piksel oranının çarpanı) ve ikincil katmanların çizilen oranı. */
export const TIERS = [
  { scale: 1, detail: 1 },
  { scale: 0.75, detail: 1 },
  { scale: 0.6, detail: 0.5 },
  { scale: 0.45, detail: 0.25 },
  { scale: 0.34, detail: 0 },
] as const;

const WINDOW = 24;
/** Ortanca bunun üstündeyse (saniyede 30 karenin altı) bir basamak inilir. */
const SLOW_MS = 34;
/** En alt basamakta ortanca bunun üstündeyse (saniyede 8 karenin altı) sahne takılıyor sayılır. */
const STUCK_MS = 125;
/** Art arda bu kadar pencere takılırsa vazgeçilir. */
const STRIKES = 2;
/** Basamak değişince ya da döngü yeniden başlayınca atlanan kare (derleme, yeniden boyutlanma). */
const SETTLE = 10;
/** Bundan uzun aralık ölçüm değildir (sekme arkadaydı, sayfa durdu). */
const PAUSE_MS = 500;
const KEY = 'nextgen:acilis-basamak';

export interface Governor {
  readonly tier: number;
  /** İki kare arasındaki süre (ms). */
  sample(ms: number): void;
  /** Döngü durup yeniden başlarken: yarım kalan pencere atılır. */
  rest(): void;
}

export function createGovernor(start: number, onTier: (tier: number) => void, onStuck: () => void): Governor {
  let tier = start;
  try {
    // Aynı oturumda bulunan basamak hatırlanır: her sayfa açılışında baştan yoklanmaz.
    tier = Math.max(tier, Math.min(TIERS.length - 1, Number(sessionStorage.getItem(KEY)) || 0));
  } catch { /* depolama kapalı */ }
  let samples: number[] = [];
  let skip = SETTLE;
  let strikes = 0;

  return {
    get tier() {
      return tier;
    },
    rest() {
      samples = [];
      skip = SETTLE;
    },
    sample(ms) {
      if (ms > PAUSE_MS) {
        samples = [];
        return;
      }
      if (skip > 0) {
        skip--;
        return;
      }
      samples.push(ms);
      if (samples.length < WINDOW) return;
      const median = samples.sort((a, b) => a - b)[WINDOW >> 1];
      samples = [];
      if (median > SLOW_MS && tier < TIERS.length - 1) {
        tier++;
        skip = SETTLE;
        strikes = 0;
        try { sessionStorage.setItem(KEY, String(tier)); } catch { /* depolama kapalı */ }
        onTier(tier);
      } else if (median > STUCK_MS) {
        if (++strikes >= STRIKES) onStuck();
      } else {
        strikes = 0;
      }
    },
  };
}
