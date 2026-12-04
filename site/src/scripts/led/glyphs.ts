// LED glifleri (NextGen Detector sitesi; şablon AsilPOS'tan): 48 × 48 hücrelik çizimler ve oynatılan sahneleri. Hepsi özgün çizimdir; glyph.ts'teki
// kalemle (çizgi, dolgu, daire, yay) kurulur. Çizgi kalınlığı 1 hücre; mürekkep basamakları (constants.ts INK):
// gövde dolgusu `faint`, vurgulu yüzey `dim`, ikincil ayrıntı `mid`, ana hat `full`.
//
// Her glifin iki yüzü var: `rest()` durağan hali; `fx()` imleç üstündeyken ya da `play` ile oynayan kısa sahne
// (CYCLE sn'lik döngü). Sahne adımı `amount` (0-1) ile durağan halden yumuşakça ayrılır ve geri döner; `lit`
// katmanına mürekkebi, `heat` katmanına o an sıcak duran hücreleri yazar.
//
// Adlar: asil, pos, fis, masa, mutfak, odeme, panel, recete, stok, qr, paket, grafik, kasa, terminal, kiosk,
// market, magaza, barkod, telefon. Tek harf ya da rakam için `char('A')` (ya da glyph('A')).
import { MARK_DOTS, MARK_SIZE } from '@/data/mark';
import { CYCLE, INK, SIZE } from './constants';
import { clamp, hash, span } from './effects';
import { charField, upper } from './font';
import {
  arc, block, indices, once, outline, pen, plot, rect, roundRect, stamp,
  type Buffers, type Field, type Glyph, type GlyphFx, type Point,
} from './glyph';

const N = SIZE;
const { full, half: mid, pale: dim, trace: faint } = INK;
const TAU = 2 * Math.PI;

// --- Efekt yardımcıları ------------------------------------------------------------------------------------
/** Döngü içindeki konum, 0-1. */
const phase = (time: number) => (time / CYCLE) % 1;
/** `at` anında 1'den başlayıp `length` içinde sönen parlama. */
const flash = (w: number, at: number, length: number) => (w < at ? 0 : Math.max(0, 1 - (w - at) / length));
/** Sarkan yay: hedefe varırken hafifçe taşar. */
const settle = (t: number) => 1 - Math.cos(t * Math.PI * 2.5) * Math.exp(-t * 5);
const put = (b: Buffers, layer: Field, gain = 1, dx = 0, dy = 0) => stamp(b.lit, layer, N, N, dx, dy, gain);
const light = (b: Buffers, cells: readonly number[], v: number) => {
  if (v <= 0) return;
  for (const i of cells) if (v > b.lit[i]) b.lit[i] = v;
};
const heat = (b: Buffers, cells: readonly number[], v: number) => {
  if (v <= 0) return;
  for (const i of cells) if (v > b.heat[i]) b.heat[i] = v;
};
/** Kutu içindeki noktaların sıra numaraları (sütun/satır uçları dahil). */
const cellsIn = (col0: number, row0: number, col1: number, row1: number): number[] => {
  const out: number[] = [];
  for (let row = row0; row <= row1; row++) for (let col = col0; col <= col1; col++) out.push(row * N + col);
  return out;
};
const row = (r: number, col0: number, col1: number) => cellsIn(col0, r, col1, r);
/** Kesik çizgi: iki noktada bir. */
const dashes = (r: number, col0: number, col1: number) => row(r, col0, col1).filter((_, i) => i % 2 === 0);
const fxOf = (step: GlyphFx['step']): GlyphFx => ({ busy: false, step });
/** Döngünün sonunda eklenen parçaları söndürür ki baştan başlarken sıçrama olmasın. */
const tail = (w: number, from = 0.92) => 1 - span(w, from, 1);

// --- asil / nextgen: NextGen Detector işareti (src/data/mark.ts deseni, her hücre 4 nokta) ------------------------------------
interface LooseMarkDot {
  col: number;
  row: number;
  accent?: boolean;
  dim?: boolean;
  scale?: number;
  order?: number;
}
const asilParts = once(() => {
  const cell = Math.floor(N / MARK_SIZE);
  const pad = (N - cell * MARK_SIZE) / 2;
  const source = MARK_DOTS as readonly LooseMarkDot[];
  const last = Math.max(0.01, ...source.map((d) => d.order ?? 0));
  const dots = source.map((d) => ({
    cells: indices(pen().disc(pad + cell * (d.col + 0.5), pad + cell * (d.row + 0.5), 2).field),
    // Yanık nokta tam, küçük nokta yarım, sönük nokta en düşük basamak; vurgu tek renkli ekranda tam yanar.
    level: (d.dim ?? false) ? faint : (d.scale ?? 1) < 1 && !d.accent ? mid : full,
    accent: d.accent ?? false,
    order: d.order === undefined ? (d.row * MARK_SIZE + d.col) / MARK_SIZE ** 2 : d.order / last,
  }));
  const rest = new Float32Array(N * N);
  for (const d of dots) for (const i of d.cells) rest[i] = Math.max(rest[i], d.level);
  return { dots, rest };
});
const asil: Glyph = {
  rest: () => asilParts().rest,
  fx: () => {
    const { dots } = asilParts();
    // Noktalar işaretin yanma sırasıyla dökülür, sonra turuncu çizgi parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const reveal = span(w, 0.05, 0.6);
      const out = tail(w, 0.94);
      for (const d of dots) {
        const seen = clamp((reveal - d.order * 0.85) * 10) * out;
        light(b, d.cells, d.level * (1 - k * (1 - seen)));
        if (d.level >= mid && seen > 0 && seen < 1) heat(b, d.cells, k * (1 - seen));
        if (d.accent) heat(b, d.cells, k * flash(w, 0.64, 0.2));
      }
    });
  },
};

// --- pos: tablet satış ekranı (ürün karoları, adisyon sütunu, öde düğmesi) ----------------------------------
const posParts = once(() => {
  const frame = roundRect(5.5, 9.5, 42.5, 34.5, 2.5);
  const body = pen()
    .fill(frame, faint)
    .line(frame)
    .fill(rect(21, 35, 27, 39), dim)
    .line([[15.5, 39.5], [32.5, 39.5]])
    .line([[29.5, 12.5], [29.5, 31.5]], dim)
    .fill(rect(32, 27, 39, 30), dim)
    .line(rect(31.5, 26.5, 39.5, 30.5))
    .field;
  const tiles = [12, 19, 26].flatMap((r) => [8, 15, 22].map((c) => cellsIn(c, r, c + 4, r + 4)));
  const picked = indices(pen().line(rect(15.5, 19.5, 19.5, 23.5)).field);
  const lines = [row(13, 31, 39), row(16, 31, 36), row(19, 31, 38), row(22, 31, 35)];
  const pay = cellsIn(31, 26, 39, 30);
  const rest = new Float32Array(body);
  for (const t of tiles) for (const i of t) rest[i] = Math.max(rest[i], dim);
  for (const i of picked) rest[i] = full;
  for (const l of lines.slice(0, 3)) for (const i of l) rest[i] = mid;
  return { body, tiles, picked, lines, pay, rest };
});
const pos: Glyph = {
  rest: () => posParts().rest,
  fx: () => {
    const { body, tiles, picked, lines, pay } = posParts();
    const taps = [{ tile: 0, at: 0.1 }, { tile: 4, at: 0.24 }, { tile: 2, at: 0.38 }, { tile: 7, at: 0.52 }];
    // Karolara sırayla dokunulur, her dokunuş adisyona bir satır ekler; sonunda öde düğmesi yanar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w);
      put(b, body);
      for (const t of tiles) light(b, t, dim);
      light(b, picked, full * (1 - k));
      for (const l of lines.slice(0, 3)) light(b, l, mid * (1 - k));
      taps.forEach((tap, n) => {
        if (w < tap.at) return;
        light(b, tiles[tap.tile], dim + (full - dim) * k * out);
        heat(b, tiles[tap.tile], k * flash(w, tap.at, 0.07));
        light(b, lines[n], mid * k * out);
      });
      heat(b, pay, k * flash(w, 0.66, 0.16));
    });
  },
};

