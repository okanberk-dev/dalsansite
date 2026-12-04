// 3B model: gövde listesi, kamera ve ışık sabitleri. Tek model var: ayaklı saha ekranı (KIOSK): geriye yatık dikey
// ekranda NextGen Detector izleme ekranı, altındaki modülde iki hoparlör, üstte durum ışığı.
// Her gövde "pahlı levha"dır: köşeleri yuvarlatılmış bir dikdörtgen kesit (w × h) derinlik (d) boyunca uzatılır,
// ön ve arka kenarı pahlanır. Ölçüler metre gibidir (saha ekranı ≈ 1,1 yüksek); model +Z'ye bakar, zemin y = 0.
// Aynı liste WebGL çizicisini (mesh.ts), derleme anındaki durağan SVG'yi (still.ts) ve tıklama isabet testini
// (hit.ts) besler.
import { type Mat4, type Vec3, multiply, rotationX, transformDir, transformPoint, translation } from './math';
import { ATLAS, type Atlas, type Faces, type UiState, kioskFaces } from './ui';

/** Malzeme sırası gölgelendiricideki dizilerle aynıdır (renderer.ts → SURFACES). */
export const MATERIALS = ['body', 'trim', 'glass', 'accent', 'slot', 'screen', 'receipt'] as const;
export type Material = (typeof MATERIALS)[number];

export interface Part {
  id: string;
  /** Kesit genişliği, kesit yüksekliği, uzatma derinliği. */
  size: Vec3;
  /** Kesit köşe yarıçapı ve ön/arka kenar pahı. */
  radius: number;
  bevel: number;
  at: Vec3;
  /** X ekseni çevresinde dönme (radyan); -π/2 kesiti yere yatırır. */
  rx?: number;
  /** Bağlı olduğu grubun model uzayındaki dönüşümü (ör. geriye yatık üst grup). Yoksa gövde zemine göre durur. */
  base?: Mat4;
  material: Material;
  /** Ön yüzün malzemesi farklıysa (cam ön yüz, dokulu ekran). */
  front?: Material;
  /** Ön yüz dokuluysa atlas bölgesi (ui.ts → Atlas.regions). */
  region?: string;
  /** Hareketli gövde: aynı adı taşıyanlar birlikte çizilir ve çizim anında ek dönüşüm alır (renderer.ts → Pose). */
  dyn?: string;
  /** Ön yüzü tıklanabilir: isabet testi bu adı döndürür. Dokulu yüzlerde verilmezse bölge adı kullanılır. */
  hit?: string;
  /** İsabet alanının kenarlardan taşması (m): küçük hedefler parmakla da tutulsun. */
  pad?: number;
}

export interface Camera {
  fov: number;
  target: Vec3;
  distance: number;
  near: number;
  far: number;
  /** Yükseklik açısı dikey sürüklemeyle min-max arasında değişir. */
  elevation: number;
  minElevation: number;
  maxElevation: number;
}

/** Fiş yolu: yuvanın ağzı, kâğıdın çıkış yönü (model uzayı) ve boyları. */
export interface Paper {
  /** Hareketli gövdenin adı (Part.dyn). */
  dyn: string;
  slot: Vec3;
  dir: Vec3;
  /** Basılı fişin boyu ve boştayken yuvadan görünen ucun boyu. */
  length: number;
  stub: number;
}

