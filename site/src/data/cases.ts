// Alanlar duvarının tek kaynağı (#alanlar). Gerçek müşteri hikâyemiz yok: her kart fabrikada bir ALAN senaryosudur ve
// örnek panonun ilgili ekranına bağlanır.
// Kurallar:
//  - Kutucuklardaki sayılar kural motorunun varsayılanlarıdır (DALSAN docs/03-KURAL-MOTORU.md); performans iddiası
//    (kaza azalması, tasarruf) yazılmaz.
//  - Grafik ve gösterge kartlarındaki veri örnektir; `sample: true` kartın köşesine "örnek" etiketi koyar.
//  - Yazım: kutucuk etiketi, bilgi baloncuğu ve başlıklar noktasız; nokta yalnız kart altındaki tam cümlede.
//  - `palette` veri rengidir (her alanın kendi tonu). Ham renk yalnız bu dosyada durur; bileşenler belirteç okur.
import { WALL_SHOTS } from './screens';

export interface CasePalette {
  /** Vurgu: çizgi, onay işareti, dolu kutucuk, dolu çubuk. */
  accent: string;
  /** Koyu ton: koyu kutucuk, bilgi baloncuğu, kart içi başlık rengi. */
  ink: string;
  /** Açık ton: soluk kutucuk, sönük çubuk, gösterge izi. */
  tint: string;
  /** Kart zemini. */
  paper: string;
  /** Vurgu üstündeki yazı. Verilmezse `paper`. */
  onAccent?: string;
}

export interface CaseStat {
  /** Kutucuğun üst köşesindeki küçük etiket (yalnız koyu kutucukta kullanılır). */
  label?: string;
  value: string;
  note: string;
}

export interface CaseTip {
  kicker: string;
  title: string;
  note?: string;
}

/** Renkli sayı kutucukları: işaretli satır listesi + 2 ya da 3 rakam kutucuğu. */
export interface TilesThumb {
  kind: 'tiles';
  /** `ell` ve `quad` üç, `feature` iki rakam kutucuğu alır. */
  layout: 'ell' | 'feature' | 'quad';
  label: string;
  rows: string[];
  stats: CaseStat[];
}

/** Çizgi ya da çubuk grafik + iğneli bilgi baloncuğu. */
export interface GraphThumb {
  kind: 'line' | 'bars';
  label: string;
  /** Örnek veri: köşeye "temsili" yazar. */
  sample?: boolean;
  values: number[];
  /** Çubuk grafikte bu sıradan itibaren çubuklar vurgu rengindedir. */
  highlightFrom?: number;
  /** İğnenin durduğu veri sırası (varsayılan: son değer). */
  pin?: number;
  tip: CaseTip;
  /** Yatay eksenin ilk ve son etiketi. */
  ticks: [string, string];
}

/** Yarım daire gösterge. */
export interface GaugeThumb {
  kind: 'gauge';
  label: string;
  sample?: boolean;
  /** 0-1 arası doluluk. */
  value: number;
  /** Göstergenin ortasındaki büyük yazı. */
  figure: string;
  ends: [string, string];
  tip: CaseTip;
}

/** Çapraz kesimli koyu sahnede eğik duran kart. */
export interface TiltThumb {
  kind: 'tilt';
  /** `widget`: kare sayı kartı. `panel`: tek satırlık bildirim. `stack`: üst üste iki bildirim. */
  variant: 'widget' | 'panel' | 'stack';
  /** `src/components/Icon.astro` adlarından biri. */
  icon: string;
  /** widget: sağ üst etiket. stack: kartların küçük üst etiketi. */
  label?: string;
  /** widget: büyük rakam. */
  value?: string;
  /** widget: rakamın altındaki birim. panel/stack: başlık. */
  title?: string;
  /** widget ve panel: sönük alt satır. stack: açıklama. */
  note?: string;
  /** panel: en alttaki satır. */
  foot?: string;
  /** stack: arkadaki ikinci kart. */
  second?: { icon?: string; title: string; note: string };
}

export type CaseThumb = TilesThumb | GraphThumb | GaugeThumb | TiltThumb;

export interface CaseItem {
  id: string;
  /** Kartın açtığı yer: örnek panonun ilgili ekranı. */
  href: string;
  /** Kart altında, logo yerinde duran alan adı. */
  mark: string;
  /** Kart altındaki açıklama cümlesi (tam cümle, noktalı). */
  title: string;
  palette: CasePalette;
  thumb: CaseThumb;
}

export const caseHref = (c: Pick<CaseItem, 'href'>) => c.href;