// --- fis: adisyon fişi (tırtıklı alt kenar, kalem satırları, toplam) ---------------------------------------
const fisParts = once(() => {
  const edge: Point[] = [
    [12.5, 5.5], [36.5, 5.5], [36.5, 41.5], [33.5, 38.5], [30.5, 41.5], [27.5, 38.5], [24.5, 41.5],
    [21.5, 38.5], [18.5, 41.5], [15.5, 38.5], [12.5, 41.5], [12.5, 5.5],
  ];
  const paper = pen().fill(edge, faint).line(edge).field;
  const lines = [
    { cells: row(10, 19, 29), level: full },
    { cells: dashes(14, 16, 32), level: dim },
    { cells: [...row(18, 16, 24), ...row(18, 29, 32)], level: mid },
    { cells: [...row(22, 16, 26), ...row(22, 30, 32)], level: mid },
    { cells: [...row(26, 16, 22), ...row(26, 29, 32)], level: mid },
    { cells: dashes(30, 16, 32), level: dim },
    { cells: [...row(34, 16, 21), ...row(34, 27, 32)], level: full },
  ];
  const rest = new Float32Array(paper);
  for (const l of lines) for (const i of l.cells) rest[i] = Math.max(rest[i], l.level);
  return { paper, lines, rest };
});
const fis: Glyph = {
  rest: () => fisParts().rest,
  fx: () => {
    const { paper, lines } = fisParts();
    const total = lines[lines.length - 1].cells;
    // Satırlar yukarıdan aşağı, soldan sağa yazılır; yazan uç sıcak yanar. Sonunda toplam parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w);
      put(b, paper);
      lines.forEach((l, n) => {
        const typed = span(w, 0.06 + n * 0.085, 0.13 + n * 0.085) * out;
        const count = Math.round(typed * l.cells.length);
        l.cells.forEach((i, at) => {
          const seen = at < count ? 1 : 0;
          const v = l.level * (1 - k * (1 - seen));
          if (v > b.lit[i]) b.lit[i] = v;
        });
        if (typed > 0 && typed < 1 && count > 0) heat(b, [l.cells[count - 1]], k);
      });
      heat(b, total, k * flash(w, 0.7, 0.18));
    });
  },
};

// --- masa: masa planı (iki yuvarlak, iki dikdörtgen masa ve sandalyeleri) ----------------------------------
const masaParts = once(() => {
  const round = (cx: number, cy: number) => ({
    edge: pen()
      .line(arc(cx, cy, 5.5, 0, TAU, 32))
      .disc(cx, cy - 9, 1.2, mid)
      .disc(cx, cy + 9, 1.2, mid)
      .disc(cx - 9, cy, 1.2, mid)
      .disc(cx + 9, cy, 1.2, mid).field,
    top: indices(pen().disc(cx, cy, 4.9).field),
  });
  const long = (x0: number, y0: number) => ({
    edge: pen()
      .line(rect(x0 + 0.5, y0 + 0.5, x0 + 14.5, y0 + 9.5))
      .line([[x0 + 2.5, y0 - 2.5], [x0 + 5.5, y0 - 2.5]], mid)
      .line([[x0 + 9.5, y0 - 2.5], [x0 + 12.5, y0 - 2.5]], mid)
      .line([[x0 + 2.5, y0 + 12.5], [x0 + 5.5, y0 + 12.5]], mid)
      .line([[x0 + 9.5, y0 + 12.5], [x0 + 12.5, y0 + 12.5]], mid).field,
    top: cellsIn(x0 + 1, y0 + 1, x0 + 14, y0 + 9),
  });
  // Dolaşma sırası: sol üst, sağ üst, sağ alt, sol alt.
  const tables = [round(14, 15), long(28, 10), round(34, 35), long(5, 30)];
  const rest = new Float32Array(N * N);
  tables.forEach((t, n) => {
    stamp(rest, t.edge, N, N);
    for (const i of t.top) rest[i] = Math.max(rest[i], n === 0 ? dim : faint);
  });
  return { tables, rest };
});
const masa: Glyph = {
  rest: () => masaParts().rest,
  fx: () => {
    const { tables } = masaParts();
    // Masalar sırayla dolar: dolan masa parlar, önceki açık kalır; tur bitince hepsi boşalır.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w, 0.9);
      tables.forEach((t, n) => {
        put(b, t.edge);
        const at = 0.08 + n * 0.17;
        const seated = w >= at ? out : 0;
        const level = faint + (dim - faint) * (n === 0 ? 1 - k : 0) + (mid - faint) * k * seated;
        light(b, t.top, level);
        heat(b, t.top, k * flash(w, at, 0.1) * 0.8);
      });
    });
  },
};

// --- mutfak: aşçı şapkası --------------------------------------------------------------------------------
const mutfakParts = once(() => {
  const mask = pen()
    .disc(15, 22, 7.5)
    .disc(24, 16.5, 9)
    .disc(33, 22, 7.5)
    .fill([[12.5, 24], [35.5, 24], [33.5, 33], [14.5, 33]], 1).field;
  const crown = outline(mask);
  const band = pen()
    .fill(rect(14.5, 32.5, 33.5, 40.5), dim)
    .line(rect(14.5, 32.5, 33.5, 40.5))
    .line([[19.5, 26.5], [19.5, 31.5]], mid)
    .line([[28.5, 26.5], [28.5, 31.5]], mid).field;
  const rest = new Float32Array(crown);
  stamp(rest, band, N, N);
  return { rest, crownCells: indices(crown), bandCells: cellsIn(14, 32, 33, 40) };
});
const mutfak: Glyph = {
  rest: () => mutfakParts().rest,
  fx: () => {
    const { rest, crownCells, bandCells } = mutfakParts();
    // Şapkanın üstünden çapraz bir ışık geçer, ardından şapka küçük bir zıplayışla "hazır" der.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const hop = w >= 0.6 && w < 0.78 ? Math.sin(span(w, 0.6, 0.78) * Math.PI) : 0;
      const dy = -Math.round(hop * 3 * k);
      put(b, rest, 1, 0, dy);
      const sweep = -8 + span(w, 0.08, 0.56) * 80;
      if (w > 0.08 && w < 0.56)
        for (const i of crownCells) {
          const d = (i % N) + ((i / N) | 0) * 0.6 - sweep;
          const v = k * Math.exp(-(d * d) / 10) * 0.9;
          if (v > b.heat[i]) b.heat[i] = v;
        }
      const glow = k * flash(w, 0.6, 0.2);
      if (glow > 0) for (const i of bandCells) plot(b.heat, i % N, ((i / N) | 0) + dy, glow);
    });
  },
};

// --- odeme: banka kartı (şerit, çip, temassız dalgaları, kart numarası) -------------------------------------
const odemeParts = once(() => {
  const card = roundRect(4.5, 11.5, 43.5, 36.5, 3);
  const body = pen()
    .fill(card, faint)
    .line(card)
    .fill(rect(5, 16, 43, 20), dim)
    .fill(rect(10, 25, 15, 29), dim)
    .line(rect(9.5, 24.5, 15.5, 29.5))
    .line([[9.5, 27.5], [15.5, 27.5]], mid)
    .line([[35.5, 33.5], [39.5, 33.5]], dim).field;
  const waves = [3, 6, 9].map((r) => indices(pen().line(arc(18, 27, r, -Math.PI / 4, Math.PI / 4, 12)).field));
  const digits = [9, 15, 21, 27].flatMap((c) => row(33, c, c + 3));
  const edge = indices(pen().line(card).field);
  const rest = new Float32Array(body);
  for (const cells of waves) for (const i of cells) rest[i] = Math.max(rest[i], mid);
  for (const i of digits) rest[i] = mid;
  return { body, waves, digits, edge, rest };
});
const odeme: Glyph = {
  rest: () => odemeParts().rest,
  fx: () => {
    const { body, waves, digits, edge } = odemeParts();
    // Temassız dalgaları üç kez içten dışa yanar, sonra kartın kenarı "onaylandı" diye parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      light(b, digits, mid + (full - mid) * k * (w >= 0.62 ? tail(w) : 0));
      waves.forEach((cells, n) => {
        let on = 0;
        for (const beat of [0.06, 0.24, 0.42]) on = Math.max(on, flash(w, beat + n * 0.045, 0.14));
        light(b, cells, mid + (full - mid) * k * on);
        heat(b, cells, k * on * 0.7);
      });
      heat(b, edge, k * flash(w, 0.62, 0.2));
    });
  },
};

