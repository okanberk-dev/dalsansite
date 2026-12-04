// Açılış sahnesinin geometrisi: her katman, nokta başına 9 sayılık bir dizi üretir (çizici bunları örneklenmiş
// dörtgenler olarak basar; gölgelendirici: shaders.ts). Dizi düzeni:
//   p.xyz  konum (katmana göre: birim kare, piksel ya da ızgara birimi) ve derinlik
//   q.xyzw yarıçap, parlaklık (0-1), rastgele tohum, katmana özgü değer (sıra, şerit…)
//   r.xy   vurgu (0 nötr … 1 turuncu), katmana özgü değer (sönük nokta, yüzey, kapı kanadı…)
// Rastgelelik tohumludur: sahne her yüklemede aynı kurulur.
import { MARK_DOTS_FINE, MARK_FINE_RADIUS } from '@/data/mark';

export const STRIDE = 9;

/** Küçük tohumlu üreteç (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Writer {
  private out: number[] = [];
  add(x: number, y: number, z: number, size: number, level: number, seed: number, aux: number, accent = 0, aux2 = 0): void {
    this.out.push(x, y, z, size, level, seed, aux, accent, aux2);
  }
  done(): Float32Array {
    return new Float32Array(this.out);
  }
}

/**
 * İşaret: src/data/mark.ts ince deseni (MARK_DOTS_FINE). Konum 36 birimlik görünüm kutusunun ortasına göre (birim), yarıçap birim;
 * q.w = yanma sırası (0-1), r = (vurgu, sönük nokta).
 */
export function buildMark(): Float32Array {
  const w = new Writer();
  const rand = seeded(11);
  for (const d of MARK_DOTS_FINE) w.add(d.x - 18, d.y - 18, 0, MARK_FINE_RADIUS * d.scale, 1, rand(), d.order, d.accent ? 1 : 0, d.dim ? 1 : 0);
  return w.done();
}

/**
 * Kapılar: servis hattının durakları. Her kapı koridorun içinde duran LED noktalı bir çerçevedir (dışta parlak,
 * içte sönük sıra); üst yarısında durağın glifi noktalarla çizilidir, cümle altında okunur. Kapı ortadan ikiye
 * ayrılır: kamera yaklaşınca sol kanat sola, sağ kanat sağa kayar (glif de ortasından ayrılır).
 * Ölçüler okuma uzaklığındaki ekran pikselidir; sahne boyu değişince yeniden kurulur.
 */
export const GATE = {
  /** Çerçevenin yarı ölçüsü: sahnenin oranı ve üst sınırı (px). */
  halfX: 0.42,
  maxX: 560,
  halfY: 0.36,
  maxY: 340,
  /** Köşe yarıçapı, çerçeve noktalarının aralığı ve yarıçapı, iç sıranın içeri payı (px). */
  corner: 30,
  pitch: 11,
  dot: 2.2,
  inset: 11,
  /** Glifin merkezi (sahne yüksekliğinin oranı, yukarı eksi) ve hücre aralığı (sahne yüksekliğine göre, sınırlı). */
  glyphY: -0.16,
  cell: 1 / 185,
  cellMin: 3,
  cellMax: 5.5,
  /** Hücre karesinin aralığa oranı (LED ekranlarındaki 0,7 ile aynı; src/scripts/led/constants.ts CELL.fill). */
  fill: 0.7,
} as const;

