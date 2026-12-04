// Küçük sayı yardımcıları ve baskı geçişi. Hepsi saf işlevdir; zamanı çizici (matrix.ts) verir.
import { HEAT, PRINT } from './constants';
import type { Buffers, Field } from './glyph';

export const clamp = (v: number, min = 0, max = 1): number => Math.min(max, Math.max(min, v));

/** Kararlı sözde rastgele sayı (0-1): aynı girdi her zaman aynı değeri verir (karekodun temsili modülleri). */
export const hash = (a: number, b: number): number => {
  const v = 43758.5453 * Math.sin(127.1 * a + 311.7 * b);
  return v - Math.floor(v);
};

/** `t` değerini [from, to] aralığında 0-1'e indirger. */
export const span = (t: number, from: number, to: number): number => clamp((t - from) / (to - from));

/** Yarı ömürlü yaklaşma katsayısı: `halfMs` sonra aradaki farkın yarısı kapanır. `instant` tek adımda bitirir. */
export const approach = (halfMs: number, dt: number, instant = false): number =>
  instant ? 1 : 1 - 0.5 ** ((dt * 1000) / halfMs);

/** Ekranın tamamını basmak için gereken geçiş sayısı ve toplam süre (ms). */
const printPasses = (rows: number): number => Math.ceil(rows / PRINT.band);
export const printMs = (rows: number): number => printPasses(rows) * PRINT.passMs;

/**
 * Baskı: `b.lit` içindeki yeni görüntüyü `t` (0-1) anındaki haline çevirir. Baskı kafası PRINT.band satırlık
 * şeritleri yukarıdan aşağı sırayla geçer; çift geçişte soldan sağa, tek geçişte sağdan sola gider (kafa boşa
 * dönmez). Kafanın geçtiği hücrelerde yeni görüntü kalır, geçmediklerinde eski görüntü (`under`) solgun durur.
 * Kafanın o an üstünde olduğu sütun hafifçe ısınır; yeni yanan hücreleri çizici kendisi ısıtır.
 */
export function print(b: Buffers, under: Field | null, t: number): void {
  const passes = printPasses(b.rows);
  const at = clamp(t) * passes;
  const pass = Math.min(passes - 1, Math.floor(at));
  const forward = pass % 2 === 0;
  const travelled = (at - pass) * b.cols;
  const head = forward ? Math.floor(travelled) : b.cols - 1 - Math.floor(travelled);
  for (let row = 0; row < b.rows; row++) {
    const band = Math.floor(row / PRINT.band);
    for (let col = 0; col < b.cols; col++) {
      const i = row * b.cols + col;
      const done = band < pass || (band === pass && (forward ? col < head : col > head));
      if (done) continue;
      b.lit[i] = under ? under[i] * PRINT.ghost : 0;
      b.heat[i] = band === pass && col === head && t < 1 ? HEAT.head : 0;
    }
  }
}