// --- panel: yönetim panosu (yan menü, iki özet kutusu, çubuk grafik) ---------------------------------------
const BARS = [
  { col: 17, height: 6 },
  { col: 22, height: 10 },
  { col: 27, height: 8 },
  { col: 32, height: 13 },
  { col: 37, height: 16 },
];
const BAR_FLOOR = 37;
function drawBar(b: Buffers, col: number, height: number, gain: number, hotTop: number) {
  if (height < 1) return;
  const top = BAR_FLOOR - height + 1;
  for (let r = top; r <= BAR_FLOOR; r++) {
    plot(b.lit, col, r, full * gain);
    plot(b.lit, col + 1, r, (r === top ? full : dim) * gain);
    plot(b.lit, col + 2, r, full * gain);
  }
  if (hotTop > 0) for (let c = col; c <= col + 2; c++) plot(b.heat, c, top, hotTop);
}
const panelParts = once(() => {
  const frame = roundRect(4.5, 6.5, 43.5, 41.5, 2.5);
  const body = pen()
    .fill(frame, faint)
    .line(frame)
    .line([[13.5, 6.5], [13.5, 41.5]], mid)
    .line([[7.5, 11.5], [10.5, 11.5]])
    .line([[7.5, 15.5], [10.5, 15.5]], dim)
    .line([[7.5, 19.5], [10.5, 19.5]], dim)
    .line([[7.5, 23.5], [10.5, 23.5]], dim)
    .fill(rect(17, 10, 27, 16), dim)
    .line([[19.5, 12.5], [24.5, 12.5]])
    .fill(rect(30, 10, 41, 16), dim)
    .line([[32.5, 12.5], [36.5, 12.5]])
    .line([[16.5, 38.5], [40.5, 38.5]], dim).field;
  const rest = new Float32Array(body);
  const still: Buffers = { cols: N, rows: N, lit: rest, heat: new Float32Array(N * N) };
  for (const bar of BARS) drawBar(still, bar.col, bar.height, 1, 0);
  return { body, rest };
});
const panel: Glyph = {
  rest: () => panelParts().rest,
  fx: () => {
    const { body } = panelParts();
    // Çubuklar soldan sağa sırayla büyür, yerine otururken biraz taşar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w);
      put(b, body);
      BARS.forEach((bar, n) => {
        const t = span(w, 0.08 + n * 0.08, 0.3 + n * 0.08);
        const grown = t <= 0 ? 0 : settle(t) * out;
        const height = Math.round(bar.height * (1 - k * (1 - grown)));
        drawBar(b, bar.col, height, 1, t > 0 && t < 1 ? k * (1 - t) : 0);
      });
    });
  },
};

// --- recete: mutfak terazisi (kefe, gövde, ibre; reçete maliyeti tartılır) ---------------------------------
const NEEDLE = { from: -2.6, to: -0.5, rest: -1.05, poses: 25, length: 3.4 };
const receteParts = once(() => {
  const bowl = arc(24, 12.5, 11.5, 0, Math.PI, 24);
  const base: Point[] = [[13.5, 27.5], [34.5, 27.5], [37.5, 42.5], [10.5, 42.5], [13.5, 27.5]];
  const body = pen()
    .fill(bowl, faint)
    .line([...bowl, bowl[0]])
    .fill(rect(21, 24, 27, 27), dim)
    .fill(base, faint)
    .line(base)
    .line(arc(24, 35, 4.5, 0, TAU, 24))
    .disc(24, 35, 0.8).field;
  const poses = Array.from({ length: NEEDLE.poses }, (_, n) => {
    const a = NEEDLE.from + ((NEEDLE.to - NEEDLE.from) * n) / (NEEDLE.poses - 1);
    return pen().line([[24, 35], [24 + Math.cos(a) * NEEDLE.length, 35 + Math.sin(a) * NEEDLE.length]]).field;
  });
  // Malzemeler: kefenin üstünde bekler, düşünce kefenin dibine yerleşir.
  const drops = [
    { x: 18, y: 7, land: 20 },
    { x: 24, y: 5, land: 21 },
    { x: 29, y: 8, land: 20 },
  ];
  const poseOf = (angle: number) =>
    poses[Math.round(clamp((angle - NEEDLE.from) / (NEEDLE.to - NEEDLE.from)) * (NEEDLE.poses - 1))];
  const rest = new Float32Array(body);
  stamp(rest, poseOf(NEEDLE.rest), N, N);
  for (const d of drops) for (const i of cellsIn(d.x, d.y, d.x + 1, d.y + 1)) rest[i] = mid;
  return { body, poseOf, drops, rest, dial: indices(pen().line(arc(24, 35, 4.5, 0, TAU, 24)).field) };
});
const recete: Glyph = {
  rest: () => receteParts().rest,
  fx: () => {
    const { body, poseOf, drops, dial } = receteParts();
    let angle = NEEDLE.rest;
    let speed = 0;
    // Malzemeler tek tek kefeye düşer; her düşüşte ibre yaylanarak ilerler, sonunda kadran parlar.
    return fxOf((b, k, time, dt) => {
      const w = phase(time);
      const out = tail(w, 0.9);
      put(b, body);
      let landed = 0;
      drops.forEach((d, n) => {
        const fall = span(w, 0.08 + n * 0.16, 0.17 + n * 0.16);
        const y = Math.round(d.y + (d.land - d.y) * fall * fall * k * out);
        const cells = cellsIn(d.x, y, d.x + 1, y + 1);
        light(b, cells, mid + (full - mid) * k * (fall >= 1 ? out : 0));
        heat(b, cells, k * (fall > 0 && fall < 1 ? 1 : flash(w, 0.17 + n * 0.16, 0.08)));
        if (fall >= 1) landed += out;
      });
      const target = NEEDLE.rest + (NEEDLE.from + ((NEEDLE.to - NEEDLE.from) * landed) / drops.length - NEEDLE.rest) * k;
      speed += (90 * (target - angle) - 9 * speed) * dt;
      angle = clamp(angle + speed * dt, NEEDLE.from - 0.3, NEEDLE.to + 0.3);
      put(b, poseOf(angle));
      heat(b, dial, k * flash(w, 0.62, 0.2));
    });
  },
};

// --- stok: üst üste üç koli --------------------------------------------------------------------------------
const stokParts = once(() => {
  const box = (x: number, y: number) => {
    const edge = rect(x + 0.5, y + 0.5, x + 17.5, y + 15.5);
    return pen()
      .fill(edge, faint)
      .line(edge)
      .fill(rect(x + 8, y + 1, x + 10, y + 6), mid)
      .fill(rect(x + 11, y + 10, x + 15, y + 13), dim).field;
  };
  const lower = pen(box(5, 25)).field;
  stamp(lower, box(25, 25), N, N);
  const upper = box(15, 8);
  const rest = new Float32Array(lower);
  stamp(rest, upper, N, N);
  return { lower, upper, rest, tape: cellsIn(23, 9, 24, 13), upperCells: indices(upper) };
});
const stok: Glyph = {
  rest: () => stokParts().rest,
  fx: () => {
    const { lower, upper, tape } = stokParts();
    // Üstteki koli kalkar, yenisi yukarıdan düşüp iki koliye oturur ve bandı parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, lower);
      let dy = 0;
      if (w >= 0.06 && w < 0.24) dy = -(span(w, 0.06, 0.24) ** 2) * 30;
      else if (w >= 0.24 && w < 0.34) dy = -30;
      else if (w >= 0.34 && w < 0.5) dy = -(1 - span(w, 0.34, 0.5) ** 2) * 30;
      else if (w >= 0.5 && w < 0.62) dy = -Math.sin(span(w, 0.5, 0.62) * Math.PI) * 2;
      const shift = Math.round(dy * k);
      put(b, upper, 1, 0, shift);
      const land = k * flash(w, 0.5, 0.14);
      if (land > 0) for (const i of tape) plot(b.heat, i % N, ((i / N) | 0) + shift, land);
    });
  },
};

