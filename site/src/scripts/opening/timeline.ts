// Açılış sahnesinin zaman çizgisi: kaydırma → kamera, yükleme anı → ışık sütunu, uzaklık → cümlenin duruşu.
// Saf işlevler ve sabitler; DOM ve WebGL bilmez (Hero.astro bölüm boyunu derlemede buradan hesaplar).
// Özgün tasarım: bir referansın kodundan ya da ölçülerinden türetilmedi; her sayının yanında neden o olduğu yazar.
//
// Birimler
//   ekran    - bir görünüm yüksekliği kadar kaydırma (`s`).
//   derinlik - kameranın önündeki uzaklık. 1 derinlikteki düzlemde bir dünya pikseli bir ekran pikselidir;
//              d derinlikteki nokta 1/d oranında küçülür. Kamera +z yönünde ilerler.
//   Sahne ekseni (kaçış noktası) sahnenin ortasıdır; x sağa, y aşağı artar.

/** Duraklar arası derinlik. 4: okunan durağın arkasındaki kapı dörtte bir boyda görünür, sıradaki cümle uzakta başlar. */
export const GAP = 4;
/** Okuma uzaklığı: cümle ve kapı bu uzaklıkta bire bir ölçektedir. */
export const READ = 1;

/** Kaydırma payları (ekran). */
export const SCROLL = {
  /** Başlangıçtan ilk durağın okunmasına: başlık çekilir, işaretin içinden geçilir, koridora girilir. */
  first: 1.05,
  /** Duraklar arası. 0,75 ekran ≈ fare tekerinde 6-7 tık: cümle okunur, geçiş sıkmaz. */
  step: 0.75,
  /** Son durağın okunmasından beyaza açılışın bitmesine. */
  exit: 0.7,
  /** Sonraki bölümün alttan gelip sahneyi örtmesi (bölümün alt boşluğu -1 ekran). */
  cover: 1,
} as const;

/** Bölümün boyu (ekran): yapışkan sahnenin kendisi + kaydırma payları. Dört durakta 6 ekran. */
export const screensFor = (stops: number): number =>
  +(1 + SCROLL.first + Math.max(0, stops - 1) * SCROLL.step + SCROLL.exit + SCROLL.cover).toFixed(2);

/** k. durağın (0'dan) kapısının derinliği ve okunduğu kaydırma konumu. */
export const gateZ = (k: number): number => GAP * (k + 1);
export const stopAt = (k: number): number => SCROLL.first + k * SCROLL.step;
/** Beyaza açılışın bittiği kaydırma konumu. */
export const endAt = (stops: number): number => stopAt(Math.max(0, stops - 1)) + SCROLL.exit;

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** a→b aralığında 0→1 yumuşak geçiş (a > b ise ters yönde). */
export const ramp = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a || 1e-6));
  return t * t * (3 - 2 * t);
};
const smoother = (t: number): number => t * t * t * (t * (6 * t - 15) + 10);
/**
 * Duraklar arası ilerleme eğrisi. Büyük kısmı iki ucunda yavaşlayan yumuşak eğridir (durakta cümle neredeyse yerinde
 * durur, okunur); %14'ü doğrusaldır ki kaydırırken sahne hiç donmasın, durakta da ağır ağır yaklaşsın.
 */
const DRIFT = 0.14;
const glide = (t: number): number => mix(smoother(t), t, DRIFT);

/**
 * Kameranın derinliği. Başta işaretin bir derinlik gerisindedir (işaret bire bir ölçekte); her durağın okuma
 * konumunda kapının bir derinlik gerisine varır; sonda son kapıdan bir durak ötesine (ışığa) gider.
 */
export function cameraZ(s: number, stops: number): number {
  let fromS = 0;
  let fromZ = -READ;
  for (let k = 0; k < stops; k++) {
    const toS = stopAt(k);
    const toZ = gateZ(k) - READ;
    if (s <= toS) return mix(fromZ, toZ, glide(clamp((s - fromS) / (toS - fromS))));
    fromS = toS;
    fromZ = toZ;
  }
  const end = endAt(stops);
  if (s <= end) return mix(fromZ, fromZ + GAP, glide(clamp((s - fromS) / (end - fromS || 1))));
  // Beyazdan sonra (sahne örtülürken) yavaşça sürer.
  return fromZ + GAP + (s - end) * 0.4;
}

export interface Pose {
  /** Ölçek: 1 = okuma boyu. */
  scale: number;
  opacity: number;
  /** Bulanıklık (px). */
  blur: number;
}

/**
 * Cümlenin duruşu, kapısına olan uzaklığa göre. Uzakta küçük ve bulanık belirir (3,4 derinlikten), 1,3'te netleşir,
 * 1'de okunur; kapıdan geçerken büyür, 0,8'den sonra söner ve hafifçe bulanır (yanımızdan geçer).
 */
export function stopPose(dist: number): Pose {
  if (dist <= 0.4 || dist >= 3.5) return { scale: 1, opacity: 0, blur: 0 };
  const opacity = ramp(3.4, 1.7, dist) * ramp(0.42, 0.78, dist);
  const blur = 9 * ramp(1.3, 3.2, dist) + 4 * ramp(0.8, 0.45, dist);
  return { scale: READ / dist, opacity, blur };
}

/** Görünen durak: cümlesi belirmeye başlamış son durak; hiçbiri değilse -1. */
export function activeStop(camZ: number, stops: number): number {
  let active = -1;
  for (let k = 0; k < stops; k++) if (gateZ(k) - camZ < 2.6) active = k;
  return active;
}

/** Yükleme anı (sn, sahne kurulduğundan beri). */
export const INTRO = {
  /** Sütun tepeden inmeye başlar. */
  drop: 0.12,
  /** Sütunun ucu işaretin çizgisine değer: yanma buradan başlar. */
  touch: 0.78,
  /** Sütunun ucu işaretin altına varır. */
  land: 0.98,
  /** `order` 0-1'in saniyeye çarpanı: son nokta touch + 0,8 × 1,25 = 1,78 sn'de yanar. */
  span: 1.25,
  /** Sütun tepeden çekilmeye başlar ve işaretin altındaki parıltıya iner. */
  retract: 1.7,
  /** Açılış biter: sütun yok, parıltı yerinde. */
  done: 2.7,
  /** Değme anında zemin noktalarına yayılan halkanın süresi. */
  ring: 0.95,
} as const;
