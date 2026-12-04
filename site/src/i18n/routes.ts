// Türkçe ve İngilizce adreslerin eşlemesi. Türkçe site kökte durur (adresleri değişmez); İngilizce site /en altında,
// İngilizce adreslerle. Kod içinde kayıtların kimliği Türkçe slug'dır (features.ts, sectors.ts...): bağlantılar
// Türkçe adresle kurulur, İngilizce sayfada `localize()` (ve src/middleware.ts) onları İngilizce adrese çevirir.
// Yeni sayfa ya da kayıt eklenince İngilizce karşılığı burada tanımlanır; tanımsız adres Türkçe sayfaya bağlanır.

/** Tek sayfalar: Türkçe adres → İngilizce adres. */
export const STATIC_EN: Record<string, string> = {
  '/': '/en',
  '/asil-pos': '/en/asil-pos',
  '/asil-panel': '/en/asil-panel',
  '/ai-telefon-asistani': '/en/ai-phone-assistant',
  '/ozellikler': '/en/features',
  '/sektorler': '/en/industries',
  '/servis-modlari': '/en/service-modes',
  '/araclar': '/en/calculators',
  '/blog': '/en/blog',
  '/entegrasyonlar': '/en/integrations',
  '/fiyatlandirma': '/en/pricing',
  '/hakkimizda': '/en/about',
  '/iletisim': '/en/contact',
  '/demo': '/en/demo',
  '/sss': '/en/faq',
  '/sozluk': '/en/glossary',
  '/videolar': '/en/videos',
  '/kvkk': '/en/privacy',
  '/cerez-politikasi': '/en/cookie-policy',
  '/site-haritasi': '/en/sitemap',
  '/404': '/en/404',
  '/rss.xml': '/en/rss.xml',
  '/llms.txt': '/en/llms.txt',
  '/llms-full.txt': '/en/llms-full.txt',
};

/** Alt sayfalar: Türkçe dizin → (Türkçe slug → İngilizce slug). */
export const SLUGS_EN: Record<string, Record<string, string>> = {
  '/ozellikler': {
    'adisyon-ve-masa-yonetimi': 'orders-and-table-management',
    'mobil-garson': 'mobile-waiter-app',
    'mutfak-ve-bar-ekrani': 'kitchen-and-bar-display',
    'odeme-ve-yazarkasa': 'payments-and-fiscal-register',
    'kasa-ve-gun-sonu': 'till-and-end-of-day',
    'paket-servis-ve-online-siparis': 'delivery-and-online-orders',
    'qr-menu-ve-masadan-siparis': 'qr-menu-and-table-ordering',
    'musteri-cari-ve-rezervasyon': 'customer-accounts-and-reservations',
    'recete-ve-urun-maliyeti': 'recipe-and-product-costing',
    'stok-sayimi-ve-zayi': 'stock-count-and-waste',
    'fatura-tedarikci-ve-nakit-akisi': 'invoices-suppliers-and-cash-flow',
    'raporlama-ve-patron-paneli': 'reporting-and-owner-dashboard',
    'kontrol-listeleri-ve-ekip-yonetimi': 'checklists-and-team-management',
    'yapay-zeka-asistani': 'ai-assistant',
    'kiosk-ve-musteri-ekrani': 'kiosk-and-customer-display',
    'komisyon-ve-hakedis-takibi': 'commission-and-payout-tracking',
    'menu-muhendisligi-ve-fiyat-yonetimi': 'menu-engineering-and-pricing',
    'sube-yonetimi': 'multi-branch-management',
    'vardiya-ve-personel-yonetimi': 'shift-and-staff-management',
    'cevrimdisi-calisma-ve-uzaktan-erisim': 'offline-mode-and-remote-access',
  },
  '/sektorler': {
    kafe: 'cafe',
    restoran: 'restaurant',
    burgerci: 'burger-restaurant',
    pizzaci: 'pizzeria',
    'bar-ve-pub': 'bar-and-pub',
    'pastane-ve-tatlici': 'bakery-and-dessert-shop',
    'self-servis-ve-fast-food': 'self-service-and-fast-food',
    market: 'grocery-store',
    'perakende-magaza': 'retail-store',
  },
  '/servis-modlari': {
    'masaya-servis': 'table-service',
    'yari-self-servis': 'semi-self-service',
    'self-servis': 'self-service',
    'qr-ve-self-servis': 'qr-and-self-service',
  },
  '/araclar': {
    'food-cost-hesaplama': 'food-cost-calculator',
    'menu-fiyati-hesaplama': 'menu-price-calculator',
    'paket-servis-komisyon-hesaplama': 'delivery-commission-calculator',
    'zam-etkisi-hesaplama': 'cost-increase-calculator',
    'basabas-noktasi-hesaplama': 'break-even-calculator',
  },
  '/blog': {
    'adisyon-programi-secerken': 'choosing-restaurant-pos-software',
    'cok-subeli-restoran-yonetimi': 'multi-branch-restaurant-management',
    'food-cost-nedir-nasil-hesaplanir': 'what-is-food-cost-and-how-to-calculate-it',
    'gun-sonu-z-raporu-nedir': 'end-of-day-z-report-explained',
    'kafe-acmak-icin-gereken-yazilim-ve-donanim': 'software-and-hardware-to-open-a-cafe',
    'kasa-acigi-neden-olur': 'why-cash-drawer-shortages-happen',
    'menu-fiyati-nasil-belirlenir': 'how-to-price-a-menu',
    'menu-muhendisligi-nedir': 'what-is-menu-engineering',
    'mutfak-ekrani-kds-nedir': 'what-is-a-kitchen-display-system',
    'paket-servis-komisyonu-kari-nasil-etkiler': 'how-delivery-commissions-affect-profit',
    'qr-menu-nasil-kurulur': 'how-to-set-up-a-qr-menu',
    'recete-maliyeti-nasil-hesaplanir': 'how-to-calculate-recipe-cost',
    'restoran-basabas-noktasi-hesaplama': 'restaurant-break-even-point',
    'restoranda-stok-sayimi-nasil-yapilir': 'how-to-do-a-restaurant-stock-count',
    'vardiya-cizelgesi-nasil-hazirlanir': 'how-to-build-a-staff-shift-schedule',
    'yazarkasa-pos-adisyon-entegrasyonu': 'fiscal-register-pos-integration',
    'zam-gelince-menu-fiyati-nasil-guncellenir': 'updating-menu-prices-when-costs-rise',
  },
};