// --- qr: karekod (üç köşe işareti ve temsili veri modülleri; okunabilir bir kod değildir) ------------------
const QR = { modules: 21, unit: 2, origin: 3 };
const qrParts = once(() => {
  const finders = new Float32Array(N * N);
  const data = new Float32Array(N * N);
  const paint = (into: Field, mx: number, my: number, level: number) => {
    for (let dy = 0; dy < QR.unit; dy++)
      for (let dx = 0; dx < QR.unit; dx++) plot(into, QR.origin + mx * QR.unit + dx, QR.origin + my * QR.unit + dy, level);
  };
  const corner = (mx: number, my: number) => {
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 7; x++) {
        const ring = x === 0 || x === 6 || y === 0 || y === 6;
        const core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        if (ring || core) paint(finders, mx + x, my + y, full);
      }
  };
  corner(0, 0);
  corner(14, 0);
  corner(0, 14);
  const reserved = (x: number, y: number) => (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
  for (let y = 0; y < QR.modules; y++)
    for (let x = 0; x < QR.modules; x++) {
      if (reserved(x, y)) continue;
      const set = x === 6 || y === 6 ? (x + y) % 2 === 0 : hash(x * 1.7 + 5, y * 2.3 + 11) > 0.52;
      if (set) paint(data, x, y, mid);
    }
  const rest = new Float32Array(finders);
  stamp(rest, data, N, N);
  return { finders, data, rest, finderCells: indices(finders), dataCells: indices(data) };
});
const qr: Glyph = {
  rest: () => qrParts().rest,
  fx: () => {
    const { finders, data, finderCells, dataCells } = qrParts();
    const top = QR.origin;
    const bottom = QR.origin + QR.modules * QR.unit - 1;
    // Okuyucu çizgisi yukarıdan aşağı iner; geçtiği modüller parlar, sonunda köşeler "okundu" diye yanar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, finders);
      put(b, data);
      const scanning = w >= 0.08 && w < 0.58;
      const at = top - 1 + span(w, 0.08, 0.58) * (bottom - top + 2);
      const read = w >= 0.58 ? tail(w, 0.8) : 0;
      for (const i of dataCells) {
        const r = (i / N) | 0;
        const passed = scanning && r <= at ? 1 : read;
        const v = mid + (full - mid) * k * passed;
        if (v > b.lit[i]) b.lit[i] = v;
      }
      if (scanning) {
        const line = Math.round(at);
        for (let c = top - 1; c <= bottom + 1; c++) {
          plot(b.heat, c, line, k * 0.9);
          plot(b.heat, c, line - 1, k * 0.35);
        }
      }
      heat(b, finderCells, k * flash(w, 0.6, 0.2));
    });
  },
};

// --- paket: paket servis çantası (kulp, katlanmış ağız, onay etiketi) --------------------------------------
const paketParts = once(() => {
  const bag: Point[] = [[11.5, 15.5], [36.5, 15.5], [39.5, 40.5], [8.5, 40.5], [11.5, 15.5]];
  const body = pen()
    .fill(bag, faint)
    .fill([[11.5, 15.5], [36.5, 15.5], [37.1, 20.5], [10.9, 20.5]], dim)
    .line(bag)
    .line([[10.9, 20.5], [37.1, 20.5]], mid)
    .line(arc(24, 15.5, 6.5, Math.PI, TAU, 16))
    .line(arc(24, 30.5, 5.5, 0, TAU, 28), mid).field;
  const tick = pen().line([[21.5, 30.5], [23.5, 32.5], [27.5, 28.5]]).field;
  const rest = new Float32Array(body);
  stamp(rest, tick, N, N);
  // Onay işaretinin noktaları çizim sırasıyla (soldan sağa).
  const tickCells = indices(tick).sort((a, b) => (a % N) - (b % N));
  return { body, tick, rest, tickCells };
});
const paket: Glyph = {
  rest: () => paketParts().rest,
  fx: () => {
    const { body, tickCells } = paketParts();
    const streaks = [{ r: 22, speed: 1.3 }, { r: 28, speed: 1 }, { r: 34, speed: 1.6 }];
    // Çanta yola çıkar: iki kez seker, solunda hız çizgileri akar; durunca onay işareti yeniden çizilir.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const moving = w < 0.5 ? 1 : 0;
      const hop = moving ? Math.abs(Math.sin(w * 4 * Math.PI)) : 0;
      const dy = -Math.round(hop * 2 * k);
      put(b, body, 1, 0, dy);
      const drawn = w < 0.5 ? 0 : span(w, 0.5, 0.62);
      const count = Math.round(drawn * tickCells.length);
      tickCells.forEach((i, n) => {
        const seen = n < count ? 1 : 0;
        plot(b.lit, i % N, ((i / N) | 0) + dy, full * (1 - k * (1 - seen)));
      });
      if (drawn > 0 && drawn < 1 && count > 0) heat(b, [tickCells[count - 1]], k);
      heat(b, tickCells, k * flash(w, 0.62, 0.16));
      if (moving)
        for (const s of streaks) {
          const head = 7 - ((time * 26 * s.speed) % 14);
          for (let n = 0; n < 4; n++) plot(b.lit, Math.round(head) + n, s.r, k * dim * (1 - n / 4) * (1 - span(w, 0.4, 0.5)));
        }
    });
  },
};

// --- grafik: yükselen çizgi grafiği -------------------------------------------------------------------------
const grafikParts = once(() => {
  const trend: Point[] = [[9.5, 35.5], [16.5, 29.5], [22.5, 32.5], [30.5, 20.5], [35.5, 23.5], [41.5, 10.5]];
  const axes = pen()
    .line([[6.5, 6.5], [6.5, 41.5], [42.5, 41.5]], mid).field;
  for (const r of [14, 23, 32]) for (let c = 10; c <= 40; c += 3) plot(axes, c, r, faint);
  const area = pen().fill([...trend, [41.5, 41], [9.5, 41]], faint).field;
  const line = pen().line(trend).field;
  for (const [x, y] of trend.slice(1, -1)) pen(line).disc(x, y, 1.3);
  const head = pen().line([[36.5, 10.5], [41.5, 10.5], [41.5, 15.5]]).field;
  const rest = new Float32Array(axes);
  for (const layer of [area, line, head]) stamp(rest, layer, N, N);
  return { axes, rest, areaCells: indices(area), lineCells: indices(line), headCells: indices(head) };
});
const grafik: Glyph = {
  rest: () => grafikParts().rest,
  fx: () => {
    const { axes, areaCells, lineCells, headCells } = grafikParts();
    // Çizgi soldan sağa çizilir, altı dolar; uca varınca ok başı parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w);
      put(b, axes);
      const at = 8 + span(w, 0.08, 0.58) * 35;
      const seenAt = (col: number) => (col <= at ? out : 0);
      for (const i of areaCells) {
        const v = faint * (1 - k * (1 - seenAt(i % N)));
        if (v > b.lit[i]) b.lit[i] = v;
      }
      for (const i of lineCells) {
        const col = i % N;
        const v = full * (1 - k * (1 - seenAt(col)));
        if (v > b.lit[i]) b.lit[i] = v;
        if (w > 0.08 && w < 0.58 && col <= at && col > at - 2.5) b.heat[i] = Math.max(b.heat[i], k);
      }
      const arrived = w >= 0.58 ? out : 0;
      light(b, headCells, full * (1 - k * (1 - arrived)));
      heat(b, headCells, k * flash(w, 0.58, 0.2));
    });
  },
};

