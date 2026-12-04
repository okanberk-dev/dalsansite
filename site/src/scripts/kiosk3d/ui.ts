// Ekran arayüzleri: saha ekranındaki NextGen Detector izleme ekranı ve altındaki hoparlörün yüzü. İkisi tek bir
// doku atlasına çizilen öğe listeleridir ve izleme durumundan (UiState) üretilir: canlı izleme → uyarı → kabul.
// Aynı listeler üç yerde kullanılır: tarayıcıda 2B tuvale boyanıp WebGL dokusu olur (paintAtlas), derlemede
// perspektife izdüşürülüp durağan SVG'ye girer (still.ts), dokunma bölgeleri isabet testini besler (Hit).
// Renkler ton adıyla verilir; ton → CSS değişkeni eşlemesi TONES'tadır (Kiosk3D.astro tanımlar).
// Kameralar, bölümler ve olay numarası örnektir; ekran bunu kendi üstünde yazar.
import { MARK_BODY, MARK_EYE, MARK_HOLE } from '@/data/mark';

export const TONES = {
  bg: '--k-ui-bg',
  panel: '--k-ui-panel',
  line: '--k-ui-line',
  ink: '--k-ui-ink',
  muted: '--k-ui-muted',
  accent: '--k-accent',
  onAccent: '--k-ui-on-accent',
  ok: '--k-ok',
  paper: '--k-paper',
  print: '--k-ui-print',
} as const;
export type Tone = keyof typeof TONES;

interface Common {
  fill: Tone;
  alpha?: number;
  /** İnce ayrıntı: yalnız dokuda çizilir, durağan SVG'ye girmez. */
  fine?: boolean;
}
export type Item =
  | (Common & { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; stroke?: Tone })
  | (Common & { k: 'dot'; x: number; y: number; r: number })
  /** NextGen Detector işareti (src/data/mark.ts): sol üst köşesi x, y; kenarı size. Gövde `fill`, göz bebeği `eye` tonunda. */
  | (Common & { k: 'mark'; x: number; y: number; size: number; eye: Tone })
  | (Common & { k: 'text'; x: number; y: number; text: string; size: number; weight?: number; align?: 'left' | 'center' | 'right' })
  /** Yuvarlak uçlu çizgi: `arc` verilirse (yarıçap, başlangıç, bitiş açısı) ilk noktanın çevresinde yay çizilir. Yalnız dokuda. */
  | (Common & { k: 'line'; points: [number, number][]; width: number; arc?: [number, number, number] });

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Atlas {
  width: number;
  height: number;
  regions: Record<string, Box>;
}

/** Saha ekranı atlası: sol şerit ekran (9:16), sağda hoparlörün yüzü. Bölgeler arası boşluk doku taşmasını keser. */
export const ATLAS: Atlas = {
  width: 776,
  height: 960,
  regions: {
    screen: { x: 0, y: 0, w: 540, h: 960 },
    reader: { x: 560, y: 0, w: 204, h: 272 },
  },
};

// --- İzleme durumu ------------------------------------------------------------------------------------------
// Akış: canlı izleme (order) → bir kamerada kural bozulur, ekranda bant çıkar, anons çalar (pay) → kabul (done).
export type Phase = 'order' | 'pay' | 'done';
/** Dokunulabilir öğenin eylemi. (Adlar motorun ilk sürümünden kalır: add = kamerada örnek ihlal, card = kabul.) */
export type Action =
  | { t: 'tab'; i: number }
  | { t: 'add'; i: number }
  | { t: 'pay' }
  | { t: 'back' }
  | { t: 'card' }
  | { t: 'tear' }
  | { t: 'drawer' };
export interface Hit extends Box {
  action: Action;
}

/** Ekranın köşesindeki "örnek ekran" notu. Site yalnız Türkçe; işlev eski çağıranlar için kalır. */
export const NOTE = { screen: 'örnek ekran' };
export function setNoteLang(_lang: 'tr' | 'en') {
  NOTE.screen = 'örnek ekran';
}