/** Köşesi yuvarlatılmış dikdörtgenin çevresinde eşit aralıklı noktalar. */
function outline(halfX: number, halfY: number, corner: number, pitch: number): [number, number][] {
  const r = Math.min(corner, halfX, halfY);
  const straightX = 2 * (halfX - r);
  const straightY = 2 * (halfY - r);
  const quarter = (Math.PI / 2) * r;
  const total = 2 * straightX + 2 * straightY + 4 * quarter;
  const count = Math.max(8, Math.round(total / pitch));
  // Parçalar saat yönünde, üst kenarın ortasından başlar: nokta dizisi iki kanatta simetrik olur.
  const parts: { length: number; at: (t: number) => [number, number] }[] = [
    { length: straightX / 2, at: (t) => [t * (halfX - r), -halfY] },
    { length: quarter, at: (t) => [halfX - r + Math.sin((t * Math.PI) / 2) * r, -halfY + r - Math.cos((t * Math.PI) / 2) * r] },
    { length: straightY, at: (t) => [halfX, -halfY + r + t * straightY] },
    { length: quarter, at: (t) => [halfX - r + Math.cos((t * Math.PI) / 2) * r, halfY - r + Math.sin((t * Math.PI) / 2) * r] },
    { length: straightX, at: (t) => [halfX - r - t * straightX, halfY] },
    { length: quarter, at: (t) => [-halfX + r - Math.sin((t * Math.PI) / 2) * r, halfY - r + Math.cos((t * Math.PI) / 2) * r] },
    { length: straightY, at: (t) => [-halfX, halfY - r - t * straightY] },
    { length: quarter, at: (t) => [-halfX + r - Math.cos((t * Math.PI) / 2) * r, -halfY + r - Math.sin((t * Math.PI) / 2) * r] },
    { length: straightX / 2, at: (t) => [-halfX + r + t * (halfX - r), -halfY] },
  ];
  const points: [number, number][] = [];
  const step = total / count;
  let walked = 0;
  let next = step / 2;
  for (const part of parts) {
    while (next < walked + part.length) {
      points.push(part.at((next - walked) / (part.length || 1)));
      next += step;
    }
    walked += part.length;
  }
  return points;
}

/** Kapı ölçüleri (px): çerçeve yarı ölçüsü, glif merkezi ve hücre aralığı. */
export function gateMetrics(width: number, height: number) {
  return {
    halfX: Math.min(width * GATE.halfX, GATE.maxX),
    halfY: Math.min(height * GATE.halfY, GATE.maxY),
    glyphY: height * GATE.glyphY,
    cell: Math.min(GATE.cellMax, Math.max(GATE.cellMin, height * GATE.cell)),
  };
}

/**
 * `glyphs[k]`: k. kapının glifi, `grid × grid` hücrelik parlaklık alanı (src/scripts/led/glyphs.ts → rest()).
 * p.z = kapı sırası; q.w = baskı sırası (glif: satırın 0-1 konumu, çerçeve: -1); r = (vurgu, kanat: -1 sol, +1 sağ).
 */
export function buildGates(glyphs: readonly (Float32Array | null)[], grid: number, width: number, height: number): Float32Array {
  const w = new Writer();
  const rand = seeded(47);
  const m = gateMetrics(width, height);
  const outer = outline(m.halfX, m.halfY, GATE.corner, GATE.pitch);
  const inner = outline(m.halfX - GATE.inset, m.halfY - GATE.inset, GATE.corner - GATE.inset * 0.6, GATE.pitch);
  glyphs.forEach((field, k) => {
    outer.forEach(([x, y], i) => w.add(x, y, k, GATE.dot, 0.9, rand(), -1, 0, x === 0 ? (i % 2 ? 1 : -1) : Math.sign(x)));
    inner.forEach(([x, y], i) => w.add(x, y, k, GATE.dot * 0.8, 0.26, rand(), -1, 0, x === 0 ? (i % 2 ? 1 : -1) : Math.sign(x)));
    if (!field) return;
    const half = (grid - 1) / 2;
    for (let row = 0; row < grid; row++)
      for (let col = 0; col < grid; col++) {
        const v = field[row * grid + col];
        if (v <= 0) continue;
        w.add((col - half) * m.cell, m.glyphY + (row - half) * m.cell, k, (m.cell * GATE.fill) / 2, Math.min(1, v), rand(), row / (grid - 1), 1, col < grid / 2 ? -1 : 1);
      }
  });
  return w.done();
}