// --- kasa: yazar kasa ve para çekmecesi --------------------------------------------------------------------
const kasaParts = once(() => {
  const shell: Point[] = [[11.5, 16.5], [38.5, 16.5], [42.5, 30.5], [5.5, 30.5], [11.5, 16.5]];
  const body = pen()
    .fill(rect(28, 6, 40, 12), dim)
    .line(rect(27.5, 5.5, 40.5, 12.5))
    .fill(rect(32, 13, 36, 16), dim)
    .fill(shell, faint)
    .line(shell)
    .fill(rect(30, 20, 36, 25), dim)
    .line(rect(29.5, 19.5, 36.5, 25.5)).field;
  const keys = [20, 24].flatMap((r) => [12, 16, 20, 24].map((c) => cellsIn(c, r, c + 1, r + 1)));
  const display = row(9, 31, 37);
  const total = cellsIn(30, 20, 36, 25);
  const drawer = pen()
    .fill(rect(4.5, 31.5, 43.5, 41.5), faint)
    .line(rect(4.5, 31.5, 43.5, 41.5))
    .line([[20.5, 36.5], [27.5, 36.5]]).field;
  const rest = new Float32Array(body);
  stamp(rest, drawer, N, N);
  for (const cells of keys) for (const i of cells) rest[i] = mid;
  for (const i of display) rest[i] = full;
  return { body, keys, display, total, drawer, rest };
});
const kasa: Glyph = {
  rest: () => kasaParts().rest,
  fx: () => {
    const { body, keys, display, total, drawer } = kasaParts();
    const presses = [{ key: 1, at: 0.06 }, { key: 6, at: 0.14 }, { key: 3, at: 0.22 }, { key: 4, at: 0.3 }];
    // Tuşlara basılır, toplam tuşu yanar, çekmece açılır ve bir bozukluk sekip yerine düşer.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      for (const cells of keys) light(b, cells, mid);
      for (const p of presses) heat(b, keys[p.key], k * flash(w, p.at, 0.07));
      light(b, display, full * (1 - k * (w < 0.4 && Math.floor(w * 30) % 2 ? 0.7 : 0)));
      heat(b, total, k * flash(w, 0.38, 0.12));
      const open = w < 0.42 ? 0 : w < 0.86 ? settle(span(w, 0.42, 0.62)) : 1 - span(w, 0.86, 0.96);
      put(b, drawer, 1, 0, Math.round(open * 3 * k));
      const toss = span(w, 0.48, 0.74);
      if (toss > 0 && toss < 1) {
        const y = Math.round(31 - Math.sin(toss * Math.PI) * 9);
        const cells = cellsIn(23, y, 24, y + 1);
        light(b, cells, full * k);
        heat(b, cells, k * 0.9);
      }
    });
  },
};

// --- terminal: fiş yazıcılı el terminali -------------------------------------------------------------------
const PAPER = { top: 3, slot: 16 };
const terminalParts = once(() => {
  const shell = roundRect(13.5, 16.5, 34.5, 44.5, 3);
  const body = pen()
    .fill(shell, faint)
    .line(shell)
    .line([[15.5, 16.5], [32.5, 16.5]])
    .fill(rect(17, 21, 31, 27), dim)
    .line(rect(16.5, 20.5, 31.5, 27.5)).field;
  const paper = pen()
    .fill(rect(17.5, 3.5, 30.5, 16.5), faint)
    .line(rect(17.5, 3.5, 30.5, 16.5))
    .line([[20.5, 7.5], [27.5, 7.5]], mid)
    .line([[20.5, 10.5], [25.5, 10.5]], mid)
    .line([[20.5, 13.5], [27.5, 13.5]], mid).field;
  const keys = [31, 35, 39].flatMap((r) => [18, 23, 28].map((c) => cellsIn(c, r, c + 1, r + 1)));
  const amount = row(24, 22, 28);
  const rest = new Float32Array(body);
  stamp(rest, paper, N, N);
  keys.forEach((cells, n) => {
    for (const i of cells) rest[i] = n === keys.length - 1 ? full : mid;
  });
  for (const i of amount) rest[i] = full;
  return { body, paper, keys, amount, rest };
});
const terminal: Glyph = {
  rest: () => terminalParts().rest,
  fx: () => {
    const { body, paper, keys, amount } = terminalParts();
    const height = PAPER.slot - PAPER.top;
    // Onay tuşuna basılır, fiş yuvadan satır satır çıkar; bitince kâğıt parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      keys.forEach((cells, n) => light(b, cells, n === keys.length - 1 ? full : mid));
      heat(b, keys[keys.length - 1], k * flash(w, 0.04, 0.1));
      light(b, amount, full * (1 - k * (w < 0.1 && Math.floor(w * 40) % 2 ? 0.8 : 0)));
      const fed = w < 0.1 ? 0 : w < 0.9 ? span(w, 0.1, 0.56) : 1 - span(w, 0.9, 0.98);
      const shown = Math.round(height * (1 - k * (1 - fed)));
      const shift = height - shown;
      // Kâğıt aşağı ötelenir; yuvanın altında kalan kısmı gövdenin içinde sayılır, çizilmez.
      for (let r = PAPER.top; r <= PAPER.slot - shift; r++)
        for (let c = 17; c <= 30; c++) {
          const v = paper[r * N + c];
          if (v > 0) plot(b.lit, c, r + shift, v);
        }
      if (w >= 0.1 && w < 0.56 && shown > 0) for (let c = 17; c <= 30; c++) plot(b.heat, c, PAPER.top + shift, k * 0.7);
      const done = k * flash(w, 0.56, 0.18);
      if (done > 0) for (let r = PAPER.top; r < PAPER.slot; r++) for (let c = 17; c <= 30; c++) if (paper[r * N + c] >= mid) plot(b.heat, c, r, done);
    });
  },
};

// --- kiosk: ayaklı self servis kiosk (dikey ekran, kart okuyucu, fiş yuvası, ayak) -------------------------
const kioskParts = once(() => {
  const slab = roundRect(13.5, 2.5, 34.5, 36.5, 2.5);
  const foot: Point[] = [[18.5, 41.5], [29.5, 41.5], [32.5, 44.5], [15.5, 44.5], [18.5, 41.5]];
  const body = pen()
    .fill(slab, faint)
    .line(slab)
    .line(rect(16.5, 5.5, 31.5, 24.5), mid)
    .fill(rect(18, 28, 22, 33), dim)
    .line(rect(17.5, 27.5, 22.5, 33.5), mid)
    .line([[25.5, 28.5], [31.5, 28.5]])
    .fill(rect(22, 37, 26, 41), dim)
    .line([[21.5, 37.5], [21.5, 40.5]])
    .line([[26.5, 37.5], [26.5, 40.5]])
    .fill(foot, dim)
    .line(foot).field;
  const header = row(8, 19, 28);
  const tiles = [11, 16].flatMap((r) => [18, 25].map((c) => cellsIn(c, r, c + 4, r + 3)));
  const button = cellsIn(19, 21, 28, 22);
  // Fiş: yuvanın altından aşağı uzar; durağan halde iki satır görünür.
  const paper = [29, 30, 31, 32, 33].map((r) => row(r, 26, 30));
  const rest = new Float32Array(body);
  for (const i of header) rest[i] = mid;
  for (const t of tiles) for (const i of t) rest[i] = dim;
  for (const i of button) rest[i] = full;
  for (const cells of paper.slice(0, 2)) for (const i of cells) rest[i] = mid;
  return { body, header, tiles, button, paper, rest };
});
const kiosk: Glyph = {
  rest: () => kioskParts().rest,
  fx: () => {
    const { body, header, tiles, button, paper } = kioskParts();
    const taps = [{ tile: 0, at: 0.08 }, { tile: 3, at: 0.2 }, { tile: 1, at: 0.32 }];
    // Misafir üç ürüne dokunur, öde düğmesine basar; fiş yuvadan uzar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w);
      put(b, body);
      light(b, header, mid);
      for (const t of tiles) light(b, t, dim);
      for (const tap of taps) {
        if (w < tap.at) continue;
        light(b, tiles[tap.tile], dim + (full - dim) * k * out);
        heat(b, tiles[tap.tile], k * flash(w, tap.at, 0.07));
      }
      light(b, button, full);
      heat(b, button, k * flash(w, 0.46, 0.12));
      const fed = w < 0.52 ? 0 : span(w, 0.52, 0.72) * out;
      const length = 2 + Math.round(3 * fed * k);
      for (const cells of paper.slice(0, length)) light(b, cells, mid);
      if (fed > 0 && fed < 1) heat(b, paper[length - 1], k * 0.8);
    });
  },
};