export interface Model {
  id: string;
  parts: Part[];
  atlas: Atlas;
  /** Sipariş durumundan dokulu yüzlerin öğeleri ve dokunma bölgeleri. */
  faces: (state: UiState) => Faces;
  camera: Camera;
  /** Dinlenme duruşu (radyan). */
  restYaw: number;
  /** Taban izdüşümü (zemindeki gölge lekesi). */
  footprint: { halfWidth: number; halfDepth: number; radius: number };
  /** Ekranın çevresine vurduğu ışığın kaynağı ve zemindeki parıltının öne uzaklığı. */
  glowAt: Vec3;
  glowFront: number;
  paper: Paper;
  /** Para çekmecesi (varsa): hareketli gövdenin adı, açılma yönü (model uzayı) ve yolu (m). */
  drawer?: { dyn: string; dir: Vec3; travel: number };
  /** Ödeme adımının adı (erişilebilir düğme) ve ödeme beklerken söylenen yönlendirme. */
  /** Ödeme adımının düğme etiketi ve duyurusu (düğme ve ekran okuyucu metni; sayfanın dilinde). */
  payStep: { tr: string; en: string };
  payHint: { tr: string; en: string };
  /** Gösteride ödemeden önce model bu kadar döner ve bekler (arkadaki müşteri ekranını göstermek için). */
  peek?: { yaw: number; ms: number };
  /** Durağan çizimde farklı çizilecek gövdeler (ör. fişin yalnız ucu); null gövdeyi atlar. */
  still?: (part: Part) => Part | null;
}

/** Gövdenin model uzayındaki dönüşümü (grup + kendi yeri). */
export function partMatrix(part: Part): Mat4 {
  const own = multiply(translation(...part.at), rotationX(part.rx ?? 0));
  return part.base ? multiply(part.base, own) : own;
}

const FLAT = -Math.PI / 2;

// --- Kiosk ---------------------------------------------------------------------------------------------------
/** Üst grubun dönme ekseni (ödeme modülünün alt ortası) ve geriye yatıklığı. */
const HEAD = { pivot: [0, 0.5, 0.06] as Vec3, tilt: 0.19 };
const HEAD_BASE = multiply(translation(...HEAD.pivot), rotationX(-HEAD.tilt));
/** Ödeme modülünün ön yüzü (üst grup koordinatında z). */
const SHELF = 0.0425;
/** Ekran kasasının ön yüzü. */
const FACE = 0.0175;
/** Motorun fiş yolu artık kullanılmaz (saha ekranında yazıcı yok); oyunun kâğıt durumu görünmez kalır. */
const SLOT: Vec3 = [0, 0.108, SHELF + 0.007];
const RECEIPT = { length: 0.15, stub: 0.022, lean: -0.62 };
/** Hoparlör: modülün iki yanında, öne hafif eğik; yüzü atlasın `reader` bölgesidir. */
const speaker = (side: number): Part => ({
  id: `hoparlor-${side}`, base: HEAD_BASE, size: [0.105, 0.14, 0.06], radius: 0.016, bevel: 0.004, at: [side * 0.14, 0.084, 0.05], rx: -0.28,
  material: 'trim', front: 'screen', region: 'reader', pad: 0.012,
});

// Sıra, durağan SVG'nin boyama sırasıdır (dinlenme açısında arkadan öne).
const KIOSK_PARTS: Part[] = [
  { id: 'taban', size: [0.56, 0.46, 0.035], radius: 0.07, bevel: 0.007, at: [0, 0.0175, 0], rx: FLAT, material: 'body' },
  { id: 'bilezik', size: [0.27, 0.19, 0.012], radius: 0.05, bevel: 0.003, at: [0, 0.041, -0.01], rx: FLAT, material: 'trim' },
  { id: 'ayak', size: [0.2, 0.12, 0.62], radius: 0.04, bevel: 0.004, at: [0, 0.345, -0.01], rx: FLAT, material: 'body' },
  { id: 'arka-kapak', base: HEAD_BASE, size: [0.36, 0.6, 0.006], radius: 0.02, bevel: 0.002, at: [0, 0.64, -0.0445], material: 'trim' },
  ...[0, 1, 2, 3].map((i): Part => (
    { id: `izgara-${i}`, base: HEAD_BASE, size: [0.2, 0.008, 0.002], radius: 0.003, bevel: 0.0005, at: [0, 0.82 + i * 0.024, -0.0482], material: 'slot' }
  )),
  { id: 'modul', base: HEAD_BASE, size: [0.5, 0.165, 0.085], radius: 0.03, bevel: 0.008, at: [0, 0.0825, 0], material: 'body' },
  { id: 'kasa', base: HEAD_BASE, size: [0.5, 0.89, 0.06], radius: 0.034, bevel: 0.007, at: [0, 0.62, -0.0125], material: 'body', front: 'glass' },
  { id: 'ekran', base: HEAD_BASE, size: [0.444, 0.789, 0.003], radius: 0.012, bevel: 0.0005, at: [0, 0.6405, FACE + 0.0016], material: 'glass', front: 'screen', region: 'screen' },
  { id: 'durum-isigi', base: HEAD_BASE, size: [0.2, 0.012, 0.022], radius: 0.005, bevel: 0.002, at: [0, 1.069, -0.0125], material: 'accent' },
  { id: 'modul-serit', base: HEAD_BASE, size: [0.12, 0.012, 0.004], radius: 0.004, bevel: 0.0005, at: [0, 0.084, SHELF + 0.0025], material: 'slot' },
  speaker(-1),
  speaker(1),
];

