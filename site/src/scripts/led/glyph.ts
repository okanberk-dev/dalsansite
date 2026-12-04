// Glif kurucu: 48 × 48 hücrelik alana çizgi, çokgen dolgu ve daire basan küçük bir "kalem" ile yay,
// dikdörtgen ve kenar çizgisi ilkelleri. Koordinatlar nokta birimindedir; (i, j) noktasının merkezi (i + .5, j + .5).
// Bu yüzden .5'li koordinatlardan geçen 1 kalınlığındaki çizgi tam bir nokta sırası yakar.
import { INK, SIZE } from './constants';

export type Point = readonly [number, number];
/** Nokta başına parlaklık (0-1+), satır satır. */
export type Field = Float32Array;

/** Çizicinin her karede doldurduğu iki katman. */
export interface Buffers {
  cols: number;
  rows: number;
  /** Mürekkep: ana renkte (turuncu / sönük) yanan hücreler. */
  lit: Field;
  /** Sıcaklık: hücrenin sıcak renge (beyaza yakın) ne kadar döndüğü. */
  heat: Field;
}

/** Glifin oynatılan hali. `amount` 0→1 yumuşak geçiş, `time` oynatmanın başından beri geçen süre. */
export interface GlyphFx {
  /** Oynatma bitse de sürmesi gereken iş var mı (uçuşan parçacık gibi). */
  readonly busy: boolean;
  /** Katmanları doldurur. */
  step(b: Buffers, amount: number, time: number, dt: number): void;
}

export interface Glyph {
  /** Durağan hali. */
  rest(): Field;
  fx?(): GlyphFx;
}

const N = SIZE;
const LAST = N - 1;

export const createBuffers = (cols: number, rows: number): Buffers => ({
  cols,
  rows,
  lit: new Float32Array(cols * rows),
  heat: new Float32Array(cols * rows),
});

export const clearBuffers = (b: Buffers): void => {
  b.lit.fill(0);
  b.heat.fill(0);
};

const segmentDistance = (x: number, y: number, a: Point, b: Point): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
};

/** Tek-çift kuralıyla çokgen içi sınaması. */
const inside = (x: number, y: number, poly: readonly Point[]): boolean => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

export interface Pen {
  /** Çizilen alan. */
  readonly field: Field;
  /** Noktaları sırayla birleştiren çizgi. `width` nokta cinsinden kalınlık. */
  line(points: readonly Point[], level?: number, width?: number): Pen;
  /** Çokgen dolgu. */
  fill(points: readonly Point[], level: number): Pen;
  /** Dolu daire. */
  disc(cx: number, cy: number, r: number, level?: number): Pen;
  /** Tek nokta (sütun, satır). */
  dot(col: number, row: number, level?: number): Pen;
}

/** Yeni bir alana (ya da verilen alanın üstüne) çizen kalem. Üst üste binen yerde parlak olan kalır. */
export function pen(field: Field = new Float32Array(N * N)): Pen {
  const mark = (x0: number, y0: number, x1: number, y1: number, hit: (x: number, y: number) => boolean, level: number) => {
    for (let row = Math.max(0, Math.floor(y0)); row <= Math.min(LAST, Math.ceil(y1)); row++)
      for (let col = Math.max(0, Math.floor(x0)); col <= Math.min(LAST, Math.ceil(x1)); col++)
        if (hit(col + 0.5, row + 0.5)) field[row * N + col] = Math.max(field[row * N + col], level);
  };
  const bounds = (points: readonly Point[], pad: number): [number, number, number, number] => {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
  };
  const self: Pen = {
    field,
    line(points, level = INK.full, width = 1) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        mark(...bounds([a, b], width), (x, y) => segmentDistance(x, y, a, b) <= width / 2, level);
      }
      return self;
    },
    fill(points, level) {
      mark(...bounds(points, 0), (x, y) => inside(x, y, points), level);
      return self;
    },
    disc(cx, cy, r, level = INK.full) {
      mark(cx - r, cy - r, cx + r, cy + r, (x, y) => Math.hypot(x - cx, y - cy) <= r, level);
      return self;
    },
    dot(col, row, level = INK.full) {
      plot(field, col, row, level);
      return self;
    },
  };
  return self;
}