/** Koridor: dört yüzü LED noktalı dikdörtgen kesitli tünel. Derinlikte `period` kadar bir dilim kurulur, çizici sarar. */
export const CORRIDOR = {
  /** Kesitin yarı ölçüsü / sahnenin yarı ölçüsü: 1 derinlikte duvar ekranın hemen dışında kalır. */
  half: 1.06,
  /** Yan duvarlarda satır, zemin ve tavanda sütun sayısı. */
  rows: 17,
  cols: 29,
  /** Halkalar arası derinlik ve dilimdeki halka sayısı (dönem = 9,6 derinlik). */
  ring: 0.16,
  rings: 60,
  /** Nokta yarıçapı (1 derinlikte px). */
  dot: 3.1,
} as const;
export const CORRIDOR_PERIOD = CORRIDOR.ring * CORRIDOR.rings;

/**
 * Konum birim karede (-1…1; çizici kesitin yarı ölçüsüyle çarpar). q.w = şerit (satırın ya da sütunun rastgele
 * değeri: akan ışık paketlerinin hızı ve fazı), r.y = yüzey (0 yan duvar, 1 zemin, 2 tavan).
 * `thin` 1'den büyükse halkalar seyreltilir (yavaş cihaz).
 */
export function buildCorridor(thin = 1): Float32Array {
  const w = new Writer();
  const rand = seeded(23);
  const { rows, cols, ring, rings, dot } = CORRIDOR;
  const rowLane = Array.from({ length: rows * 2 }, () => rand());
  const colLane = Array.from({ length: cols * 2 }, () => rand());
  for (let k = 0; k < rings; k += thin) {
    const z = k * ring;
    for (let j = 0; j < rows; j++) {
      const y = -1 + (2 * j) / (rows - 1);
      w.add(-1, y, z, dot, 0.5 + 0.5 * rand(), rand(), rowLane[j], 0, 0);
      w.add(1, y, z, dot, 0.5 + 0.5 * rand(), rand(), rowLane[rows + j], 0, 0);
    }
    for (let i = 1; i < cols - 1; i++) {
      const x = -1 + (2 * i) / (cols - 1);
      w.add(x, 1, z, dot, 0.5 + 0.5 * rand(), rand(), colLane[i], 0, 1);
      w.add(x, -1, z, dot, 0.5 + 0.5 * rand(), rand(), colLane[cols + i], 0, 2);
    }
  }
  return w.done();
}

/**
 * Derinlik katmanları. Koridorun duvarları orta katmandır; dışında ağır akan bir uzak alan, içinde hızlı geçen toz
 * vardır. Üçü aynı kamerayla çizilir ama kameranın hareketini farklı oranda alır (çizici: kamera çarpanı), bu yüzden
 * kaydırırken farklı hızda akarlar.
 */
export const FAR = { count: 1400, period: 14, inner: 1.3, outer: 5.2 } as const;
export const DUST = { count: 220, period: 6 } as const;

/** Uzak alan: koridorun dışında, kesitin 1,3-5,2 katı uzaklıkta rastgele noktalar (konum kesitin yarı ölçüsü biriminde). */
export function buildFar(): Float32Array {
  const w = new Writer();
  const rand = seeded(71);
  let made = 0;
  while (made < FAR.count) {
    const x = (rand() * 2 - 1) * FAR.outer;
    const y = (rand() * 2 - 1) * FAR.outer;
    if (Math.max(Math.abs(x), Math.abs(y)) < FAR.inner) continue;
    w.add(x, y, rand() * FAR.period, 1.8 + 2.4 * rand(), 0.25 + 0.5 * rand(), rand(), 0);
    made++;
  }
  return w.done();
}

/** Toz: koridorun içinde süzülen küçük, yumuşak ışık zerreleri. */
export function buildDust(): Float32Array {
  const w = new Writer();
  const rand = seeded(89);
  for (let i = 0; i < DUST.count; i++)
    w.add((rand() * 2 - 1) * 0.92, (rand() * 2 - 1) * 0.92, rand() * DUST.period, 1.1 + 2.2 * rand(), 0.2 + 0.4 * rand(), rand(), 0);
  return w.done();
}
