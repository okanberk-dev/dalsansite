// LED ekran sabitleri. Ekranın dili "termal baskı"dır (şablon: AsilPOS). Hücreler yuvarlatılmış karedir, görüntü
// nokta vuruşlu yazıcı gibi şerit şerit basılır, yeni yanan hücre bir an sıcak durur ve soğur. Bu dosya dışında
// sihirli sayı yazılmaz; her değerin yanında neden o olduğu yazar.
// Birimler: uzunluk = hücre (iki LED arası), süre adında yazar (Ms = milisaniye, yoksa saniye).

/** Glif ızgarası kare kenarı. 48 = 6 × 8: 6 px aralıkta 288 px'lik ekran sayfanın 8 px ızgarasına oturur. */
export const SIZE = 48;

/** Üzerine gelme olmayan (dokunmatik) cihaz: ısınma ve dönme kurulmaz. */
export const TOUCH_QUERY = '(hover: none)';
export const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

/** Hücre biçimi: yuvarlatılmış kare. */
export const CELL = {
  /** Karenin hücre aralığına oranı. 6 px aralıkta 4 px kare + 2 px oluk, 4 px aralıkta 3 + 1: ikisi de tam piksel. */
  fill: 0.7,
  /** Köşe yarıçapı / kare kenarı. 4 px karede ~1 px: kare okunur, sert durmaz. DarkEdge kareleri aynı oranı kullanır. */
  corner: 0.28,
} as const;

/**
 * Mürekkep basamakları: glif çizerken bir hücrenin ne kadar yandığı. Dört ton yeter (ana hat, ikincil ayrıntı,
 * vurgulu yüzey, gövde dolgusu); komşu basamaklar arası oran ~1,8 olduğu için koyu zeminde gözle ayrılır.
 */
export const INK = { full: 1, half: 0.55, pale: 0.3, trace: 0.12 } as const;

/** Işık modeli. */
export const LIGHT = {
  /** Basamak → opaklık üssü. 1'in altında: `trace` ve `pale` gece zeminde kaybolmaz, `full` yine tam yanar. */
  gamma: 0.8,
  /**
   * Taşma katmanının opaklığı. Taşma hücre başına ayrı hale değildir: ekranın tamamı hücre başına bir piksellik
   * küçük bir görüntüye yazılır, yumuşatılıp büyütülerek karelerin altına serilir. Yanık bölgelerin oluklarını
   * doldurur, tek hücrenin çevresinde belirgin bir halka bırakmaz.
   */
  bloom: 0.38,
  /** Bunun altındaki değer çizilmez, bu kadar yaklaşan geçiş bitmiş sayılır (8 bit renkte ~2 basamak). */
  floor: 0.01,
} as const;

/** Sıcaklık: yeni yanan hücre önce sıcak renkte (beyaza yakın) görünür, sonra ana renge soğur. */
export const HEAT = {
  /** Soğuma yarı ömrü. 150 ms: baskı kafasının ardında 3-4 hücrelik iz kalır, sayaçta rakam değişimi seçilir. */
  coolMs: 150,
  /** Baskı kafasının boş hücrelerdeki izi. Düşük tutulur ki kafa görünsün ama glifle karışmasın. */
  head: 0.28,
  /** Bir hücre en az bu kadar parlaklaşırsa "yeni yandı" sayılır (solgun eski görüntüden tam mürekkebe geçiş dahil). */
  rise: 0.2,
} as const;

/** Baskı: ekranın açılışı ve glif değişimi. Kafa şeritleri sırayla, bir soldan sağa bir sağdan sola geçer. */
export const PRINT = {
  /** Bir geçişte basılan satır sayısı: 5 × 7 yazı tipinin harf yüksekliği. 48 satırlık glif 7 geçişte biter. */
  band: 7,
  /** Bir geçişin süresi. 7 geçiş ≈ yarım saniye: basıldığı görülür, liste gezerken bekletmez. */
  passMs: 70,
  /** Üstünden henüz geçilmemiş eski görüntünün parlaklığı: yenisiyle karışmasın diye solar. */
  ghost: 0.4,
} as const;

/**
 * İlk baskının başlaması: ekranın dörtte biri görününce (kenarı görünür görünmez basıp bitirmesin) ya da
 * kırpılmış bir kutuda hiç o kadar görünemiyorsa görünmeye başladıktan `waitMs` sonra.
 */
export const SEEN = { ratio: 0.25, waitMs: 600 } as const;

/** Kapanma: ekran satır satır değil, akımı kesilmiş gibi bütün olarak söner. */
export const POWER = { offMs: 220 } as const;

/** İmleç ısınması: imlece yakın hücreler hafifçe ısınır. Büyüme, renk kayması, halka yok. */
export const WARM = {
  /** Etki yarıçapı. 6 px aralıkta ~42 px: parmak ucu kadar bir alan. */
  reach: 7,
  /** Ekranın dışında kaç hücre uzaktayken başlar: imleç kenardan girerken ani yanma olmasın. */
  margin: 3,
  /** Yanık hücrenin sıcak renge en çok ne kadar döndüğü. */
  heat: 0.55,
  /** Sönük hücrenin ana renkle en çok ne kadar aydınlandığı. */
  lift: 0.1,
  /** İzleme ve belirme yarı ömürleri: imlecin ardında sürüklenmeden, sıçramadan gelir. */
  followMs: 50,
  fadeMs: 160,
} as const;

/** Glif oynatma döngüsü (sn). 4 sn: en uzun sahne (kasa: tuşlar, çekmece, bozukluk) acele etmeden sığar. */
export const CYCLE = 4;

/** Oynatmanın durağan halden ayrılma ve geri dönme yarı ömürleri: giriş çabuk, çıkış sakin. */
export const PLAY = { inMs: 110, outMs: 240 } as const;

/** Çizim temposu. */
export const PACE = {
  /** Tuval çözünürlüğü üst sınırı: 2× üstü 4 px'lik karede fark edilmez, dolgu maliyetini katlar. */
  maxDpr: 2,
  /** Glif sahneleri 48 × 48'lik kaba hareketlerdir; 30 kare/sn yeter. Baskı ve ısınma her karede çizilir. */
  playFps: 30,
  /** Sekme geri gelince tek karede büyük sıçrama olmasın diye kare aralığı üst sınırı (sn). */
  maxGap: 0.1,
} as const;

/**
 * Sahne: cihaz ayağının üstünde imlece doğru döner. Açılar küçük tutulur ki ekran okunur kalsın; `range`
 * imleç cihazdan kendi ölçüsünün kaç katı uzaklaşınca dönmenin sıfırlandığıdır (uzaktaki imleç cihazı oynatmaz).
 */
export const SWIVEL = { turn: 8, nod: 4, soft: 0.35, range: 1.25 } as const;

/** Sayaç: tek başına sayma süresi ve yan yana sayaçların ortak saat süresi (sn). */
export const COUNT = { seconds: 1.8, pacedSeconds: 3.6 } as const;

/** 5 × 7 yazı tipi: harf kutusu ve harfler arası boşluk (hücre). */
export const FONT = { width: 5, height: 7, gap: 1 } as const;