export const KIOSK: Model = {
  id: 'kiosk',
  parts: KIOSK_PARTS,
  atlas: ATLAS,
  faces: (state) => kioskFaces(state, ATLAS),
  // Uzun odaklı ürün çekimi; hedef ekranın orta yüksekliği.
  camera: { fov: 0.4538, target: [0, 0.77, 0], distance: 3.85, near: 1, far: 12, elevation: 0.13, minElevation: -0.02, maxElevation: 0.4 },
  // Ön yüz sola (metne) dönük, sağ yan görünür.
  restYaw: -0.42,
  footprint: { halfWidth: 0.28, halfDepth: 0.23, radius: 0.07 },
  glowAt: transformPoint(HEAD_BASE, [0, 0.5405, FACE + 0.3216]),
  glowFront: 0.46,
  paper: {
    dyn: 'receipt',
    slot: transformPoint(HEAD_BASE, SLOT),
    dir: transformDir(HEAD_BASE, [0, -Math.cos(RECEIPT.lean), -Math.sin(RECEIPT.lean)]),
    length: RECEIPT.length,
    stub: RECEIPT.stub,
  },
  payStep: { tr: 'Kabul et', en: 'Kabul et' },
  payHint: { tr: 'Kabul et ya da hoparlöre dokunun', en: 'Kabul et ya da hoparlöre dokunun' },
};

export const MODELS = { kiosk: KIOSK } as const;
export type ModelName = keyof typeof MODELS;

/** Tuval oranı (en / boy); SVG görünüm kutusu da bu orandadır. */
export const ASPECT = 4 / 5;
export const STILL_BOX = { width: 400, height: 500 };

/** Işık yönleri dünyaya sabittir: model döndükçe yüzeylerdeki ışık değişir. */
export const LIGHTS = {
  key: [-0.5, 0.74, 0.62] as Vec3,
  rim: [0.74, 0.32, -0.58] as Vec3,
  /** Zemin gölgesinin kaydığı yön (ana ışığın tersi, model uzayına çevrilmeden önce). */
  shadowShift: [0.07, -0.05] as [number, number],
};

/** Köşeleri yuvarlatılmış dikdörtgen kesit: saat yönünün tersine noktalar ve dışa bakan 2B normaller. */
export function profile(width: number, height: number, radius: number, segments: number) {
  const r = Math.max(0.0002, Math.min(radius, width / 2, height / 2));
  const points: [number, number][] = [];
  const normals: [number, number][] = [];
  const corners: [number, number, number][] = [
    [width / 2 - r, height / 2 - r, 0],
    [-(width / 2 - r), height / 2 - r, Math.PI / 2],
    [-(width / 2 - r), -(height / 2 - r), Math.PI],
    [width / 2 - r, -(height / 2 - r), Math.PI * 1.5],
  ];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= segments; i++) {
      const a = start + (i / segments) * (Math.PI / 2);
      points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      normals.push([Math.cos(a), Math.sin(a)]);
    }
  }
  return { points, normals };
}