/** Bölümler (ekrandaki sekmeler). Örnektir. */
export const TABS = ['Üretim', 'Depo', 'Sevkiyat', 'Bakım'] as const;
export const PER_TAB = 6;
/** Kural adı → sahada okunan anons. Anons metinleri ayarlanabilir; bunlar örnektir. */
export const RULES: Record<string, string> = {
  'Baret yok': 'Lütfen baret takınız',
  'Yelek yok': 'Lütfen reflektif yelek giyiniz',
  'Yasak bölge': 'Bu alana giriş yasaktır',
  'Güvenli mesafe': 'Araçla mesafenizi koruyunuz',
  'Yaya yolu': 'Lütfen yaya yolunu kullanınız',
  'Araç hızı': 'Lütfen hızınızı düşürünüz',
  'Kişi sınırı': 'Alandaki kişi sayısı fazla',
};
/** Kameralar bölüm sırasıyla, her bölümde altı tane: [kamera adı, o kamerada örnek bozulan kural]. Örnektir. */
export const PRODUCTS: [string, string][] = [
  ['Hat 1', 'Baret yok'], ['Hat 2', 'Yelek yok'], ['Pres alanı', 'Yasak bölge'], ['Kaynak', 'Baret yok'], ['Montaj', 'Yelek yok'], ['Paketleme', 'Kişi sınırı'],
  ['Raf 1', 'Güvenli mesafe'], ['Raf 2', 'Yasak bölge'], ['Forklift yolu', 'Güvenli mesafe'], ['Giriş', 'Yaya yolu'], ['Şarj alanı', 'Yasak bölge'], ['Soğuk oda', 'Kişi sınırı'],
  ['Rampa 1', 'Güvenli mesafe'], ['Rampa 2', 'Güvenli mesafe'], ['Saha', 'Araç hızı'], ['Kantar', 'Yaya yolu'], ['Bekleme', 'Yasak bölge'], ['Kapı', 'Araç hızı'],
  ['Atölye', 'Baret yok'], ['Kompresör', 'Yasak bölge'], ['Kazan dairesi', 'Kişi sınırı'], ['Vinç', 'Baret yok'], ['Trafo', 'Yasak bölge'], ['Yedek parça', 'Yelek yok'],
];
export const CAMERAS = PRODUCTS;
/** İlk olay numarası; her kabulde bir artar. */
export const FIRST_ORDER = 127;

export interface Printed {
  no: number;
  lines: number;
  total: number;
}
export interface UiState {
  phase: Phase;
  tab: number;
  /** Kamera başına bu turdaki olay (CAMERAS sırasıyla). */
  counts: number[];
  /** Olay numarası. */
  orderNo: number;
  /** Az önce dokunulan kamera (kısa vurgu); yoksa -1. */
  flash: number;
  /** Düğme titreme kayması (px). */
  shake: number;
  /** Kabul edilen olay; yoksa null. */
  printed: Printed | null;
  /** Uyarıdaki kamera; yoksa -1. */
  cam: number;
}

/** Açılış durumu: Üretim'de Hat 1'de baret uyarısı (durağan çizim de bunu gösterir). */
export function initialState(): UiState {
  const counts = CAMERAS.map(() => 0);
  counts[0] = 1;
  return { phase: 'pay', tab: 0, counts, orderNo: FIRST_ORDER, flash: -1, shake: 0, printed: null, cam: 0 };
}

export const itemCount = (s: UiState) => s.counts.reduce((sum, n) => sum + n, 0);
/** Bu turdaki olay sayısı (eski adıyla). */
export const totalOf = itemCount;
export const money = (n: number) => String(n);
export const cameraOf = (s: UiState) => (s.cam >= 0 ? CAMERAS[s.cam] : CAMERAS[0]);

// --- Saha ekranı (540 × 960) ---------------------------------------------------------------------------------
const TILE = { x: 30, y: 260, w: 232, h: 178, gap: 16 };
const tileBox = (i: number): Box => ({ x: TILE.x + (i % 2) * (TILE.w + TILE.gap), y: TILE.y + Math.floor(i / 2) * (TILE.h + TILE.gap), w: TILE.w, h: TILE.h });
const PAY: Box = { x: 318, y: 858, w: 186, h: 68 };

function header(items: Item[], w: number, title: string, right: string) {
  items.push({ k: 'mark', x: 30, y: 28, size: 46, fill: 'ink', eye: 'accent' });
  items.push({ k: 'text', x: 92, y: 63, text: 'NextGen', size: 34, weight: 600, fill: 'ink' });
  items.push({ k: 'text', x: w - 30, y: 60, text: NOTE.screen, size: 17, fill: 'muted', align: 'right' });
  items.push({ k: 'rect', x: 0, y: 102, w, h: 2, fill: 'line' });
  items.push({ k: 'text', x: 30, y: 160, text: title, size: 30, weight: 500, fill: 'ink' });
  items.push({ k: 'text', x: w - 30, y: 158, text: right, size: 18, fill: 'muted', align: 'right', fine: true });
}