export const CASES: CaseItem[] = [
  {
    id: 'forklift-koridoru',
    href: '/demo#olaylar',
    mark: 'Forklift koridoru',
    title: 'Yaya hareket eden forkliftin 3 metre yakınına girince uyarı çalar; araç duruyorsa uyarı üretilmez.',
    palette: { accent: '#f5b301', ink: '#1b1b1b', tint: '#fbecc0', paper: '#fdf8ea', onAccent: '#1b1b1b' },
    thumb: {
      kind: 'tiles',
      layout: 'ell',
      label: 'Forklift koridoru',
      rows: ['Güvenli mesafe', 'Çok yakın düzeyi', 'Sürücü muaf'],
      stats: [
        { label: 'Güvenli mesafe', value: '3 m', note: 'varsayılan sınır, zemin kalibrasyonuyla' },
        { value: '1,5 m', note: 'çok yakın düzeyi' },
        { value: '0,3', note: 'm/sn üstü araç hareketli sayılır' },
      ],
    },
  },
  {
    id: 'yukleme-rampasi',
    href: '/demo#kameralar',
    mark: 'Yükleme rampası',
    title: 'Tır yanaşırken rampadaki kişiyle arası ölçülür; tırın yere değen en yakın kenarı esas alınır.',
    palette: { accent: '#2f7fd6', ink: '#10294d', tint: '#d6e6f8', paper: '#f2f7fc' },
    thumb: {
      kind: 'line',
      label: 'Yükleme rampası',
      sample: true,
      // Tır ile rampadaki kişi arasındaki mesafe (örnek, metre): tır yanaştıkça düşer.
      values: [9, 8.2, 7.1, 6, 5.2, 4.4, 3.9, 3.4, 3.1, 2.8, 2.6, 2.5],
      tip: { kicker: 'Rampa 2', title: '2,5 m', note: 'sınırın altında uyarı' },
      ticks: ['Tır yanaşıyor', 'Rampada'],
    },
  },
  {
    id: 'uretim-hatti',
    href: '/demo#olaylar',
    mark: 'Üretim hattı',
    title: 'Baret ve yelek zorunlu alanda eksik olan kişi için uyarı çalar; görüntü emin olmaya yetmiyorsa ihlal yazılmaz.',
    palette: { accent: '#f96116', ink: '#1e1e1e', tint: '#fee6da', paper: '#fff2ec' },
    thumb: { kind: 'tilt', variant: 'widget', icon: 'hard-hat', label: 'Üretim hattı', value: 'KKD', title: 'zorunlu alan', note: 'baret ve yelek, kişi başına' },
  },
  {
    id: 'yaya-gecidi',
    href: '/demo#olaylar',
    mark: 'Yaya yolu',
    title: 'Yaya yolu kuralı yol dışında yürüyeni yakalar; yaya-araç geçidinde yürümek ihlal sayılmaz.',
    palette: { accent: '#1f9d5f', ink: '#10291d', tint: '#d7efe2', paper: '#f3faf6' },
    thumb: {
      kind: 'tiles',
      layout: 'feature',
      label: 'Yaya yolu',
      rows: ['Yol dışında yürüyen', 'Geçitte serbest', 'Ayak noktasıyla'],
      stats: [
        { label: 'Bölge ihlali', value: '2 sn', note: 'varsayılan kalış, sonra uyarı' },
        { value: '1', note: 'çizim: yol kameranın görüntüsünde' },
      ],
    },
  },
  {
    id: 'depo',
    href: '/demo#genel',
    mark: 'Depo',
    title: 'Depodaki yasak alana girişler saat saat sayılır; en yoğun saat panonun ilk ekranında yazar.',
    palette: { accent: '#7c5cff', ink: '#1d1740', tint: '#e4defc', paper: '#f7f5ff' },
    thumb: {
      kind: 'bars',
      label: 'Depo',
      sample: true,
      // Saatlik yasak alan girişi (örnek bir gün): 08.00'den 19.00'a.
      values: [1, 0, 2, 1, 3, 4, 2, 5, 3, 2, 1, 1],
      highlightFrom: 7,
      pin: 7,
      tip: { kicker: '15.00', title: 'En yoğun saat', note: 'Genel bakışta' },
      ticks: ['08.00', '19.00'],
    },
  },
  {
    id: 'bakim-alani',
    href: '/demo#olaylar',
    mark: 'Bakım alanı',
    title: 'Bakım alanında aynı anda izin verilenden çok kişi varsa birkaç saniye sonra uyarı çalar; araçtaki sürücü sayılmaz.',
    palette: { accent: '#e2231a', ink: '#1f1d1c', tint: '#f9e1df', paper: '#fbf8f6' },
    thumb: { kind: 'tilt', variant: 'panel', icon: 'user-x', title: 'Bakım alanı · kişi sınırı', note: 'Alanda 3 kişi var, sınır 2', foot: 'Örnek bildirim' },
  },
  {
    id: 'inceleme',
    href: '/demo#olaylar',
    mark: 'Sevkiyat',
    title: 'Vardiya sonunda bekleyen ihlaller kanıt fotoğrafıyla tek tek açılır; her biri Doğru alarm ya da Yanlış alarm olur.',
    palette: { accent: '#0a78f0', ink: '#0d1b33', tint: '#d8e9fd', paper: '#f4f8fe' },
    thumb: {
      kind: 'gauge',
      label: 'Sevkiyat',
      sample: true,
      value: 0.75,
      figure: '9 / 12',
      ends: ['0', '12'],
      tip: { kicker: 'Bugün', title: 'İncelendi', note: 'kalanlar İnceleme modunda' },
    },
  },
  {
    id: 'gece-vardiyasi',
    href: '/demo#mudahale',
    mark: 'Gece vardiyası',
    title: 'Gece de aynı kurallar çalışır: uyarı sahada çalar, olay sabah panoda kanıtıyla bekler.',
    palette: { accent: '#1ccbb0', ink: '#13235b', tint: '#c6ebe3', paper: '#f1f8f6', onAccent: '#13235b' },
    thumb: {
      kind: 'tilt',
      variant: 'stack',
      icon: 'siren',
      label: 'Örnek',
      title: 'Yasak bölge · Forklift koridoru',
      note: '02.14 · anons çalındı',
      second: { icon: 'bell', title: 'Panoya düştü', note: 'kanıt fotoğrafıyla' },
    },
  },
  {
    id: 'tesisler',
    href: '/demo#tesisler',
    mark: 'Tesisler',
    title: 'Birden çok tesis tek panoda izlenir; 90 saniye haber gelmeyen tesis kırmızıya döner.',
    palette: { accent: '#f2a930', ink: '#0a1d36', tint: '#fcecd2', paper: '#fdf9f2', onAccent: '#0a1d36' },
    thumb: { kind: 'tilt', variant: 'widget', icon: 'factory', label: 'Tesisler', value: '3', title: 'tesis tek panoda', note: 'örnek pano' },
  },
];

