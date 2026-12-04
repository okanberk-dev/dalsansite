// Gerçek ekran görüntüleri: tek kaynak. Hepsi örnek panodan (/demo) çekildi; örnek fabrikanın verisidir, gerçek bir
// fabrikanın değil (örnek panonun "Demo" şeridi çekimde gizlenir; verinin örnek olduğunu bölüm metni söyler). Dosyalar
// ve düğmelerin yeri (ekranlar.json) aynı çekimde scripts/ekranlar.mjs ile üretilir (Playwright); saat 14.12'ye alınır
// ki örnek olaylar gündüze düşsün. Pano görünüşü değişince yeniden çekin (son: 04.12.2026, Marka Display + AI Sound
// paleti + Yumuşak Kit).
// Sitede astro:assets AVIF/WebP ve birkaç genişlik üretir.
import type { ImageMetadata } from 'astro';
import panoGenel from '@/assets/dalsan/pano-genel.webp';
import panoKameralar from '@/assets/dalsan/pano-kameralar.webp';
import panoKamera from '@/assets/dalsan/pano-kamera.webp';
import panoOlaylar from '@/assets/dalsan/pano-olaylar.webp';
import panoInceleme from '@/assets/dalsan/pano-inceleme.webp';
import panoMudahale from '@/assets/dalsan/pano-mudahale.webp';
import panoTesisler from '@/assets/dalsan/pano-tesisler.webp';
import telGenel from '@/assets/dalsan/tel-genel.webp';
import telKameralar from '@/assets/dalsan/tel-kameralar.webp';
import telOlaylar from '@/assets/dalsan/tel-olaylar.webp';
import telMudahale from '@/assets/dalsan/tel-mudahale.webp';

/** desktop: bilgisayar (16:10), phone: telefon (390 × 844). */
export type Device = 'desktop' | 'phone';
export interface Shot { src: ImageMetadata; device: Device; label: string; alt: string }

export const SHOTS = {
  'pano-genel': { src: panoGenel, device: 'desktop', label: 'Genel bakış', alt: 'Uzak izleme panosu, genel bakış: bugünkü ihlal sayısı, son 7 gün, inceleme bekleyen ihlaller ve canlı kamera sayısı; iki kameranın görüntü vermediğini söyleyen uyarı, saatlik ihlal grafiği, günün ihlallerini saatine göre dizen zaman şeridi ve kameraların durumu.' },
  'pano-kameralar': { src: panoKameralar, device: 'desktop', label: 'Kameralar', alt: 'Panonun kameralar ekranı: altı kameranın anlık görüntüsü, kişilerin üzerinde kutular; biri bağlanıyor, biri bağlantı yok diye işaretli.' },
  'pano-kamera': { src: panoKamera, device: 'desktop', label: 'Kamera', alt: 'Bir kameranın büyük anlık görüntüsü, kameranın adı ve bölümü; altta Yeniden bağla düğmesi.' },
  'pano-olaylar': { src: panoOlaylar, device: 'desktop', label: 'Olaylar', alt: 'Panonun olaylar ekranı: baret yok, yasak bölge, yelek yok gibi ihlaller önem rozetiyle; her birinde kanıt fotoğrafı, Doğru alarm ve Yanlış alarm düğmeleri.' },
  'pano-inceleme': { src: panoInceleme, device: 'desktop', label: 'İnceleme', alt: 'İnceleme modu: bekleyen ihlalin kanıt fotoğrafı büyük, baretsiz kişi kırmızı kutuyla işaretli; Doğru alarm ve Yanlış alarm düğmeleri, sırada 1 / 4.' },
  'pano-mudahale': { src: panoMudahale, device: 'desktop', label: 'Müdahale', alt: 'Panonun müdahale ekranı: Lütfen baret takınız gibi hazır anons mesajları, anonsun çalacağı bölüm (tüm fabrika, üretim, depo, sevkiyat), bölüm bölüm hoparlör denemesi ve son müdahalelerin listesi.' },
  'pano-tesisler': { src: panoTesisler, device: 'desktop', label: 'Tesisler', alt: 'Panonun tesisler ekranı: üç tesis tek panoda; her birinde bugünkü ihlal ve son rapor, biri haber yok diye kırmızı.' },
  'tel-genel': { src: telGenel, device: 'phone', label: 'Telefonda: özet', alt: 'Telefonda pano: bugünkü ihlal, son 7 gün, inceleme bekleyen ve canlı kamera kartları; altta Özet, Kameralar, Olaylar, Müdahale ve Sistem sekmeleri.' },
  'tel-kameralar': { src: telKameralar, device: 'phone', label: 'Telefonda: kameralar', alt: 'Telefonda pano: kameraların anlık görüntüleri alt alta.' },
  'tel-olaylar': { src: telOlaylar, device: 'phone', label: 'Telefonda: olaylar', alt: 'Telefonda pano: olay listesi ve İncelemeye başla düğmesi.' },
  'tel-mudahale': { src: telMudahale, device: 'phone', label: 'Telefonda: müdahale', alt: 'Telefonda pano: hazır anons mesajları ve hoparlör denemesi.' },
} satisfies Record<string, Shot>;
export type ShotId = keyof typeof SHOTS;

/** Görüntülerin altındaki not: her yerde aynı cümle. */
export const SHOTS_NOTE = 'Kameralar, olaylar ve sayılar örnek fabrikanındır.';

/** Alanlar duvarının dar hücresindeki (3 sütun) telefon ekranları; sırayla dönülür. */
export const WALL_SHOTS: { shot: ShotId; label: string; title: string }[] = [
  { shot: 'tel-genel', label: 'Gerçek ekran', title: 'Fabrikanın özeti cebinizde' },
  { shot: 'tel-olaylar', label: 'Gerçek ekran', title: 'İhlal kanıt fotoğrafıyla gelir' },
  { shot: 'tel-kameralar', label: 'Gerçek ekran', title: 'Kameralar anlık görüntüyle' },
];