/** Kamera karosundaki küçük görüntü: zemin, yürüyen kişi; olay varsa kişinin çevresinde tespit kutusu. */
function cameraView(items: Item[], x: number, y: number, w: number, i: number, alarm: boolean, lit: boolean) {
  const vh = 96;
  items.push({ k: 'rect', x, y, w, h: vh, r: 12, fill: 'bg' });
  items.push({ k: 'rect', x: x + 12, y: y + vh - 22, w: w - 24, h: 2, fill: 'line', fine: true });
  const px = x + 40 + ((i * 37) % (w - 80));
  const tone: Tone = alarm || lit ? 'accent' : 'muted';
  items.push({ k: 'dot', x: px, y: y + 34, r: 7, fill: tone });
  items.push({ k: 'rect', x: px - 8, y: y + 44, w: 16, h: 28, r: 6, fill: tone });
  if (alarm || lit) items.push({ k: 'rect', x: px - 18, y: y + 20, w: 36, h: 60, r: 4, fill: 'bg', alpha: 0, stroke: 'accent', fine: true });
  items.push({ k: 'dot', x: x + w - 16, y: y + 16, r: 6, fill: alarm ? 'accent' : 'ok' });
}

function orderView(s: UiState, w: number, items: Item[], hits: Hit[]) {
  header(items, w, 'Canlı izleme', `${PER_TAB} kamera`);

  const tabW = (w - 60 - 3 * 10) / 4;
  TABS.forEach((label, i) => {
    const x = 30 + i * (tabW + 10);
    const on = i === s.tab;
    items.push({ k: 'rect', x, y: 186, w: tabW, h: 50, r: 25, fill: on ? 'accent' : 'panel' });
    items.push({ k: 'text', x: x + tabW / 2, y: 218, text: label, size: 20, weight: 500, fill: on ? 'onAccent' : 'muted', align: 'center' });
    hits.push({ x: x - 5, y: 176, w: tabW + 10, h: 72, action: { t: 'tab', i } });
  });

  for (let i = 0; i < PER_TAB; i++) {
    const index = s.tab * PER_TAB + i;
    const [name] = CAMERAS[index];
    const { x, y, w: tw, h: th } = tileBox(i);
    const count = s.counts[index];
    const lit = s.flash === index;
    items.push({ k: 'rect', x, y, w: tw, h: th, r: 18, fill: 'panel', stroke: lit ? 'accent' : undefined });
    cameraView(items, x + 12, y + 12, tw - 24, index, count > 0, lit);
    items.push({ k: 'text', x: x + 20, y: y + 138, text: name, size: 22, weight: 500, fill: 'ink' });
    items.push({ k: 'text', x: x + 20, y: y + 164, text: count ? `${count} olay` : 'Normal', size: 18, fill: count ? 'accent' : 'muted', fine: true });
    hits.push({ x: x - TILE.gap / 2, y: y - TILE.gap / 2, w: tw + TILE.gap, h: th + TILE.gap, action: { t: 'add', i: index } });
  }

  // Durum ve örnek ihlal düğmesi.
  items.push({ k: 'rect', x: 20, y: 842, w: w - 40, h: 100, r: 26, fill: 'panel' });
  items.push({ k: 'text', x: 44, y: 882, text: 'Durum', size: 18, fill: 'muted', fine: true });
  items.push({ k: 'dot', x: 52, y: 911, r: 8, fill: 'ok' });
  items.push({ k: 'text', x: 70, y: 921, text: 'Kurallar izleniyor', size: 24, weight: 600, fill: 'ink' });
  items.push({ k: 'rect', x: PAY.x + s.shake, y: PAY.y, w: PAY.w, h: PAY.h, r: 34, fill: 'accent' });
  items.push({ k: 'text', x: PAY.x + PAY.w / 2 + s.shake, y: 901, text: 'Örnek ihlal', size: 24, weight: 600, fill: 'onAccent', align: 'center' });
  hits.push({ x: 290, y: 836, w: w - 290, h: 124, action: { t: 'pay' } });
}

