// "Neyi tanır" duvarı: NextGen Detector'ın görüntüde tanıdığı öğeler ve uyguladığı kurallar. Hepsi gerçek olgudur.
// İşaretler 40 × 40 görünüm kutusunda tek renk çizgidir (currentColor); özgün çizimdir.
const s = (d: string, width = 2.2) => `<path d="${d}" stroke-width="${width}"/>`;
const f = (d: string) => `<path d="${d}" fill="currentColor" stroke="none"/>`;
const dot = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const ring = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;

export const DETECT_MARKS: Record<string, string> = {
  // İnsan: baş, gövde; ayak noktası turuncu değil, dolu daire.
  insan: ring(20, 8, 4) + s('M12 34V22a8 8 0 0 1 16 0v12') + dot(20, 36.5, 2),
  // Baret: kubbe, siper, tepe çıkıntısı.
  baret: s('M7 26a13 13 0 0 1 26 0') + s('M4 26h32') + s('M17 13.5V10h6v3.5') + s('M20 26V14'),
  // Yelek: kolsuz yelek, yatay yansıtıcı şerit.
  yelek: s('M13 6l-6 6v22h26V12l-6-6-4 6h-6z') + f('M7 22h26v3H7z') + s('M20 12v22', 1.6),
  // Forklift: direk, çatal, gövde, iki tekerlek.
  forklift: s('M28 6v26M28 32h9') + s('M5 20h18v10H5z') + s('M9 20v-9h10v9') + ring(10, 33, 3) + ring(20, 33, 3),
  // Tır: dorse ve çekici.
  tir: s('M3 10h22v18H3z') + s('M25 16h7l5 6v6H25') + ring(9, 31, 3) + ring(31, 31, 3),
  // Otomobil.
  otomobil: s('M4 26v-5l4-7h22l4 7v5z') + s('M9 14l2-4h16l2 4') + ring(11, 28, 3) + ring(29, 28, 3),
  // Otobüs.
  otobus: s('M5 6h30v22H5z') + s('M5 17h30') + s('M12 6v11M20 6v11M28 6v11', 1.6) + ring(12, 31, 3) + ring(28, 31, 3),
  // Yasak alan: kesik kenarlı kare, içinde çarpı.
  yasak: s('M5 5h30v30H5z', 1.6).replace('/>', ' stroke-dasharray="4 3"/>') + s('M13 13l14 14M27 13L13 27'),
  // Yaya yolu: iki şerit çizgisi, ortada yaya izleri.
  yaya: s('M8 4v32M32 4v32') + f('M17 9h6v4h-6zM17 18h6v4h-6zM17 27h6v4h-6z'),
  // Yükleme alanı: rampa ve oklar.
  yukleme: s('M4 30h32') + s('M8 30V16h24v14') + s('M20 8v14M15 17l5 5 5-5'),
  // Güvenli mesafe: iki uçlu ok ve ölçek.
  mesafe: s('M5 20h30M10 15l-5 5 5 5M30 15l5 5-5 5') + s('M12 28v4M20 28v6M28 28v4', 1.6),
  // Araç hızı: hız göstergesi.
  hiz: s('M6 28a14 14 0 1 1 28 0') + s('M20 28l8-9') + dot(20, 28, 2.4),
  // Belirsiz: soru işareti, kesik daire.
  belirsiz: ring(20, 20, 15).replace('/>', ' stroke-dasharray="3 3"/>') + s('M15.5 15.5a4.5 4.5 0 1 1 6 4.2c-1 .5-1.5 1.3-1.5 2.3v1.5') + dot(20, 28, 1.6),
  // Sesli anons: hoparlör ve dalgalar.
  anons: s('M6 16h6l8-7v22l-8-7H6z') + s('M25 15a7 7 0 0 1 0 10M29 11a13 13 0 0 1 0 18'),
  // Kanıt fotoğrafı: fotoğraf karesi, içinde kutu.
  kanit: s('M5 9h30v22H5z') + s('M12 15h10v10H12z', 1.6) + dot(29, 14, 1.8),
  // İnceleme: liste ve onay.
  inceleme: s('M15 10h20M15 20h20M15 30h20') + s('M4 10l2 2 4-4M4 20l2 2 4-4', 1.8) + ring(7, 30, 2.5),
  // Dönem raporu: belge ve aşağı ok.
  rapor: s('M9 4h15l7 7v25H9z') + s('M24 4v7h7') + s('M20 16v12M15 23l5 5 5-5'),
  // Haftalık özet: zarf.
  ozet: s('M4 9h32v22H4z') + s('M4 10l16 12 16-12'),
};

export interface Detect {
  name: string;
  sector: string;
  mark: keyof typeof DETECT_MARKS;
}

export const DETECTS: Detect[] = [
  { name: 'İnsan', sector: 'ayak noktasıyla', mark: 'insan' },
  { name: 'Forklift', sector: 'yön, hız, sürücü', mark: 'forklift' },
  { name: 'Baret', sector: 'KKD zorunlu alanda', mark: 'baret' },
  { name: 'Tır', sector: 'yere değen en yakın kenar', mark: 'tir' },
  { name: 'Yelek', sector: 'KKD zorunlu alanda', mark: 'yelek' },
  { name: 'Güvenli mesafe', sector: 'metreyle ölçülür', mark: 'mesafe' },
  { name: 'Yasak alan', sector: 'görüntü üstüne çizilir', mark: 'yasak' },
  { name: 'Otomobil', sector: 'otobüs de tanınır', mark: 'otomobil' },
  { name: 'Yaya yolu', sector: 'aykırı girişte uyarı', mark: 'yaya' },
  { name: 'Araç hızı', sector: 'sınırı aşan araç', mark: 'hiz' },
  { name: 'Yükleme alanı', sector: 'rampada kişi', mark: 'yukleme' },
  { name: 'Belirsiz', sector: 'ihlal sayılmaz', mark: 'belirsiz' },
  { name: 'Otobüs', sector: 'servis ve ziyaretçi', mark: 'otobus' },
  { name: 'Sesli anons', sector: 'Türkçe, bölüm bölüm', mark: 'anons' },
  { name: 'Kanıt fotoğrafı', sector: 'her olayla', mark: 'kanit' },
  { name: 'İnceleme', sector: 'bekleyenler tek tek', mark: 'inceleme' },
  { name: 'Dönem raporu', sector: 'PDF ya da CSV', mark: 'rapor' },
  { name: 'Haftalık özet', sector: 'e-postayla', mark: 'ozet' },
];
