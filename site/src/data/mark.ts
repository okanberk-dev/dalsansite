// NextGen Detector işareti, LED nokta matrisi olarak. Desen yeni çizilmedi: public/logo-kucuk.svg'deki
// NextGen'in elle çizilmiş 16 piksellik ızgarasının birebir kopyasıdır (işaretin kapladığı 10 × 10'luk kısım,
// ızgaranın 3-12. sütun ve satırları). Her piksel bir LED noktası olur.
//   X = tam yanık (krem) · a / b / c = kısmi piksel (logodaki #ebe6e1 / #d0cbc7 / #a8a5a1 karışım tonları;
//   burada daha küçük nokta) · O = göz bebeği (turuncu, 2 × 2) · . = boş
// Sol ve sağdaki ikişer sütun N'nin ayaklarıdır; aradaki çapraz bir mercektir, ortasında turuncu göz bebeği.
// Yanma sırası: önce göz bebeği, mercek ondan dışa doğru açılır, en son iki ayak (sol aşağıdan yukarı, sağ
// yukarıdan aşağı) tamamlanır.
// Logo.astro, açılış sahnesi (scripts/opening/scene.ts), LED glifi (`asil` / `nextgen`) ve 3B ekran aynı deseni
// okur. Görünüm kutusu eskisi gibi 36 × 36 birimdir (merkez 18, 18).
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
/** Sönük noktanın parlaklığı (bu desende sönük nokta yok; eski tüketiciler için kalır). */
export const MARK_DIM = 0.16;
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

/** Küçük boyutlar için: en açık kısmi pikseller (c) atlanır, kalanlar tam boy; göz bebeği turuncu kalır. */
export const MARK_DOTS_PLAIN: MarkDot[] = MARK_DOTS.filter((d) => d.scale > MARK_SMALL).map((d) => ({ ...d, scale: 1 }));