export const caseById = (id: string) => CASES.find((c) => c.id === id);

// --- Duvar yerleşimi -------------------------------------------------------------------------------
// Duvar 12 sütunlu satırlardan oluşur. Her satırda en çok iki hücre vardır: `start` sola, `end` sağa yaslanır.
// Kart genişliği 5, 6 ya da 8 sütundur (oran sırasıyla 3:4, 4:3, 16:9); telefon ekranı 3 sütundur ve dikeyde ortalanır.
export type WallCell =
  | { kind: 'case'; item: CaseItem; span: 5 | 6 | 8 }
  | { kind: 'shot'; item: (typeof WALL_SHOTS)[number]; span: 3 };
export interface WallRow {
  start: WallCell;
  end?: WallCell;
}

const card = (id: string, span: 5 | 6 | 8): WallCell => {
  const item = caseById(id);
  if (!item) throw new Error(`cases.ts: "${id}" alanı yok`);
  return { kind: 'case', item, span };
};
// Dar hücre: panonun telefondaki gerçek ekranı.
const shot = (i: number): WallCell => ({ kind: 'shot', item: WALL_SHOTS[i % WALL_SHOTS.length], span: 3 });

/** Ana sayfa duvarı: 9 kart + 3 gerçek ekran, 6 satır. */
export const HOME_WALL: WallRow[] = [
  { start: card('forklift-koridoru', 5), end: card('yukleme-rampasi', 6) },
  { start: card('uretim-hatti', 8), end: shot(0) },
  { start: card('yaya-gecidi', 5), end: card('depo', 6) },
  { start: shot(1), end: card('bakim-alani', 8) },
  { start: card('inceleme', 6), end: card('gece-vardiyasi', 5) },
  { start: card('tesisler', 8), end: shot(2) },
];

/** Ana sayfadaki bölüm başlığı. Başlık satırları noktasız yazılır. */
export const CASES_HEAD = {
  title: 'Fabrikanın her köşesi',
  muted: 'kendi kuralıyla',
  lead: 'Her kart bir alanın senaryosudur; kutucuklardaki sayılar varsayılan ayarlardır, grafiklerdeki veriler örnektir.',
};
