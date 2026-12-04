// Tıklanabilir pano turu (DeviceTour): örnek panonun gerçek ekranları bilgisayar ve telefon çerçevesinde; ekrandaki
// düğmeye dokununca o düğmenin açtığı ekrana geçilir. Ekranlar src/data/screens.ts'ten, düğmelerin yeri
// src/assets/dalsan/ekranlar.json'dan (çekimde ölçülür). `box` o dosyadaki anahtardır.
// `primary` noktalar turuncu nabızla görünür; ötekiler (panonun kendi menüsü) yalnız üzerine gelince çerçevelenir.
import type { ShotId } from './screens';

export interface TourSpot { box: string; to: ShotId; label: string; primary?: boolean }
/** `parent` verilen adım ara durumdur (açılan pencere): ekran listesinde ayrıca durmaz, açıkken üst ekranı seçili görünür. */
export interface TourStep { id: ShotId; name: string; title: string; body: string; href?: string; parent?: ShotId; spots: TourSpot[] }
export interface TourDevice { key: 'pano' | 'telefon'; tab: string; frame: 'pc' | 'phone'; steps: TourStep[] }

// Panonun yan menüsü: her ekranda aynı yerde. Yönetim ve Kullanıcılar örnek turda yok (ayrı çekim istemezler).
const PANO_NAV: TourSpot[] = [
  { box: 'nav:genel', to: 'pano-genel', label: 'Genel bakış' },
  { box: 'nav:kameralar', to: 'pano-kameralar', label: 'Kameralar' },
  { box: 'nav:olaylar', to: 'pano-olaylar', label: 'Olaylar' },
  { box: 'nav:mudahale', to: 'pano-mudahale', label: 'Müdahale' },
  { box: 'nav:tesisler', to: 'pano-tesisler', label: 'Tesisler' },
];
const nav = (except: ShotId) => PANO_NAV.filter((s) => s.to !== except);
const primaryNav = (to: ShotId, label: string): TourSpot => ({ ...PANO_NAV.find((s) => s.to === to)!, label, primary: true });

const PANO: TourStep[] = [
  { id: 'pano-genel', name: 'Genel bakış', title: 'Fabrika tek bakışta', body: 'Bugünkü ihlaller, son yedi gün, inceleme bekleyenler ve canlı kamera sayısı. Bir kamera görüntü vermezse en üstte söylenir.',
    href: '/demo#genel', spots: [{ box: 'kameralari-gor', to: 'pano-kameralar', label: 'Kameraları görün', primary: true }, ...nav('pano-genel')] },
  { id: 'pano-kameralar', name: 'Kameralar', title: 'Her kamera anlık görüntüyle', body: 'Bu ekran açıkken kameraların küçültülmüş anlık görüntüsü gelir. Bağlanan ve kopan kamera rengiyle ayrılır.',
    href: '/demo#kameralar', spots: [{ box: 'kare-1', to: 'pano-kamera', label: 'Kamerayı büyütün', primary: true }, ...nav('pano-kameralar')] },
  { id: 'pano-kamera', parent: 'pano-kameralar', name: 'Kamera', title: 'Kamera büyük', body: 'Anlık görüntü büyür. Takılan kamera Yönetici onayıyla buradan yeniden bağlanır; kameranın ayarına dokunulmaz.',
    href: '/demo#kameralar', spots: [{ box: 'foto-kapat', to: 'pano-kameralar', label: 'Kameralara dönün', primary: true }] },
  { id: 'pano-olaylar', name: 'Olaylar', title: 'Her ihlal kanıtıyla', body: 'Baret yok, yasak bölge, güvenli mesafe. Her olayın yanında kanıt fotoğrafı, önemi ve süresi durur.',
    href: '/demo#olaylar', spots: [{ box: 'inceleme-ac', to: 'pano-inceleme', label: 'İncelemeye başlayın', primary: true }, ...nav('pano-olaylar')] },
  { id: 'pano-inceleme', parent: 'pano-olaylar', name: 'İnceleme', title: 'Bekleyenler tek tek', body: 'Kanıt fotoğrafı büyük açılır; yetkili kişi Doğru alarm ya da Yanlış alarm der, sıradaki gelir. Klavyede D ve Y tuşları.',
    href: '/demo#olaylar', spots: [{ box: 'incelendi', to: 'pano-olaylar', label: 'Doğru alarm', primary: true }, { box: 'yanlis-alarm', to: 'pano-olaylar', label: 'Yanlış alarm' }, { box: 'foto-kapat', to: 'pano-olaylar', label: 'Kapatın' }] },
  { id: 'pano-mudahale', name: 'Müdahale', title: 'Uzaktan anons', body: 'Hazır bir mesaj seçilir, çalacağı bölüm seçilir, anons fabrikada okunur. Hoparlörler bölüm bölüm denenir; her müdahale kayda geçer.',
    href: '/demo#mudahale', spots: [primaryNav('pano-tesisler', 'Tesislere geçin'), ...nav('pano-mudahale').filter((s) => s.to !== 'pano-tesisler')] },
  { id: 'pano-tesisler', name: 'Tesisler', title: 'Birden çok tesis tek panoda', body: 'Her tesisin bugünkü ihlali ve son haberi. 90 saniye haber gelmeyen tesis kırmızıyla haber yok olur.',
    href: '/demo#tesisler', spots: [primaryNav('pano-genel', 'Genel bakışa dönün'), ...nav('pano-tesisler').filter((s) => s.to !== 'pano-genel')] },
];

// Telefonun alt sekmeleri. Sistem sekmesi örnek turda yok.
const TEL_NAV: TourSpot[] = [
  { box: 'tab:genel', to: 'tel-genel', label: 'Özet' },
  { box: 'tab:kameralar', to: 'tel-kameralar', label: 'Kameralar' },
  { box: 'tab:olaylar', to: 'tel-olaylar', label: 'Olaylar' },
  { box: 'tab:mudahale', to: 'tel-mudahale', label: 'Müdahale' },
];
const tel = (except: ShotId, next: ShotId): TourSpot[] =>
  TEL_NAV.filter((s) => s.to !== except).map((s) => (s.to === next ? { ...s, primary: true } : s));

const TELEFON: TourStep[] = [
  { id: 'tel-genel', name: 'Özet', title: 'Fabrikanın özeti cebinizde', body: 'Uygulama indirilmez; telefonun tarayıcısından kişisel hesapla girilir.', href: '/demo#genel', spots: tel('tel-genel', 'tel-kameralar') },
  { id: 'tel-kameralar', name: 'Kameralar', title: 'Kameralar telefonda', body: 'Anlık görüntüler alt alta; durumu rengiyle görünür.', href: '/demo#kameralar', spots: tel('tel-kameralar', 'tel-olaylar') },
  { id: 'tel-olaylar', name: 'Olaylar', title: 'İhlal cebe düşer', body: 'Kanıt fotoğrafıyla gelir, oradan incelenir.', href: '/demo#olaylar', spots: tel('tel-olaylar', 'tel-mudahale') },
  { id: 'tel-mudahale', name: 'Müdahale', title: 'Anons telefondan', body: 'Hazır mesaj, bölüm, Anonsu çal.', href: '/demo#mudahale', spots: tel('tel-mudahale', 'tel-genel') },
];

export const TOUR: TourDevice[] = [
  { key: 'pano', tab: 'Bilgisayarda pano', frame: 'pc', steps: PANO },
  { key: 'telefon', tab: 'Telefonda pano', frame: 'phone', steps: TELEFON },
];