/** Uyarı bandı: önem renginde kenar, simge kutusu, kalın kural adı ve sakin gri alt satır. */
function band(s: UiState, items: Item[]) {
  const [name, rule] = cameraOf(s);
  items.push({ k: 'rect', x: 30, y: 186, w: 480, h: 150, r: 18, fill: 'panel', stroke: 'accent' });
  items.push({ k: 'rect', x: 30, y: 186, w: 10, h: 150, r: 5, fill: 'accent' });
  items.push({ k: 'rect', x: 62, y: 222, w: 72, h: 72, r: 16, fill: 'accent' });
  items.push({ k: 'rect', x: 94, y: 236, w: 8, h: 30, r: 4, fill: 'onAccent' });
  items.push({ k: 'dot', x: 98, y: 278, r: 5, fill: 'onAccent' });
  items.push({ k: 'text', x: 156, y: 252, text: rule, size: 30, weight: 600, fill: 'ink' });
  items.push({ k: 'text', x: 156, y: 290, text: `${name} · ${TABS[Math.floor(Math.max(0, s.cam) / PER_TAB)]}`, size: 20, fill: 'muted' });
}

function payView(s: UiState, w: number, items: Item[], hits: Hit[]) {
  header(items, w, 'Uyarı', `Olay ${s.orderNo}`);
  band(s, items);

  // Anons: hoparlör ve ses dalgaları, okunan cümle.
  const [, rule] = cameraOf(s);
  items.push({ k: 'rect', x: 30, y: 356, w: 480, h: 360, r: 18, fill: 'panel' });
  items.push({ k: 'rect', x: 190, y: 460, w: 26, h: 44, r: 5, fill: 'accent' });
  items.push({ k: 'line', points: [[216, 464], [244, 440], [244, 524], [216, 500]], width: 10, fill: 'accent' });
  for (const [i, r] of [24, 48, 72].entries()) {
    items.push({ k: 'line', points: [[262, 482]], arc: [r, -0.72, 0.72], width: 10, fill: 'accent', alpha: 1 - i * 0.22, fine: true });
  }
  items.push({ k: 'text', x: w / 2, y: 610, text: `“${RULES[rule]}”`, size: 28, weight: 600, fill: 'ink', align: 'center' });
  items.push({ k: 'text', x: w / 2, y: 650, text: `Anons çalıyor · ${TABS[Math.floor(Math.max(0, s.cam) / PER_TAB)]}`, size: 19, fill: 'muted', align: 'center', fine: true });
  items.push({ k: 'text', x: w / 2, y: 778, text: 'Kabul edene ya da olay bitene kadar ekranda kalır', size: 18, fill: 'muted', align: 'center', fine: true });

  items.push({ k: 'rect', x: 30, y: 842, w: w - 60, h: 84, r: 42, fill: 'accent' });
  items.push({ k: 'text', x: w / 2, y: 895, text: 'Kabul et', size: 30, weight: 600, fill: 'onAccent', align: 'center' });
  hits.push({ x: 0, y: 826, w, h: 134, action: { t: 'card' } });
}

function doneView(s: UiState, w: number, items: Item[], hits: Hit[]) {
  header(items, w, 'Uyarı', `Olay ${s.printed?.no ?? s.orderNo}`);
  items.push({ k: 'dot', x: w / 2, y: 318, r: 70, fill: 'ok' });
  items.push({ k: 'line', points: [[238, 320], [260, 343], [304, 296]], width: 14, fill: 'print', fine: true });
  items.push({ k: 'text', x: w / 2, y: 462, text: 'Kabul edildi', size: 40, weight: 600, fill: 'ink', align: 'center' });
  items.push({ k: 'text', x: w / 2, y: 502, text: cameraOf(s)[1], size: 22, fill: 'muted', align: 'center' });

  items.push({ k: 'rect', x: 30, y: 548, w: 480, h: 150, r: 18, fill: 'panel' });
  items.push({ k: 'text', x: 52, y: 603, text: 'Kanıt', size: 20, fill: 'muted', fine: true });
  items.push({ k: 'text', x: 488, y: 603, text: 'Fotoğrafıyla kaydedildi', size: 20, fill: 'ink', align: 'right', fine: true });
  items.push({ k: 'rect', x: 52, y: 628, w: 436, h: 2, fill: 'line', fine: true });
  items.push({ k: 'text', x: 52, y: 672, text: 'Uzak pano', size: 20, fill: 'muted', fine: true });
  items.push({ k: 'text', x: 488, y: 672, text: 'Özette görünür', size: 20, fill: 'ink', align: 'right', fine: true });

  items.push({ k: 'rect', x: 30, y: 842, w: w - 60, h: 84, r: 42, fill: 'accent' });
  items.push({ k: 'text', x: w / 2, y: 895, text: 'İzlemeye dön', size: 30, weight: 600, fill: 'onAccent', align: 'center' });
  hits.push({ x: 0, y: 826, w, h: 134, action: { t: 'tear' } });
}

