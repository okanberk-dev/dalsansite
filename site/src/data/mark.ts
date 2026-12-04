// NextGen Detector işareti: NextGen'in "Odak" N'si (nextgenmedya deposu, public/brand/nextgen-mark.svg; geometri
// docs/brand/README.md). İki dikey ayak N'nin gövdeleri, aralarındaki vesica mercek köşegen, ortadaki delik göz bebeği.
//
// Vektör (logo): harf yüksekliği 40 birim, 40 × 40 görünüm kutusu. Ayaklar x 1-7,6 ve 32,4-39; mercek iki eşit dairenin
// kesişimi (yay yarıçapı 44,658; uçları ayakların iç köşelerine teğet); göz bebeği deliği merkez (20, 20), r 3,3.
// Bu sitede işaret tek renktir (currentColor), göz bebeği turuncu: küçük boyda deliği doldurur (r 3,4, deliğin kenarını
// örter), büyük boyda deliğin içinde daha küçük nokta olarak durur (r 2, aradaki halka). Logo.astro ve kiosk ekranı
// (scripts/kiosk3d/ui.ts) buradan okur; public/logo.svg, logo-kucuk.svg ve simge PNG'leri scripts/logo.mjs üretir
// (aynı geometri, oradaki kopyayı da güncelleyin).
export const MARK_VIEWBOX = '0 0 40 40';
export const MARK_BODY = 'M1 40V0H7.6A44.658 44.658 0 0 1 32.4 40V0H39V40H32.4A44.658 44.658 0 0 1 7.6 0V40Z';
export const MARK_HOLE = 'M16.7 20A3.3 3.3 0 1 0 23.3 20A3.3 3.3 0 1 0 16.7 20Z';
/** Göz bebeği: merkez, deliği dolduran nokta (küçük boy) ve halkalı nokta (büyük boy) yarıçapı. */
export const MARK_EYE = { cx: 20, cy: 20, fill: 3.4, ring: 2 } as const;

// LED nokta matrisi: aynı işaretin LED karşılığı (açılış sahnesi, LED glifleri). Desen yeni çizilmedi: NextGen'in elle
// çizilmiş 16 piksellik ızgarasının (nextgenmedya src/app/icon.svg, public/logo-kucuk.svg'nin 16 ızgarası) birebir
// kopyasıdır (işaretin kapladığı 10 × 10'luk kısım, ızgaranın 3-12. sütun ve satırları). Her piksel bir LED noktası olur.
//   X = tam yanık (krem) · a / b / c = kısmi piksel (logodaki #ebe6e1 / #d0cbc7 / #a8a5a1 karışım tonları;
//   burada daha küçük nokta) · O = göz bebeği (turuncu, 2 × 2) · . = boş
// Sol ve sağdaki ikişer sütun N'nin ayaklarıdır; aradaki çapraz bir mercektir, ortasında turuncu göz bebeği.
// Yanma sırası: önce göz bebeği, mercek ondan dışa doğru açılır, en son iki ayak (sol aşağıdan yukarı, sağ
// yukarıdan aşağı) tamamlanır.
// LED glifi (`asil` / `nextgen`, küçük LED ekranlar) bu deseni okur; açılış sahnesi aşağıdaki ince deseni
// (MARK_DOTS_FINE). Görünüm kutusu 36 × 36 birimdir (merkez 18, 18).
export const MARK_ROWS = [
  'XXac....XX',
  'XXXXc...XX',
  'XXaXXb..XX',
  'XXbXXXb.XX',
  'XX.XOOX.XX',
  'XX.XOOX.XX',
  'XX.bXXXbXX',
  'XX..bXXaXX',
  'XX...cXXXX',
  'XX....caXX',
] as const;

export const MARK_SIZE = 10;
/** Nokta aralığı (viewBox birimi) ve yarıçapı: 36 × 36 görünüm kutusunda 3,6 birim aralık. */
export const MARK_PITCH = 3.6;
export const MARK_RADIUS = 1.4;
/** En küçük kısmi noktanın yarıçap çarpanı. */
export const MARK_SMALL = 0.6;
/** Göz bebeğinin sol üst noktası (sütun, satır): 2 × 2 turuncu kare. */
export const MARK_PUPIL = { col: 4, row: 4 } as const;
/** Göz bebeğinin merkezi, görünüm kutusu biriminde (açılıştaki ışık sütunu buraya iner). */
export const MARK_PUPIL_CENTER = { x: 18, y: 18 } as const;

/** Kısmi piksellerin nokta boyu: logodaki ton ne kadar kremse nokta o kadar büyük. */
const TONE: Record<string, number> = { X: 1, O: 1, a: 0.86, b: 0.74, c: MARK_SMALL };

export interface MarkDot {
  x: number;
  y: number;
  col: number;
  row: number;
  accent: boolean;
  dim: boolean;
  /** Yarıçap çarpanı (1 tam nokta, küçüğü kısmi piksel). */
  scale: number;
  /** Yanma sırası, 0-1: göz bebeği (0) → mercek (.12-.46) → sol ayak (.52-.70) → sağ ayak (.74-.92). */
  order: number;
}