// --- market: alışveriş arabası (tel sepet, tutamak, tekerlekler; üstünde iki ürün) --------------------------
const marketParts = once(() => {
  const basket: Point[] = [[11.5, 15.5], [42.5, 15.5], [38.5, 30.5], [14.5, 30.5], [11.5, 15.5]];
  const body = pen()
    .fill(basket, faint)
    .line([[20.5, 16.5], [21.5, 29.5]], dim)
    .line([[27.5, 16.5], [27.5, 29.5]], dim)
    .line([[34.5, 16.5], [33.5, 29.5]], dim)
    .line([[13.5, 20.5], [40.5, 20.5]], dim)
    .line([[14.5, 25.5], [39.5, 25.5]], dim)
    .line(basket)
    .line([[3.5, 9.5], [9.5, 9.5], [11.5, 15.5]])
    .line([[14.5, 30.5], [16.5, 35.5], [38.5, 35.5]])
    .line(arc(18.5, 39.5, 2.5, 0, TAU, 16))
    .line(arc(35.5, 39.5, 2.5, 0, TAU, 16)).field;
  const box = pen().fill(rect(17, 8, 24, 15), dim).line(rect(16.5, 7.5, 23.5, 14.5)).line([[18.5, 10.5], [21.5, 10.5]], mid).field;
  const bottle = pen().fill(rect(29, 9, 33, 15), dim).line(rect(28.5, 8.5, 32.5, 14.5)).fill(rect(30, 5, 32, 8), full).field;
  const rim = row(15, 11, 42);
  const rest = new Float32Array(body);
  stamp(rest, box, N, N);
  stamp(rest, bottle, N, N);
  return { body, rim, rest, items: [box, bottle].map((layer) => ({ layer, cells: indices(layer) })) };
});
const market: Glyph = {
  rest: () => marketParts().rest,
  fx: () => {
    const { body, rim, items } = marketParts();
    // Ürünler tek tek yukarıdan arabaya düşer; ikisi de yerleşince sepetin ağzı parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w);
      put(b, body);
      items.forEach((item, n) => {
        const at = 0.08 + n * 0.22;
        const fall = span(w, at, at + 0.16);
        const seen = fall > 0 ? out : 0;
        put(b, item.layer, 1 - k * (1 - seen), 0, -Math.round((1 - fall * fall) * 9 * k));
        heat(b, item.cells, k * flash(w, at + 0.16, 0.1));
      });
      heat(b, rim, k * flash(w, 0.58, 0.18));
    });
  },
};

// --- magaza: mağaza cephesi (dilimli tente, vitrin, kapı) ---------------------------------------------------
const AWNING = { left: 4.5, slice: 7.8, slices: 5, hem: 15 };
const magazaParts = once(() => {
  const canopy = pen().fill([[7.5, 6], [40.5, 6], [43.5, AWNING.hem], [4.5, AWNING.hem]], 1);
  for (let n = 0; n < AWNING.slices; n++) canopy.disc(AWNING.left + AWNING.slice * (n + 0.5), AWNING.hem, AWNING.slice / 2);
  const awning = outline(canopy.field);
  // Dilimler: tentenin içi dikey şeritlere bölünür, tek sıradakiler bir basamak koyu durur.
  const slices = Array.from({ length: AWNING.slices }, () => [] as number[]);
  awning.forEach((v, i) => {
    if (!v) return;
    const n = Math.min(AWNING.slices - 1, Math.max(0, Math.floor(((i % N) + 0.5 - AWNING.left) / AWNING.slice)));
    slices[n].push(i);
    if (v < full && n % 2 === 1) awning[i] = dim;
  });
  const wall = pen()
    .fill(rect(8, 19, 40, 43), faint)
    .line([[7.5, 19.5], [7.5, 42.5]])
    .line([[40.5, 19.5], [40.5, 42.5]])
    .line([[3.5, 43.5], [44.5, 43.5]], mid)
    .line(rect(11.5, 25.5, 24.5, 36.5))
    .line(rect(28.5, 25.5, 36.5, 42.5))
    .dot(34, 34).field;
  const glass = cellsIn(12, 26, 23, 35);
  const handle = [34 * N + 34];
  const doorway = cellsIn(29, 26, 35, 41).filter((i) => i !== handle[0]);
  const rest = new Float32Array(wall);
  stamp(rest, awning, N, N);
  for (const i of glass) rest[i] = dim;
  return { wall, awning, slices, glass, doorway, handle, rest };
});
const magaza: Glyph = {
  rest: () => magazaParts().rest,
  fx: () => {
    const { wall, awning, slices, glass, doorway, handle } = magazaParts();
    // Dükkân açılır: vitrinin ışığı yanar, tentenin dilimleri soldan sağa parlar, kapı aydınlanır.
    return fxOf((b, k, time) => {
      const w = phase(time);
      const out = tail(w);
      put(b, wall);
      put(b, awning);
      light(b, glass, dim + (mid - dim) * k * (w >= 0.08 ? out : 0));
      heat(b, glass, k * flash(w, 0.08, 0.1) * 0.7);
      slices.forEach((cells, n) => heat(b, cells, k * flash(w, 0.24 + n * 0.06, 0.12) * 0.8));
      light(b, doorway, dim * k * (w >= 0.6 ? out : 0));
      heat(b, handle, k * flash(w, 0.6, 0.2));
    });
  },
};

// --- barkod: barkod çizgileri ve altında rakam yerleri (temsili; okunabilir bir kod değildir) ---------------
const BARCODE = { bits: '101' + '0011001' + '0100011' + '01010' + '1000100' + '1110010' + '101', left: 5, top: 8, data: 33, guard: 37 };
const barkodParts = once(() => {
  const bars = new Float32Array(N * N);
  const last = BARCODE.bits.length - 1;
  [...BARCODE.bits].forEach((bit, n) => {
    if (bit !== '1') return;
    // Baştaki, ortadaki ve sondaki koruma çizgileri öbürlerinden uzundur.
    const guard = n < 3 || n > last - 3 || Math.abs(n - last / 2) <= 2;
    block(bars, BARCODE.left + n, BARCODE.top, BARCODE.left + n, guard ? BARCODE.guard : BARCODE.data, full);
  });
  const digits = [9, 12, 15, 18, 28, 31, 34, 37].flatMap((c) => cellsIn(c, 36, c + 1, 37));
  const rest = new Float32Array(bars);
  for (const i of digits) rest[i] = mid;
  return { bars, digits, rest, barCells: indices(bars) };
});
const barkod: Glyph = {
  rest: () => barkodParts().rest,
  fx: () => {
    const { bars, digits, barCells } = barkodParts();
    // Okuyucu çizgisi çizgilerin üstünde bir aşağı bir yukarı gezer; okununca çizgiler parlar, rakamlar yanar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, bars);
      light(b, digits, mid + (full - mid) * k * (w >= 0.56 ? tail(w) : 0));
      if (w >= 0.08 && w < 0.52) {
        const t = span(w, 0.08, 0.52);
        const line = Math.round(11 + 20 * (t < 0.5 ? 2 * t : 2 - 2 * t));
        for (let c = BARCODE.left - 2; c <= BARCODE.left + BARCODE.bits.length + 1; c++) plot(b.heat, c, line, k * 0.85);
      }
      heat(b, barCells, k * flash(w, 0.56, 0.2));
    });
  },
};