/** Dikey saha ekranı: öğeler ve dokunma bölgeleri. */
export function kioskScreen(s: UiState, region: Box): { items: Item[]; hits: Hit[] } {
  const items: Item[] = [{ k: 'rect', x: 0, y: 0, w: region.w, h: region.h, fill: 'bg' }];
  const hits: Hit[] = [];
  (s.phase === 'order' ? orderView : s.phase === 'pay' ? payView : doneView)(s, region.w, items, hits);
  return { items, hits };
}

// --- Hoparlör yüzü -------------------------------------------------------------------------------------------
/** Izgara delikleri; üstte durum şeridi: boştayken "Hazır", anons çalarken turuncu, kabulden sonra yeşil. */
export function readerFace(s: UiState, region: Box): { items: Item[]; hits: Hit[] } {
  const { w, h } = region;
  const on = s.phase === 'pay';
  const items: Item[] = [
    { k: 'rect', x: 0, y: 0, w, h, fill: 'bg' },
    { k: 'rect', x: 16, y: 16, w: w - 32, h: 64, r: 12, fill: on ? 'accent' : s.phase === 'done' ? 'ok' : 'panel' },
  ];
  const label = on ? 'Anons' : s.phase === 'done' ? 'Kabul' : 'Hazır';
  items.push({ k: 'text', x: w / 2, y: 57, text: label, size: 22, weight: 600, fill: on ? 'onAccent' : s.phase === 'done' ? 'print' : 'muted', align: 'center', fine: true });
  // Hoparlör ızgarası: 5 × 6 delik; anons çalarken ortadan dışa doğru yanar.
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = 42 + col * 30;
      const cy = 112 + row * 26;
      const far = Math.hypot(col - 2, (row - 2.5) * 0.9);
      items.push({ k: 'dot', x: cx, y: cy, r: 7, fill: on ? 'accent' : 'line', alpha: on ? Math.max(0.35, 1 - far * 0.22) : 1, fine: row % 2 === 1 });
    }
  }
  return { items, hits: [{ x: 0, y: 0, w, h, action: { t: 'card' } }] };
}

export type Faces = Record<string, { items: Item[]; hits: Hit[] }>;
/** Saha ekranı atlasının bütün yüzleri. */
export function kioskFaces(s: UiState, atlas: Atlas = ATLAS): Faces {
  return {
    screen: kioskScreen(s, atlas.regions.screen),
    reader: readerFace(s, atlas.regions.reader),
  };
}

/** Atlası 2B tuvale boyar. `colors`: ton → çözülmüş CSS rengi; `font`: sayfanın yazı ailesi. */
export function paintAtlas(ctx: CanvasRenderingContext2D, atlas: Atlas, faces: Faces, colors: Record<Tone, string>, font: string) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, atlas.width, atlas.height);
  for (const name of Object.keys(faces)) {
    const region = atlas.regions[name];
    if (!region) continue;
    ctx.save();
    ctx.translate(region.x, region.y);
    // Bölge dışına taşan çizim (titreyen düğme, taşan kâğıt dolgusu) komşu bölgeye girmesin.
    ctx.beginPath();
    ctx.rect(-8, -8, region.w + 16, region.h + 16);
    ctx.clip();
    for (const item of faces[name].items) {
      ctx.globalAlpha = item.alpha ?? 1;
      ctx.fillStyle = colors[item.fill];
      if (item.k === 'rect') {
        ctx.beginPath();
        if (item.r && typeof ctx.roundRect === 'function') ctx.roundRect(item.x, item.y, item.w, item.h, item.r);
        else ctx.rect(item.x, item.y, item.w, item.h);
        ctx.fill();
        if (item.stroke) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = colors[item.stroke];
          ctx.lineWidth = 4;
          ctx.stroke();
        }
      } else if (item.k === 'dot') {
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.k === 'mark') {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.scale(item.size / 40, item.size / 40);
        ctx.fill(new Path2D(MARK_BODY + MARK_HOLE), 'evenodd');
        ctx.fillStyle = colors[item.eye];
        ctx.beginPath();
        ctx.arc(MARK_EYE.cx, MARK_EYE.cy, MARK_EYE.fill, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (item.k === 'line') {
        ctx.strokeStyle = colors[item.fill];
        ctx.lineWidth = item.width;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath();
        if (item.arc) ctx.arc(item.points[0][0], item.points[0][1], item.arc[0], item.arc[1], item.arc[2]);
        else item.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      } else {
        ctx.font = `${item.weight ?? 400} ${item.size}px ${font}`;
        ctx.textAlign = item.align ?? 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(item.text, item.x, item.y);
      }
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
