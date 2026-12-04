// "Nasıl çalışır" vitrini (#ne-yapar, ServicesShowcase): kameradan karara, karardan uyarıya beş satır. Her satırda
// LED cihazın glifi değişir. Olgular yalnız ürünün gerçekten yaptığıdır (DALSAN deposu, docs/01 ve docs/19).
export interface ShowcaseItem { title: string; body: string; href: string; glyph: string }

export const SHOWCASE_HEAD = {
  title: 'Kameradan karara',
  muted: 'karardan uyarıya',
  lead: 'Görüntü fabrikanın kendi bilgisayarında işlenir. Kural bozulunca uyarı sahada duyulur, olay kanıtıyla saklanır, pano uzaktan izler.',
};

export const SHOWCASE: ShowcaseItem[] = [
  {
    title: 'Mevcut kameralar',
    body: 'Fabrikadaki kameralar ya da kayıt cihazı (NVR) bağlanır; yeni kamera gerekmez. Program fabrikanın kendi bilgisayarında çalışır, internet kesilse de izlemeyi sürdürür.',
    href: '/#kurulum',
    glyph: 'kamera',
  },
  {
    title: 'Tanıma ve takip',
    body: 'Her karede insan, baret ve yelek, forklift, tır ve araç bulunur; her biri kareden kareye takip edilir. Kamera başına saniyede yaklaşık altı kare işlenir.',
    href: '/#tanir',
    glyph: 'kisi',
  },
  {
    title: 'Kurala göre karar',
    body: 'Yasak bölge, güvenli mesafe, baret ve yelek, araç hızı. Karar tek kareye değil takibe bakar; emin olunamayan durum ihlal sayılmaz, belirsiz yazılır.',
    href: '/#kurallar',
    glyph: 'bolge',
  },
  {
    title: 'Sahada uyarı',
    body: 'Ekranda bant çıkar, Türkçe anons okunur: bilgisayarın hoparlöründen, Bluetooth ya da IP hoparlörden, bölüm bölüm. Uyarı olay kaydedilmeden önce çalar.',
    href: '/#anons',
    glyph: 'hoparlor',
  },
  {
    title: 'Kanıt ve pano',
    body: 'Her olay kanıt fotoğrafıyla saklanır; yetkili kişi Doğru alarm ya da Yanlış alarm der. Uzak izleme panosu fabrikadan 30 saniyede bir imzalı özet alır.',
    href: '/#ekranlar',
    glyph: 'panel',
  },
];
