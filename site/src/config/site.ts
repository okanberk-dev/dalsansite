// Sitenin tek doğruluk kaynağı: marka ve gezinme. Site tek sayfadır (tanıtım) + /pano (giriş) + /demo (örnek pano);
// arama motorlarına kapalıdır (Base.astro, vercel.json X-Robots-Tag). Alan adı astro.config.mjs'te.
export const SITE = {
  name: 'NextGen Detector',
  owner: 'DALSAN İSG',
  tagline: 'Fabrikanın kendi kameralarıyla iş güvenliği',
  description:
    'NextGen Detector fabrikanın mevcut kameralarını izler; insanı, baret ve yeleği, forklifti ve aracı tanır, kurala aykırı durumda anında Türkçe sesli uyarı verir. Görüntü fabrikadan çıkmaz.',
  company: 'NextGen Yazılım',
  locale: 'tr_TR',
  lang: 'tr',
  // Eski şablonun alanları: bu sitede telefon, e-posta ve canlı demo bağlantısı yok.
  phone: '',
  phoneHref: '',
  liveDemoUrl: '' as string,
  ogImage: '/simge-512.png',
  themeColor: '#FF5A1F',
} as const;

// Ana eylemler: Dock'taki turuncu düğme ve üst çubuk.
export const CTA = {
  primary: { label: 'Panoya giriş', href: '/pano' },
  secondary: { label: 'Örnek pano', href: '/demo' },
} as const;

// Eski şablonla uyum için (bazı bileşenler içe aktarır); bu sitede ürün sayfası yok.
export const PRODUCTS = {
  program: { name: 'Fabrika programı', path: '/#ne-yapar' },
  pano: { name: 'Uzak izleme panosu', path: '/#ekranlar' },
} as const;
export type ProductId = keyof typeof PRODUCTS;
export const whatsappLink = (_text?: string) => '/pano';

// Dock menü (altta yüzen cam hap). Üç başlık açılır menüdür; dördüncüsü düz bağlantıdır.
// Adresler ana sayfanın bölümleridir; menünün sahnesindeki LED cihaz satırın glifini gösterir (Dock.astro).
export const NAV = [
  {
    label: 'Sistem',
    href: '/#ne-yapar',
    children: [
      { label: 'Neyi tanır', href: '/#tanir', desc: 'İnsan, baret, yelek, forklift, tır ve araç', icon: 'scan-eye', kicker: 'Görüntü analizi', featured: true },
      { label: 'Kurallar', href: '/#kurallar', desc: 'Bölge ihlali, güvenli mesafe, baret ve yelek, araç hızı', icon: 'shield-check', kicker: 'Karar', featured: true },
      { label: 'Sesli uyarı', href: '/#anons', desc: 'Ekranda bant ve Türkçe anons, bölüm bölüm', icon: 'megaphone', kicker: 'Anında' },
      { label: 'Kurulum', href: '/#kurulum', desc: 'Mevcut kameralar, fabrikanın kendi bilgisayarı', icon: 'cable', kicker: 'Dört adım' },
      { label: 'Nasıl çalışır', href: '/#ne-yapar', desc: 'Kameradan karara, karardan uyarıya', icon: 'workflow' },
    ],
  },
  {
    label: 'Pano',
    href: '/#ekranlar',
    children: [
      { label: 'Uzak izleme panosu', href: '/#ekranlar', desc: 'Kişisel hesapla, telefondan ve bilgisayardan', icon: 'layout-dashboard', kicker: 'Uzaktan' },
      { label: 'İzleme ekranı', href: '/#izleme-ekrani', desc: 'Fabrikadaki ekran, 3B modelde', icon: 'monitor', kicker: '3B' },
      { label: 'Örnek pano', href: '/demo', desc: 'Girişsiz, örnek fabrika verisiyle', icon: 'play', kicker: 'Girişsiz', badge: 'Girişsiz' },
      { label: 'Panoya giriş', href: '/pano', desc: 'İzleyici, Operatör ve Yönetici hesapları', icon: 'log-in' },
    ],
  },
  {
    label: 'Alanlar',
    href: '/#alanlar',
    children: [
      { label: 'Forklift koridoru', href: '/#alanlar', desc: 'Yaya ile forklift arasındaki mesafe', icon: 'forklift' },
      { label: 'Yükleme rampası', href: '/#alanlar', desc: 'Tır yanaşırken rampadaki kişiler', icon: 'truck' },
      { label: 'Üretim hattı', href: '/#alanlar', desc: 'Baret ve yelek zorunlu alan', icon: 'hard-hat' },
      { label: 'Depo ve yaya yolu', href: '/#alanlar', desc: 'Yasak alan ve yaya geçidi', icon: 'warehouse' },
    ],
  },
  { label: 'Veri', href: '/#veri' },
] as const;

export const FOOTER = [
  {
    title: 'Sistem',
    links: [
      { label: 'Neyi tanır', href: '/#tanir' },
      { label: 'Kurallar', href: '/#kurallar' },
      { label: 'Sesli uyarı', href: '/#anons' },
      { label: 'Kurulum', href: '/#kurulum' },
    ],
  },
  {
    title: 'Pano',
    links: [
      { label: 'Uzak izleme panosu', href: '/#ekranlar' },
      { label: 'İzleme ekranı', href: '/#izleme-ekrani' },
      { label: 'Örnek pano', href: '/demo' },
      { label: 'Panoya giriş', href: '/pano' },
    ],
  },
  {
    title: 'Güven',
    links: [
      { label: 'Veri nerede kalır', href: '/#veri' },
      { label: 'İlkeler', href: '/#ilkeler' },
      { label: 'Kullanım alanları', href: '/#alanlar' },
    ],
  },
] as const;