// --- telefon: konuşan telefon (ekranda konuşma balonları, sağında ses dalgaları; AI Telefon Asistanı) ---------
const telefonParts = once(() => {
  const shell = roundRect(8.5, 5.5, 27.5, 42.5, 3);
  const body = pen()
    .fill(shell, faint)
    .line(shell)
    .line(rect(11.5, 10.5, 24.5, 35.5), mid)
    .line([[15.5, 8.5], [20.5, 8.5]], mid)
    .line([[16.5, 38.5], [19.5, 38.5]], mid).field;
  // Balonlar: asistan solda, arayan sağda; sonuncusu rezervasyon onayı.
  const bubbles = [cellsIn(13, 13, 20, 15), cellsIn(16, 19, 23, 21), cellsIn(13, 25, 21, 27)];
  const levels = [mid, dim, full];
  const waves = [5, 9, 13].map((r) => indices(pen().line(arc(28, 22, r, -Math.PI / 4, Math.PI / 4, 18)).field));
  const waveLevels = [full, mid, dim];
  const rest = new Float32Array(body);
  bubbles.forEach((cells, n) => {
    for (const i of cells) rest[i] = levels[n];
  });
  waves.forEach((cells, n) => {
    for (const i of cells) rest[i] = Math.max(rest[i], waveLevels[n]);
  });
  return { body, bubbles, levels, waves, waveLevels, rest };
});
const telefon: Glyph = {
  rest: () => telefonParts().rest,
  fx: () => {
    const { body, bubbles, levels, waves, waveLevels } = telefonParts();
    // Telefon çalar: ses dalgaları içten dışa üç kez yanar; ardından konuşma balonları sırayla belirir,
    // sonuncusu (rezervasyon onayı) parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      const ringing = w < 0.36;
      const t = ringing ? (w % 0.12) / 0.12 : 0;
      waves.forEach((cells, n) => {
        light(b, cells, waveLevels[n] * (1 - k * (ringing ? 0 : 0.5)));
        if (ringing) heat(b, cells, k * flash(t, n * 0.22, 0.45));
      });
      bubbles.forEach((cells, n) => {
        const on = w >= 0.42 + n * 0.12 && w < 0.95 ? 1 : 0;
        light(b, cells, levels[n] * (1 - k * (1 - on)));
      });
      heat(b, bubbles[2], k * flash(w, 0.66, 0.24));
    });
  },
};

// ============================ NextGen Detector (DALSAN İSG) glifleri ============================
/** Hücreleri soldan sağa (sütun sırasıyla) dizer: çizgiyi "çizilerek" yakmak için. */
const byCol = (cells: number[]) => [...cells].sort((a, b) => (a % N) - (b % N) || a - b);
/** Hücreleri bir noktaya uzaklığına göre dizer (içten dışa yanma). */
const byDistance = (cells: number[], cx: number, cy: number) =>
  [...cells].sort((a, b) => Math.hypot((a % N) - cx, Math.floor(a / N) - cy) - Math.hypot((b % N) - cx, Math.floor(b / N) - cy));
const restOf = (...layers: Field[]) => {
  const out = new Float32Array(N * N);
  for (const l of layers) for (let i = 0; i < out.length; i++) if (l[i] > out[i]) out[i] = l[i];
  return out;
};

// --- kamera: duvara bağlı güvenlik kamerası, önünde görüş konisi --------------------------------------------
const kameraParts = once(() => {
  const body = pen()
    .fill(roundRect(7.5, 14.5, 33.5, 26.5, 2.5), faint)
    .line(roundRect(7.5, 14.5, 33.5, 26.5, 2.5))
    .fill(rect(34, 15, 38, 26), dim)
    .line(rect(33.5, 15.5, 38.5, 25.5))
    .line([[20.5, 26.5], [20.5, 33.5], [9.5, 33.5]])
    .fill(rect(4, 29, 8, 38), dim)
    .line(rect(4.5, 29.5, 8.5, 38.5))
    .field;
  const rec = indices(pen().disc(12.5, 18.5, 1.2, full).field);
  const lens = indices(pen().disc(36.5, 20.5, 1.6, full).field);
  const cone = pen().line([[39.5, 17.5], [46.5, 8.5]], dim).line([[39.5, 23.5], [46.5, 33.5]], dim).field;
  // Koninin içindeki tarama sütunları (her biri birkaç hücre), soldan sağa.
  const sweeps = [41, 43, 45].map((c) => {
    const spread = (c - 39) * 1.25;
    return indices(pen().line([[c + 0.5, 20.5 - spread], [c + 0.5, 20.5 + spread]], mid).field);
  });
  const rest = restOf(body, cone);
  for (const i of rec) rest[i] = mid;
  for (const i of lens) rest[i] = full;
  return { body, cone, rec, lens, sweeps, rest };
});
const kamera: Glyph = {
  rest: () => kameraParts().rest,
  fx: () => {
    const { body, cone, rec, lens, sweeps } = kameraParts();
    // Kayıt ışığı yanıp söner, görüş konisi içten dışa taranır; her taramada mercek parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      put(b, cone);
      light(b, lens, full);
      const blink = (w * 4) % 1 < 0.5 ? 1 : 0;
      light(b, rec, mid + (full - mid) * k * blink);
      heat(b, rec, k * blink * 0.9);
      const t = (w * 2) % 1;
      sweeps.forEach((cells, n) => {
        const v = flash(t, n * 0.18, 0.35);
        light(b, cells, mid * k * v);
        heat(b, cells, k * v * 0.6);
      });
      heat(b, lens, k * flash(t, 0, 0.3));
    });
  },
};

// --- forklift: direk, çatallar, yük, kabin ve tepe lambası ---------------------------------------------------
const forkliftParts = once(() => {
  const body = pen()
    .fill([[8.5, 24.5], [31.5, 24.5], [31.5, 35.5], [8.5, 35.5]], faint)
    .line([[8.5, 24.5], [31.5, 24.5], [31.5, 35.5], [8.5, 35.5], [8.5, 24.5]])
    .fill(rect(5, 26, 8, 35), dim)
    .line([[13.5, 24.5], [13.5, 12.5], [28.5, 12.5], [28.5, 24.5]])
    .line([[33.5, 6.5], [33.5, 39.5]])
    .line([[36.5, 6.5], [36.5, 39.5]], mid)
    .line(arc(14.5, 38.5, 3.5))
    .line(arc(27.5, 38.5, 3.5))
    .dot(14, 38, mid)
    .dot(27, 38, mid)
    .field;
  const forks = pen().line([[36.5, 30.5], [36.5, 38.5], [45.5, 38.5]]).fill(rect(38, 29, 45, 36), dim).line(rect(37.5, 28.5, 45.5, 36.5)).field;
  const beacon = indices(pen().disc(20.5, 10.5, 1.3, full).field);
  const rest = restOf(body, forks);
  for (const i of beacon) rest[i] = mid;
  return { body, forks, beacon, rest };
});
const forklift: Glyph = {
  rest: () => forkliftParts().rest,
  fx: () => {
    const { body, forks, beacon } = forkliftParts();
    // Yük çatallarla yukarı kalkar ve iner; tepe lambası turuncu döner (yanıp söner).
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      const lift = Math.round(k * 14 * Math.sin(Math.PI * clamp(w / 0.85)));
      put(b, forks, 1, 0, -lift);
      const blink = (w * 6) % 1 < 0.5 ? 1 : 0;
      light(b, beacon, mid + (full - mid) * k * blink);
      heat(b, beacon, k * blink);
    });
  },
};