const STATIC_TR: Record<string, string> = Object.fromEntries(Object.entries(STATIC_EN).map(([tr, en]) => [en, tr]));
const SLUGS_TR: Record<string, { tr: string; slugs: Record<string, string> }> = Object.fromEntries(
  Object.entries(SLUGS_EN).map(([trDir, map]) => [
    STATIC_EN[trDir],
    { tr: trDir, slugs: Object.fromEntries(Object.entries(map).map(([tr, en]) => [en, tr])) },
  ]),
);

/** Kayıt kimliğinin (Türkçe slug) İngilizce slug'ı. */
export const enSlug = (dir: string, slug: string) => SLUGS_EN[dir]?.[slug];

const split = (href: string) => {
  const m = href.match(/^([^?#]*)(.*)$/)!;
  const path = m[1] === '' ? '/' : m[1].length > 1 ? m[1].replace(/\/$/, '') : m[1];
  return { path, rest: m[2] };
};

/** Türkçe adresin İngilizce karşılığı; karşılığı yoksa null. Sorgu ve # parçası korunur. */
export function toEn(href: string): string | null {
  const { path, rest } = split(href);
  if (STATIC_EN[path]) return STATIC_EN[path] + rest;
  const i = path.lastIndexOf('/');
  const dir = path.slice(0, i), slug = path.slice(i + 1);
  const en = SLUGS_EN[dir]?.[slug];
  return en ? `${STATIC_EN[dir]}/${en}${rest}` : null;
}

/** İngilizce adresin Türkçe karşılığı; karşılığı yoksa null. */
export function toTr(href: string): string | null {
  const { path, rest } = split(href);
  if (STATIC_TR[path]) return STATIC_TR[path] + rest;
  const i = path.lastIndexOf('/');
  const dir = path.slice(0, i), slug = path.slice(i + 1);
  const m = SLUGS_TR[dir];
  const tr = m?.slugs[slug];
  return tr ? `${m.tr}/${tr}${rest}` : null;
}