/** Yay örnekleme: merkez, yarıçap, başlangıç ve bitiş açısı (radyan; y aşağı doğru artar). */
export const arc = (cx: number, cy: number, r: number, from = 0, to = 2 * Math.PI, steps = 28): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Point;
  });

/** Nokta listelerini uç uca ekler. */
const join = (...lists: (readonly Point[])[]): Point[] => lists.flat();

/** Kapalı dikdörtgen yolu (ilk nokta sonda yinelenir). */
export const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0],
];

/** Köşeleri yuvarlatılmış kapalı dikdörtgen yolu. */
export const roundRect = (x0: number, y0: number, x1: number, y1: number, r: number, steps = 6): Point[] => {
  const q = Math.PI / 2;
  const path = join(
    arc(x1 - r, y0 + r, r, -q, 0, steps),
    arc(x1 - r, y1 - r, r, 0, q, steps),
    arc(x0 + r, y1 - r, r, q, 2 * q, steps),
    arc(x0 + r, y0 + r, r, 2 * q, 3 * q, steps),
  );
  return [...path, path[0]];
};

/**
 * Dolu bir şeklin (maske) kenar çizgisini çıkarır: dışarıya komşu noktalar `edge`, içeride kalanlar `inner`
 * parlaklığını alır. Üst üste binen dairelerden oluşan yumuşak siluetlerde (şapka, çanta) kullanılır.
 */
export function outline(mask: Field, edge: number = INK.full, inner: number = INK.trace): Field {
  const out = new Float32Array(N * N);
  for (let row = 0; row < N; row++)
    for (let col = 0; col < N; col++) {
      const i = row * N + col;
      if (!mask[i]) continue;
      const open =
        col === 0 || col === LAST || row === 0 || row === LAST || !mask[i - 1] || !mask[i + 1] || !mask[i - N] || !mask[i + N];
      out[i] = open ? edge : inner;
    }
  return out;
}

/** İlk çağrıda hesaplar, sonra aynı sonucu verir (glifler yalnız gösterilince kurulur). */
export const once = <T>(build: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= build());
};

/** Bir alanı öbürüne ötelenmiş ve kısılmış olarak basar; parlak olan kalır. */
export function stamp(into: Field, from: Field, cols: number, rows: number, dx = 0, dy = 0, gain = 1): void {
  for (let row = Math.max(0, dy); row < Math.min(rows, rows + dy); row++)
    for (let col = Math.max(0, dx); col < Math.min(cols, cols + dx); col++) {
      const v = from[(row - dy) * cols + col - dx] * gain;
      if (v > into[row * cols + col]) into[row * cols + col] = v;
    }
}

/** 48 × 48 alanda tek nokta: sınır dışıysa atlar, parlak olan kalır. */
export function plot(into: Field, col: number, row: number, level: number): void {
  if (col < 0 || col > LAST || row < 0 || row > LAST) return;
  const i = row * N + col;
  if (level > into[i]) into[i] = level;
}

/** 48 × 48 alanda dolu kutu (sütun/satır aralıkları uçlar dahil). */
export function block(into: Field, col0: number, row0: number, col1: number, row1: number, level: number): void {
  for (let row = row0; row <= row1; row++) for (let col = col0; col <= col1; col++) plot(into, col, row, level);
}

/** Bir alanda yanan noktaların sıra numaraları (efektlerde bir parçayı parlatmak için). */
export const indices = (field: Field, from = 0): number[] => {
  const out: number[] = [];
  field.forEach((v, i) => v > from && out.push(i));
  return out;
};