const round = (v: number) => Math.round(v * 100) / 100;

function strokeOrder(col: number, row: number, ch: string): number {
  if (ch === 'O') return 0; // göz bebeği
  if (col >= 2 && col <= 7) {
    // Mercek göz bebeğinden dışa doğru açılır (bebeğin merkezi 4,5 / 4,5).
    const reach = Math.max(Math.abs(row - 4.5), Math.abs(col - 4.5)) - 0.5;
    return 0.12 + reach * 0.085;
  }
  if (col <= 1) return 0.52 + (9 - row) * 0.02 + col * 0.004; // sol ayak, aşağıdan yukarı
  return 0.74 + row * 0.02 + (9 - col) * 0.004; // sağ ayak, yukarıdan aşağı
}

export const MARK_DOTS: MarkDot[] = MARK_ROWS.flatMap((line, row) =>
  [...line].flatMap((ch, col) =>
    ch === '.'
      ? []
      : [{
          x: round(1.8 + col * MARK_PITCH),
          y: round(1.8 + row * MARK_PITCH),
          col,
          row,
          accent: ch === 'O',
          dim: false,
          scale: TONE[ch] ?? 1,
          order: round(strokeOrder(col, row, ch)),
        }],
  ),
);

// İnce LED deseni: açılış sahnesinin büyük işareti (scripts/opening/scene.ts). Vektör işaretten üretilir: 40 birimlik kutu
// 20 × 20 hücreye bölünür, her hücrede işaretin kapladığı pay 8 × 8 örnekle ölçülür. Pay küçüldükçe nokta küçülür (elle
// çizilmiş ızgaralardaki kısmi piksel gibi), çok küçükse nokta yok. Göz bebeği büyük boyun halkalı noktasıdır (r 2):
// ortada 2 × 2 turuncu nokta (biraz iri: vektördeki turuncu alanla aynı ağırlıkta okunsun), çevresinde deliğin boş halkası. Konumlar 36 birimlik görünüm kutusundadır (40 × 0,9):
// gizli SVG işaretin ölçüsü (canlı sahne birimi = genişlik / 36) değişmez, ışık sütunu yine noktanın altına iner.
export const MARK_FINE = 20;
/** İnce desenin nokta yarıçapı (36 birimlik kutuda; aralık 1,8 birim, eski desenle aynı oran). */
export const MARK_FINE_RADIUS = 0.7;

const LENS = { r: 44.658, a: [-12.258, 40], b: [52.258, 0] } as const;
/** Nokta işaretin gövdesinde mi (ayaklar ya da mercek, göz bebeği deliği hariç; 40 birimlik kutu). */
function inBody(x: number, y: number): boolean {
  if (y < 0 || y > 40) return false;
  if ((x >= 1 && x <= 7.6) || (x >= 32.4 && x <= 39)) return true;
  const inA = (x - LENS.a[0]) ** 2 + (y - LENS.a[1]) ** 2 <= LENS.r ** 2;
  const inB = (x - LENS.b[0]) ** 2 + (y - LENS.b[1]) ** 2 <= LENS.r ** 2;
  return inA && inB && (x - MARK_EYE.cx) ** 2 + (y - MARK_EYE.cy) ** 2 >= 3.3 ** 2;
}

/** İnce desende yanma sırası: göz bebeği, mercek ondan dışa, sol ayak aşağıdan yukarı, sağ ayak yukarıdan aşağı. */
function fineOrder(x: number, y: number, accent: boolean): number {
  if (accent) return 0;
  if (x < 7.6) return 0.52 + (1 - y / 40) * 0.18;
  if (x > 32.4) return 0.74 + (y / 40) * 0.18;
  return 0.12 + Math.min(1, Math.hypot(x - MARK_EYE.cx, y - MARK_EYE.cy) / 24) * 0.34;
}

export const MARK_DOTS_FINE: MarkDot[] = (() => {
  const dots: MarkDot[] = [];
  const cell = 40 / MARK_FINE;
  const samples = 8;
  for (let row = 0; row < MARK_FINE; row++) {
    for (let col = 0; col < MARK_FINE; col++) {
      let body = 0;
      let eye = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = (col + (sx + 0.5) / samples) * cell;
          const y = (row + (sy + 0.5) / samples) * cell;
          if ((x - MARK_EYE.cx) ** 2 + (y - MARK_EYE.cy) ** 2 <= MARK_EYE.ring ** 2) eye++;
          else if (inBody(x, y)) body++;
        }
      }
      const accent = eye * 2 >= samples * samples;
      const cover = (accent ? eye : body) / (samples * samples);
      const scale = accent ? 1.18 : cover >= 0.9 ? 1 : cover >= 0.6 ? 0.86 : cover >= 0.35 ? 0.74 : cover >= 0.15 ? MARK_SMALL : 0;
      if (!scale) continue;
      const cx = (col + 0.5) * cell;
      const cy = (row + 0.5) * cell;
      dots.push({ x: round(cx * 0.9), y: round(cy * 0.9), col, row, accent, dim: false, scale, order: round(fineOrder(cx, cy, accent)) });
    }
  }
  return dots;
})();