// --- kisi: baretli ve yelekli çalışan ----------------------------------------------------------------------
const kisiParts = once(() => {
  const head = pen().fill(arc(24.5, 20.5, 4.5), faint).line(arc(24.5, 20.5, 4.5)).field;
  const helmetPts: Point[] = [...arc(24.5, 15.5, 7, Math.PI, TAU), [31.5, 15.5]];
  const helmet = pen().fill(helmetPts, dim).line(helmetPts).line([[15.5, 15.5], [33.5, 15.5]]).field;
  const vestPts: Point[] = [[15.5, 27.5], [33.5, 27.5], [35.5, 43.5], [13.5, 43.5], [15.5, 27.5]];
  const vest = pen().fill(vestPts, faint).line(vestPts).field;
  const stripes = pen().line([[14.5, 35.5], [34.5, 35.5]]).line([[20.5, 27.5], [20.5, 43.5]], mid).line([[28.5, 27.5], [28.5, 43.5]], mid).field;
  const helmetCells = indices(helmet);
  const stripeCells = indices(stripes);
  const scan = Array.from({ length: 10 }, (_, n) => row(8 + n * 4, 10, 38));
  return { head, helmet, vest, stripes, helmetCells, stripeCells, scan, rest: restOf(head, helmet, vest, stripes) };
});
const kisi: Glyph = {
  rest: () => kisiParts().rest,
  fx: () => {
    const { head, helmet, vest, stripes, helmetCells, stripeCells, scan } = kisiParts();
    // Tarama çizgisi tepeden aşağı iner (tespit); geçtiği an önce baret, sonra yelek şeritleri parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, head); put(b, vest); put(b, helmet); put(b, stripes);
      const t = span(w, 0.05, 0.55);
      scan.forEach((cells, n) => {
        const v = flash(t, n / scan.length, 0.12) * k;
        light(b, cells, faint + (dim - faint) * v);
      });
      heat(b, helmetCells, k * flash(w, 0.2, 0.3));
      heat(b, stripeCells, k * flash(w, 0.42, 0.3));
    });
  },
};

// --- bolge: zemine çizilmiş yasak alan ve ortasında uyarı üçgeni ---------------------------------------------
const bolgeParts = once(() => {
  const quad: Point[] = [[8.5, 16.5], [40.5, 16.5], [45.5, 41.5], [3.5, 41.5], [8.5, 16.5]];
  const edge = indices(pen().line(quad, mid).field);
  const hatch = pen();
  for (let x = -24; x < 48; x += 6) hatch.line([[x + 8.5, 41.5], [x + 21.5, 17.5]], faint);
  const inside = pen().fill(quad, 1).field;
  const hatchField = hatch.field;
  for (let i = 0; i < hatchField.length; i++) if (!inside[i]) hatchField[i] = 0;
  const tri: Point[] = [[24.5, 21.5], [33.5, 36.5], [15.5, 36.5], [24.5, 21.5]];
  const sign = pen().fill(tri, dim).line(tri).line([[24.5, 26.5], [24.5, 31.5]]).dot(24, 34, full).field;
  const signCells = indices(sign);
  const rest = restOf(hatchField, sign);
  for (const i of edge) rest[i] = Math.max(rest[i], mid);
  // Kenar hücreleri çevre boyunca sıralı: yürüyen kesik çizgi için.
  const ordered = byDistance(edge, 8, 16);
  return { hatchField, sign, signCells, edge: ordered, rest };
});
const bolge: Glyph = {
  rest: () => bolgeParts().rest,
  fx: () => {
    const { hatchField, sign, signCells, edge } = bolgeParts();
    // Alanın kenarı yürüyen kesik çizgiye döner; üçgen her turda turuncu yanar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, hatchField);
      put(b, sign);
      const shift = Math.floor(w * 24);
      edge.forEach((cell, n) => {
        const on = ((n + shift) >> 1) % 2 === 0 ? 1 : 0;
        light(b, [cell], mid * (1 - k * (1 - on)) + full * k * on * 0.4);
      });
      const pulse = flash((w * 2) % 1, 0.1, 0.5);
      heat(b, signCells, k * pulse);
    });
  },
};

// --- hoparlor: hoparlör ve içten dışa üç ses dalgası ----------------------------------------------------------
const hoparlorParts = once(() => {
  const cone: Point[] = [[7.5, 19.5], [14.5, 19.5], [24.5, 10.5], [24.5, 37.5], [14.5, 28.5], [7.5, 28.5], [7.5, 19.5]];
  const body = pen().fill(cone, faint).line(cone).line([[14.5, 19.5], [14.5, 28.5]], mid).field;
  const waves = [6, 11, 16].map((r) => indices(pen().line(arc(26.5, 24, r, -Math.PI / 3.2, Math.PI / 3.2, 18), mid).field));
  const levels = [full, mid, mid];
  const rest = restOf(body);
  waves.forEach((cells, n) => { for (const i of cells) rest[i] = Math.max(rest[i], levels[n]); });
  return { body, waves, levels, rest };
});
const hoparlor: Glyph = {
  rest: () => hoparlorParts().rest,
  fx: () => {
    const { body, waves, levels } = hoparlorParts();
    // Anons: dalgalar içten dışa sırayla yanar, döngü üç kez tekrarlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      const t = (w * 3) % 1;
      waves.forEach((cells, n) => {
        const v = flash(t, n * 0.2, 0.45);
        light(b, cells, levels[n] * (1 - k * 0.6) + full * k * v);
        heat(b, cells, k * v);
      });
    });
  },
};

// --- kalkan: kalkan ve onay işareti (kişisel hesap, güvenli giriş) --------------------------------------------
const kalkanParts = once(() => {
  const shape: Point[] = [[24.5, 5.5], [39.5, 10.5], [39.5, 22.5], [36.5, 31.5], [30.5, 38.5], [24.5, 43.5], [18.5, 38.5], [12.5, 31.5], [9.5, 22.5], [9.5, 10.5], [24.5, 5.5]];
  const body = pen().fill(shape, faint).line(shape).field;
  const check = byCol(indices(pen().line([[16.5, 24.5], [22.5, 30.5], [33.5, 17.5]]).field));
  const rest = restOf(body);
  for (const i of check) rest[i] = full;
  return { body, check, rest };
});
const kalkan: Glyph = {
  rest: () => kalkanParts().rest,
  fx: () => {
    const { body, check } = kalkanParts();
    // Onay işareti soldan sağa çizilir, bitince parlar.
    return fxOf((b, k, time) => {
      const w = phase(time);
      put(b, body);
      const drawn = span(w, 0.1, 0.5);
      check.forEach((cell, n) => {
        const on = n / check.length <= drawn ? 1 : 0;
        light(b, [cell], full * (1 - k * (1 - on)));
      });
      heat(b, check, k * flash(w, 0.52, 0.3) * tail(w));
    });
  },
};

// --- Kayıt -------------------------------------------------------------------------------------------------
export const GLYPHS = {
  asil, pos, fis, masa, mutfak, odeme, panel, recete, stok, qr, paket, grafik, kasa, terminal, kiosk, market, magaza, barkod,
  telefon, nextgen: asil, kamera, forklift, kisi, bolge, hoparlor, kalkan,
};
export type GlyphName = keyof typeof GLYPHS;
export const GLYPH_NAMES = Object.keys(GLYPHS) as GlyphName[];

const characters = new Map<string, Glyph>();
/** Tek harf ya da rakamdan 48 × 48 glif ("ilke" cihazları, adım sayacı). Türkçe harfler de olur. */
export function char(ch: string): Glyph {
  const key = [...upper(ch)][0] ?? ' ';
  let made = characters.get(key);
  if (!made) {
    made = { rest: once(() => charField(key)) };
    characters.set(key, made);
  }
  return made;
}

const blank: Glyph = { rest: once(() => new Float32Array(N * N)) };

/** Ada göre glif. Tek karakter verilirse o harfin glifi döner; bilinmeyen ad boş ekran verir. */
export function glyph(name: string): Glyph {
  if (Object.hasOwn(GLYPHS, name)) return GLYPHS[name as GlyphName];
  return [...name].length === 1 ? char(name) : blank;
}
