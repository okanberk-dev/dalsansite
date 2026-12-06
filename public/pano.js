/* Uzak izleme panosu (2. tasarım, Claude Design "Pano v2" ve "Giris v2").

   /api/durum'u 15 saniyede bir okur (sekme görünürken) ve ekranı çizer.
   Müdahale ekranı açıkken 5 saniyede bir okur ve `?mudahale=1` der: fabrika
   o zaman komutları sık sormaya başlar. Kameralar ekranı açıkken de 5
   saniyede bir okur ve `?kare=1` der: fabrika o zaman 10 saniyede bir anlık
   görüntü gönderir, yalnız ekranda görünen kutucukların kameraları için
   (`&kameralar=4,5`). Ekrana 10 dakika dokunulmazsa ikisi de bekler (açık
   unutulan bir ekran fabrikayı boşuna sorgulatmasın).
   Sekiz görünüm var; adres çubuğundaki #genel, #kameralar ... hangisinin
   açık olduğunu söyler, hem masaüstünün kenar çubuğu hem telefonun sekme
   çubuğu aynı bağlantılardır.

   Uyarı tek bileşendir (#durum-bandi): bağlantı yoksa kırmızı, program
   bilerek kapatıldıysa nötr, Genel bakışta kamera ya da sistem sorunu varsa
   turuncu. Her şey yolundaysa hiç çıkmaz; üst çubuktaki hap yeter.
   Gönderilen komut sağ altta (telefonda sekme çubuğunun üstünde) küçük bir
   bildirimle Sırada -> Fabrikada -> Yapıldı diye izlenir.

   Veri fabrikadan gelir: metinler textContent ile yazılır, innerHTML
   KULLANILMAZ. Görüntüler yalnız bu sitenin oturumlu adreslerinden gelir
   (/api/foto, /api/kare). Saatler her zaman Türkiye saatiyle gösterilir; telefonun
   saat dilimi farklı olsa da.

   Dört durum (lafmobil add-screen kuralı): yükleniyor, hata (site
   ulaşılamıyor: son bilinen veri bırakılır, üstte uyarı), boş (henüz rapor
   yok) ve veri. */
"use strict";

function panoyuBaslat() {
  const TAZELEME_MS = 15000;
  const GORECELI_MS = 5000;
  const HIZLI_TAZELEME_MS = 5000; // Müdahale ve Kameralar ekranı açıkken
  const DINLEME_SURESI_MS = 10 * 60 * 1000;
  // Pano isteği bu sürede bitmezse bırakılır: asılı kalan bir istek sonraki
  // tazelemeleri ve Yenile düğmesini kilitliyordu (denetim 08.11.2026)
  const ISTEK_ZAMAN_ASIMI_MS = 12000;
  // Sunucu listesinde artık görünmeyen komutun bildirimi bu süre sonra düşer
  // (komut en çok 2 dakika kuyrukta bekler)
  const SAHIPSIZ_BILDIRIM_MS = 3 * 60 * 1000;
  const OTURUM_DUSTU_ISARETI = "pano-oturum-dustu";
  // Fabrika 10 saniyede bir gönderir; bundan eski kare soluk gösterilir
  // (kamera ya da bağlantı durmuş olabilir).
  const KARE_BAYAT_SN = 35;
  // Ekranın bu kadar üstü ve altı da "görünüyor" sayılır: kaydırınca gelen
  // kutucuğun görüntüsü çoktan istenmiş olsun (fabrika listeyi raporla öğrenir).
  // Yarım ekran sahibinin onayıyla karardır (19.11.2026, G46).
  const GORUNUR_PAY = 0.5;
  // Kameralar ekranının ilk okuması kutucuklar çizilmeden gider (liste boş: site
  // o okumada fabrikadan görüntü istemez). Kutucuklar çizilince liste bu kadar
  // sonra bildirilir; 5 sn'lik tur beklenmez.
  const KARE_ILK_LISTE_MS = 300;
  // Site güncellenince sayfa kendini yeniler (surumuDenetle); art arda yenileme
  // olmasın diye iki yenileme arasında en az bu kadar beklenir.
  const SURUM_YENILEME_ARASI_MS = 5 * 60 * 1000;
  const SURUM_YENILEME_ISARETI = "pano-surum-yenileme";
  // Gelmeyen kanıt fotoğrafı bu süre geçmeden yeniden istenmez
  const FOTO_YENIDEN_MS = 2 * 60 * 1000;
  // Fabrika son soruyu bu kadar saniye önce sorduysa "dinliyor" denir
  // (fabrika 4 sn'de bir sorar; ağ gecikmesi payı).
  const DINLIYOR_SN = 12;
  // Sunucudaki kuralın aynısı (api/_pano.py GECIKME_KATSAYISI): rapor aralığının
  // bu katı kadar haber gelmezse bağlantı yok sayılır. Site de ulaşılamaz
  // olursa pano son veriden kendisi karar verir.
  const GECIKME_KATSAYISI = 3;
  const SAAT_DILIMI = "Europe/Istanbul";
  const GENEL_OLAY_SAYISI = 5;
  const MUDAHALE_LISTE_SAYISI = 5;
  const CIFT_DOKUNUS_MS = 4000;
  // Biten komutun bildirimi bu kadar sonra kapanır (üstündeyken beklenir)
  const BILDIRIM_KAPANIS_MS = 6000;
  const DAR_EKRAN = "(max-width: 1023.98px)";
  // Kabuğun rayı ve üst çubuğu bu genişlikten başlar (pano.css 10. bölüm)
  const UST_ARAC_EKRANI = "(min-width: 768px)";
  // Hareket azaltılmışsa programla verilen kaydırma da yumuşak değil, anlık olur
  const AZ_HAREKET = "(prefers-reduced-motion: reduce)";

  const GORUNUMLER = {
    genel: ["Genel bakış", "Fabrikanın bugünkü güvenlik durumu"],
    kameralar: ["Kameralar", "10 saniyede bir yenilenir"],
    olaylar: ["Olaylar", "Son 20 olay"],
    mudahale: ["Müdahale", "Uzaktan anons ve hoparlör"],
    yonetim: ["Yönetim", "Teşhis, yeniden başlatma, güncelleme"],
    kullanicilar: ["Kullanıcılar", "Hesaplar ve işlem kaydı"],
    tesisler: ["Tesisler", "Komut yalnız ana tesise gider"],
    sistem: ["Sistem", "Bağlantı, bilgisayar ve hesabınız"],
  };
  /* Hangi görünüm hangi YETKİYİ ister (docs/19 §1). api/_pano.py'deki
     EKRAN_YETKISI'nin AYNISIDIR; tests/test_yetki.py iki tarafı karşılaştırır:
     ekranı gizleyip ucu açık bırakmak (ya da tersi) iki tabloyu birden
     değiştirmeden olmaz. Listede olmayan görünüm (Genel bakış, Kameralar,
     Olaylar, Sistem) herkese açıktır.

     Yetki artık role GÖMÜLÜ DEĞİL: kurucu Kullanıcılar ekranından hangi rolün
     neyi yapabildiğini değiştirir, sunucu oturumun kümesini /api/durum'da
     `oturum.yetkiler` olarak gönderir. Ekran onu okur; gizleme kolaylıktır,
     kapı sunucudadır. */
  const GORUNUM_YETKISI = {
    mudahale: "ekran.mudahale",
    yonetim: "ekran.yonetim",
    kullanicilar: "ekran.kullanicilar",
    tesisler: "ekran.tesisler",
  };
  // Telefonda sekme değil, Sistem'den açılan görünümler (üstte geri düğmesi)
  const SISTEM_ALTI = ["yonetim", "kullanicilar", "tesisler"];
  // api/_pano.py MUDAHALE_ISLERI / YONETIM_TURLERI / AGIR_TURLERI / ONAYLI_TURLER'in
  // aynısı (tests/test_uzak_isler.py karşılaştırır). G70 (29.11.2026): olay_dondur,
  // kamera_yeniden_bagla, yedek_al. G77 (30.11.2026): uzak_masaustu_ac,
  // uzak_masaustu_kapat (tests/test_uzak_masaustu.py).
  const MUDAHALE_TURLERI = ["anons", "ses_dene", "olay_incele", "olay_dondur"];
  const YONETIM_TURLERI = [
    "teshis",
    "yeniden_baslat",
    "guncelle",
    "bilgisayari_yeniden_baslat",
    "kamera_yeniden_bagla",
    "yedek_al",
    "uzak_masaustu_ac",
    "uzak_masaustu_kapat",
  ];
  // Ağır işler: aynı anda tek, saatte en çok 3 (docs/19 §3.5)
  const AGIR_TURLERI = ["yeniden_baslat", "guncelle", "bilgisayari_yeniden_baslat"];
  // Onay şifresi isteyenler: yalnız Yönetim ekranındakiler (ağır işler, yedek alma,
  // uzak masaüstünü açma). Kalıcı saklama ve kamerayı yeniden bağlama giriş yapmış
  // hesaptan şifresiz, çift dokunuşla gider (04.12.2026). Kapatmak şifre istemez.
  const ONAYLI_TURLER = AGIR_TURLERI.concat(["yedek_al", "uzak_masaustu_ac"]);
  const INCELE_BEKLEME_MS = 3 * 60 * 1000; // sonuç bu süre gelmezse düğmeler geri gelir

  // Komutun türe göre durum etiketi ve rozet sınıfı (docs/19 §3.6, O10).
  const KOMUT_IKONU = {
    anons: "i-anons",
    ses_dene: "i-hoparlor",
    olay_incele: "i-inceleme",
    teshis: "i-teshis",
    yeniden_baslat: "i-guc",
    guncelle: "i-indir",
    bilgisayari_yeniden_baslat: "i-guc",
    olay_dondur: "i-kilit",
    kamera_yeniden_bagla: "i-yenile",
    yedek_al: "i-kopyala",
    uzak_masaustu_ac: "i-masaustu",
    uzak_masaustu_kapat: "i-masaustu",
  };
  const ILETILDI_ETIKETI = {
    anons: "Çalınıyor",
    ses_dene: "Deneniyor",
    teshis: "Hazırlanıyor",
    olay_incele: "Fabrikada",
    olay_dondur: "Fabrikada",
    kamera_yeniden_bagla: "Bağlanıyor",
    yedek_al: "Yedekleniyor",
    uzak_masaustu_ac: "Açılıyor",
    uzak_masaustu_kapat: "Kapatılıyor",
  };
  const SURUYOR_ETIKETI = {
    yeniden_baslat: "Yeniden başlatılıyor",
    guncelle: "Güncelleniyor",
    bilgisayari_yeniden_baslat: "Bilgisayar yeniden başlatılıyor",
  };
  const SINIF_TONU = { basari: "yesil", tehlike: "gul", uyari: "bal", bilgi: "mavi", "": "" };

  // Düğmenin üstüne gelince çıkan kısa açıklamalar (title)
  const SAKLA_IPUCU = "Olay ve fotoğrafı saklama süresi dolsa da silinmez";
  const KAMERA_IPUCU = "Kameranın görüntü bağlantısı kapatılıp hemen yeniden açılır";

  // Ekleme ve rol formundaki rol açıklamaları (docs/19 §1, O10).
  const ROL_ACIKLAMALARI = {
    izleyici: "İzleyici - durumu, olayları ve kamera görüntülerini görür; hiçbir şey değiştiremez.",
    operator:
      "Operatör - izleyiciye ek olarak hazır anons çaldırır, hoparlörü dener, olayları " +
      "Doğru alarm ya da Yanlış alarm diye işaretler, kalıcı saklamaya alır.",
    yonetici:
      "Yönetici - operatöre ek olarak programı yeniden başlatır, günceller, teşhis alır, " +
      "kamerayı yeniden bağlar, yedek alır, hesapları ve işlem kaydını yönetir.",
  };
  const ROL_ADLARI = { izleyici: "İzleyici", operator: "Operatör", yonetici: "Yönetici" };
  // İşlem kaydındaki iş kodlarının ekrandaki adı (docs/19 §3.3).
  const IS_ADLARI = {
    hesap_ekle: "Hesap eklendi",
    rol_degistir: "Rol değişti",
    sifre_sifirla: "Yeni şifre verildi",
    hesap_kapat: "Giriş kapatıldı",
    hesap_ac: "Giriş açıldı",
    hesap_sil: "Hesap silindi",
    sifre_degistir: "Şifre değiştirildi",
    iki_adim_ac: "İki adımlı doğrulama açıldı",
    iki_adim_kapat: "İki adımlı doğrulama kapatıldı",
    iki_adim_sifirla: "İki adımlı doğrulama sıfırlandı",
    diger_cihazlardan_cik: "Diğer cihazlardan çıkıldı",
    deneme_epostasi: "Deneme e-postası",
    bildirim_ayarla: "Bildirim ayarı",
    komut: "Komut gönderildi",
    komut_sonuc: "Komut sonucu",
    komut_dustu: "Komut düştü",
    giris: "Giriş",
    cikis: "Çıkış",
    komut_red: "Yetki reddi",
    giris_hatali: "Hatalı giriş",
  };
  const SONUC_ROZETI = {
    tamam: ["Tamam", "basari"],
    hata: ["Hata", "tehlike"],
    red: ["Reddedildi", "uyari"],
  };

  // Her ekranda görünen bantların metinleri (docs/19 §3.1, O10).
  // Kurucu hesabıyla girişte her ekranda çıkan bant kaldırıldı (5.12.2026): gezinirken
  // önüne çıkmasın. Kurucunun hesabı Hesabım'da yine bu metinle anlatılır.
  const KURUCU_HESABIM =
    "Kurucu hesabının şifresi buradan değiştirilmez; değişmesi gerekirse sistem " +
    "yöneticinize başvurun.";
  const ONIZLEME_BANT = "ÖNİZLEME · fabrikaya komut ve hesap değişikliği gönderilmez.";
  const SIFRE_BANT =
    "Şifreniz yöneticiniz tarafından verildi. Sistem ekranından kendi şifrenizi " +
    "belirleyene kadar komut ve hesap işlemi yapamazsınız.";
  const KAMERA_DURUMLARI = {
    online: ["Canlı", "basari"],
    connecting: ["Bağlanıyor", "uyari"],
    offline: ["Bağlantı yok", "tehlike"],
    pasif: ["Pasif", ""],
  };
  const ONEM_ROZETI = { critical: "kritik", high: "tehlike", medium: "uyari", low: "" };
  const ONEM_KUTUSU = { critical: "gul", high: "gul", medium: "bal", low: "" };
  const KAMERA_KUTUSU = { online: "yesil", connecting: "bal", offline: "gul", pasif: "" };
  const OLAY_DURUMU = {
    new: ["Bekliyor", "mor"],
    reviewed: ["Doğru alarm", ""],
    false_alarm: ["Yanlış alarm", ""],
  };
  const BAS_RENKLERI = ["", "yesil", "bal", "gul", "gri"];

  const $ = (id) => document.getElementById(id);
  // Yalnız /demo adresinde dolu (demo.js): resimler sunucudan değil tarayıcıda çizilir
  const DEMO = window.panoDemo || null;
  let sonVeri = null;
  let saatFarkiMs = 0; // sunucu saati - bu cihazın saati
  let istekSuruyor = false;
  let sonDuyuru = "";
  let siteSurumu = null; // bu sayfanın ilk gördüğü site sürümü (surumuDenetle)
  let kameraSuzgeci = "hepsi";
  let olayTuru = "hepsi";
  let yalnizBekleyen = false;
  let grafikDonemi = "bugun";
  let aktifGorunum = "genel";
  let sonEtkilesim = Date.now();
  let seciliMesaj = null;
  let seciliKanal = null; // "" = Tüm fabrika, "3" = kanal kimliği
  let mudahaleImzasi = "";
  let bekleyenKomutlar = []; // gönderildi, sunucudan henüz okunmadı
  const kareKutulari = new Map(); // kamera anahtarı -> anlık görüntü kutusu
  const fotoHatalari = new Map(); // olay kimliği -> fotoğrafın gelmediği an
  const fotoKucukleri = new Map(); // olay kimliği -> küçük fotoğraf (tazelemede yeniden inmesin)
  let acikKare = null; // büyütülmüş anlık görüntünün kamerası (canlı yenilenir)
  let oturum = null; // {ad, rol, rol_adi, kurucu, sifre_degismeli, iki_adim?} - /api/durum'dan
  let oturumDustu = false; // pano açıkken oturum düştü: giriş ekranı bunu söyler
  let ikiAdimKurulum = null; // {ad, sir, uri}: iki adımın kurulumu sürüyor (yalnız bu sekmede)
  let ikiAdimAsamasi = null; // null | "sifre" (açmak için şifre) | "kapat"
  // Uzak masaüstünün tek seferlik bilgisi {komut_id, kimlik, sifre, bitis} (G77): YALNIZ
  // bu değişkende ve kutunun metninde durur; tarayıcı deposuna, adrese, günlüğe
  // yazılmaz. "Kutuyu kapat", oturumun kapanması ve bitiş onu siler.
  let uzakBilgi = null;
  let onizleme = false; // önizleme yayını mı
  let hesapVerisi = null; // GET /api/hesap (kullanıcılar + işlem kaydı)
  let hesapIstekSuruyor = false;
  let kullaniciBolumu = "hesaplar";
  let acikHesap = null; // işlem paneli açık hesabın adı
  let acikIslem = null; // açık paneldeki iş: rol | sifre | durum | iki_adim | sil
  const inceleKutulari = new Map(); // olay kimliği -> inceleme denetimi (tazelemede korunur)
  const inceleDurum = new Map(); // olay kimliği -> gönderildiği an (ms)
  const inceleGecti = new Set(); // sonucu 3 dakikada gelmeyen olay kimlikleri
  const saklaKutulari = new Map(); // olay kimliği -> kalıcı saklama denetimi (tazelemede onay silinmez)
  const saklaDurum = new Map(); // olay kimliği -> kalıcı saklamaya gönderildiği an (ms)
  let arsivAcik = false; // Olaylar > Arşiv (son 90 gün; sunucudan sayfa sayfa)
  let arsivVerisi = null; // GET /api/durum?arsiv=1 cevabının "arsiv" bloğu (ilk sayfa)
  // Kaydırarak yükleme: sonraki sayfanın imleci, gösterilen olaylar, gün sayıları
  const arsivDevam = { imlec: null, bitti: false, yukleniyor: false, hata: "", anahtarlar: new Set(), gunler: {} };
  let arsivSirasi = 0; // eski cevap yenisinin üstüne yazılmasın
  let arsivZamanlayici = null; // aramada yazarken bekleme
  // hafta: e-postadaki bağlantının haftası ("YYYY-AA-GG", o günden 7 gün); dönemin yerine
  const arsivSuzgeci = { donem: "7", hafta: "", tip: "", yer: "", durum: "", ara: "", sayfa: 1 };
  let inceleme = null; // inceleme modu: {liste: [olay], sira, kararlar: Map(id -> karar)}
  let bildirimTaslak = false; // Sistem > Bildirimler'de kaydedilmemiş değişiklik var
  const bildirimler = []; // [{id, bitti: ms | 0, uzerinde}] - en yenisi sonda

  // ----------------------------------------------------------- yardımcılar

  function el(etiket, sinif, metin) {
    const oge = document.createElement(etiket);
    if (sinif) oge.className = sinif;
    if (metin !== undefined && metin !== null) oge.textContent = metin;
    return oge;
  }

  // Yer metni ("Kamera · Bölüm") dar sütunda parça parça kayar: satır "·"
  // ile başlamaz, kamera adı ("Üretim Hattı 1") ortadan bölünmez. Parçalar
  // satır içi kutudur (.yer-parcasi); sütundan uzun parça yine içinde kayar.
  function yerOgesi(sinif, metin) {
    const oge = el("span", sinif);
    const parcalar = String(metin).split(" · ");
    parcalar.forEach(function (parca, i) {
      if (i) oge.appendChild(document.createTextNode(" "));
      oge.appendChild(el("span", "yer-parcasi", i < parcalar.length - 1 ? parca + " ·" : parca));
    });
    return oge;
  }

  function simge(ad, sinif) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "simge" + (sinif ? " " + sinif : ""));
    svg.setAttribute("aria-hidden", "true");
    const kullan = document.createElementNS("http://www.w3.org/2000/svg", "use");
    kullan.setAttribute("href", "#" + ad);
    svg.appendChild(kullan);
    return svg;
  }

  function rozet(metin, sinif, noktali, nabiz) {
    const oge = el("span", "rozet" + (sinif ? " " + sinif : ""));
    if (noktali) oge.appendChild(el("span", "nokta" + (nabiz ? " nabiz" : "")));
    oge.appendChild(document.createTextNode(metin));
    return oge;
  }

  function ikonKutu(ad, ton) {
    const kutu = el("span", "ikon-kutu" + (ton ? " " + ton : ""));
    kutu.appendChild(simge(ad));
    return kutu;
  }

  function temizle(oge) {
    while (oge.firstChild) oge.removeChild(oge.firstChild);
  }

  /* Tek seçimli dilimler (WAI-ARIA): süzgeç ve dönem seçimleri radyo grubu
     (role="radio", aria-checked), Kullanıcılar bölümleri sekme listesi
     (role="tab", aria-selected). Grupta yalnız seçili olan Tab ile odaklanır;
     oklar, Home ve End seçimi kaydırır (tıklamayla aynı yol). */
  function secimiIsaretle(dugme, secili) {
    dugme.setAttribute(dugme.getAttribute("role") === "tab" ? "aria-selected" : "aria-checked", String(secili));
    dugme.tabIndex = secili ? 0 : -1;
  }

  function secimOklari(olay) {
    const sekme = this.getAttribute("role") === "tablist";
    const adim = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: sekme ? 0 : 1, ArrowUp: sekme ? 0 : -1, Home: "ilk", End: "son" }[olay.key];
    if (!adim || olay.altKey || olay.ctrlKey || olay.metaKey) return;
    const dugmeler = [...this.querySelectorAll('[role="radio"], [role="tab"]')].filter((d) => !d.hidden && !d.disabled);
    const sira = dugmeler.indexOf(document.activeElement);
    if (sira < 0) return;
    olay.preventDefault();
    const yeni = adim === "ilk" ? 0 : adim === "son" ? dugmeler.length - 1 : (sira + adim + dugmeler.length) % dugmeler.length;
    dugmeler[yeni].focus();
    if (yeni !== sira) dugmeler[yeni].click();
  }
  for (const grup of document.querySelectorAll('[role="radiogroup"], [role="tablist"]')) {
    grup.addEventListener("keydown", secimOklari);
  }

  function darEkran() {
    return window.matchMedia(DAR_EKRAN).matches;
  }

  function sayiMetni(n) {
    return new Intl.NumberFormat("tr-TR").format(n || 0);
  }

  function ondalik(n) {
    return n === null || n === undefined
      ? "-"
      : new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(n);
  }

  function simdiMs() {
    return Date.now() + saatFarkiMs;
  }

  function sureMetni(saniye) {
    const sn = Math.max(0, Math.round(saniye));
    if (sn < 60) return sn + " saniye";
    if (sn < 3600) return Math.floor(sn / 60) + " dakika";
    if (sn < 86400) return Math.floor(sn / 3600) + " saat";
    return Math.floor(sn / 86400) + " gün";
  }

  /* Hapta ve kutularda: "35 sn", "4 dk", "2 sa", "3 gün" */
  function kisaSure(saniye) {
    const sn = Math.max(0, Math.round(saniye));
    if (sn < 60) return sn + " sn";
    if (sn < 3600) return Math.floor(sn / 60) + " dk";
    if (sn < 86400) return Math.floor(sn / 3600) + " sa";
    return Math.floor(sn / 86400) + " gün";
  }

  /* "4 dakikadır", "30 saniyedir", "2 saattir", "3 gündür" */
  function sureDir(saniye) {
    const metin = sureMetni(saniye);
    const ek = { saniye: "dir", dakika: "dır", saat: "tir", "gün": "dür" }[metin.split(" ")[1]];
    return metin + ek;
  }

  function saatMetni(iso) {
    if (!iso) return "";
    return new Date(iso).toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: SAAT_DILIMI,
    });
  }

  /* Saatin bulunma eki: "14:20'de", "14:30'da", "15:00'te". Ek, sayının
     okunuşundaki son kelimeye göre seçilir (yirmi -> de, otuz -> da). */
  function saatteMetni(saat) {
    const [s, d] = saat.split(":").map(Number);
    const sayi = d ? d : s;
    const birler = { 1: "de", 2: "de", 3: "te", 4: "te", 5: "te", 6: "da", 7: "de", 8: "de", 9: "da" };
    const onlar = { 0: "da", 1: "da", 2: "de", 3: "da", 4: "ta", 5: "de" };
    const ek = sayi % 10 ? birler[sayi % 10] : onlar[Math.floor(sayi / 10)];
    return saat + "'" + ek;
  }

  function gunMetni(iso) {
    return new Date(iso).toLocaleDateString("tr-TR", { timeZone: SAAT_DILIMI });
  }

  /* "bugün" boş, "dün", ya da "21.10" (gunMetni "21.10.2026" verir) */
  function gunEtiketi(iso) {
    const bugun = gunMetni(new Date(simdiMs()).toISOString());
    const dun = gunMetni(new Date(simdiMs() - 86400000).toISOString());
    const gun = gunMetni(iso);
    if (gun === bugun) return "";
    return gun === dun ? "dün" : gun.slice(0, 5);
  }

  function tarihSaatMetni(iso) {
    if (!iso) return "";
    const gun = gunEtiketi(iso);
    return gun ? gun + " " + saatMetni(iso) : saatMetni(iso);
  }

  /* Saat; bugünden eskiyse önünde gün ("dün 11:45"). `yalnizSaat`: gün
     zaten grubun başlığında yazıyor (Olaylar). */
  function zamanOgesi(iso, yalnizSaat) {
    const zaman = el("time");
    if (!iso) {
      zaman.textContent = "-";
      return zaman;
    }
    zaman.dateTime = iso;
    zaman.textContent = yalnizSaat ? saatMetni(iso) : tarihSaatMetni(iso);
    return zaman;
  }

  function basHarfler(ad) {
    return String(ad || "?").slice(0, 2).toLocaleUpperCase("tr-TR");
  }

  function buyukBasla(metin) {
    return metin ? metin.charAt(0).toLocaleUpperCase("tr-TR") + metin.slice(1) : "";
  }

  /* Sayılar raporun gününe aittir. Son rapor bugünden değilse (program dün
     kapandı, internet gece gitti) "Bugün" ve "dün" yanlış olur: sunucu raporun
     Türkiye gününü (rapor_gunu) ve bugüne ait mi (bugun_gecerli) söyler. Eski
     sunucu bu alanları göndermez: o zaman bugün sayılır. Döner: raporun günü
     (Date, o günün öğleni) ya da rapor bugünse null. */
  function eskiRaporGunu() {
    const v = sonVeri;
    if (!v || v.bugun_gecerli !== false || typeof v.rapor_gunu !== "string") return null;
    const p = v.rapor_gunu.split("-").map(Number);
    if (p.length !== 3 || p.some(isNaN)) return null;
    return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12));
  }

  function raporGunuEtiketi(gun) {
    return gun ? buyukBasla(gun.toLocaleDateString("tr-TR", { weekday: "long", timeZone: "UTC" })) : "Bugün";
  }

  function gecikmeSn(veri) {
    if (!veri.son_rapor) return null;
    return (simdiMs() - Date.parse(veri.son_rapor)) / 1000;
  }

  /* Sunucunun söylediği bağlantı durumu, aradan geçen süreyle yeniden
     sınanır: site o arada ulaşılamaz olsa da pano kırmızıya döner. */
  function baglantiDurumu(veri) {
    if (veri.baglanti !== "canli") return veri.baglanti;
    const aralik = (veri.rapor && veri.rapor.aralik_sn) || 30;
    return gecikmeSn(veri) > aralik * GECIKME_KATSAYISI + 5 ? "yok" : "canli";
  }

  function canliMi() {
    return !!(sonVeri && sonVeri.rapor && baglantiDurumu(sonVeri) === "canli");
  }

  function duyur(metin) {
    if (metin === sonDuyuru) return;
    sonDuyuru = metin;
    $("duyuru").textContent = metin;
  }

  /* Metni yalnız değişince yazar: ekran okuyucu canlı bölgedeki aynı metni her
     tazelemede yeniden okumaz (denetim 08.11.2026). */
  function yaz(kutu, metin) {
    if (kutu.textContent !== metin) kutu.textContent = metin;
  }

  /* Liste yeniden çizilirken odak ve açık <details> kaybolmasın. Odaktaki öğe
     aynı öğe olarak yeni yerine taşındıysa ona, yerine yenisi geldiyse aynı
     data-odak anahtarını taşıyana geri verilir; data-odak taşıyan açık
     <details> açık kalır. Eskiden her tazelemede odak <body>'ye düşüyor,
     "Teşhis metnini göster" kendiliğinden kapanıyordu (denetim 08.11.2026). */
  function odagiKoru(kap, ciz) {
    const once = document.activeElement;
    const icinde = !!once && once !== document.body && kap.contains(once);
    const anahtar = icinde && once.dataset ? once.dataset.odak || "" : "";
    const aciklar = Array.from(kap.querySelectorAll("details[open][data-odak]"), (d) => d.dataset.odak);
    ciz();
    for (const a of aciklar) {
      const d = kap.querySelector('details[data-odak="' + CSS.escape(a) + '"]');
      if (d) d.open = true;
    }
    if (!icinde || document.activeElement === once) return;
    let hedef = once.isConnected && kap.contains(once) ? once : null;
    if (!hedef && anahtar) hedef = kap.querySelector('[data-odak="' + CSS.escape(anahtar) + '"]');
    if (hedef) hedef.focus({ preventScroll: true });
  }

  function fabrikaAdresi(veri) {
    const adres = veri && veri.fabrika_adresi;
    return adres && /^https?:\/\//.test(adres) ? adres : "";
  }

  /* Hap: "basari" | "tehlike" | "uyari" | "" sınıfı ve metni */
  function hapCiz(kimlik, metinKimlik, sinif, metin) {
    const hap = $(kimlik);
    hap.className = "hap" + (hap.classList.contains("kucuk") ? " kucuk" : "") + (sinif ? " " + sinif : "");
    yaz($(metinKimlik), metin);
  }

  /* Çift dokunuş: ilk dokunuş sorar (düğme turuncu, altında 4 sn geri sayım),
     ikincisi gönderir. Soru 4 saniye sonra kendiliğinden kalkar. */
  function ciftDokunus(dugme, soru, kap) {
    if (dugme.classList.contains("onayla")) {
      onayiKaldir(dugme);
      return true;
    }
    for (const diger of document.querySelectorAll(".dugme.onayla")) onayiKaldir(diger);
    dugme.classList.add("onayla");
    dugme.dataset.etiket = dugme.dataset.etiket || dugme.lastChild.textContent;
    dugme.lastChild.textContent = soru;
    const cizgi = el("span", "geri-sayim");
    cizgi.setAttribute("aria-hidden", "true");
    (kap || dugme.parentNode).appendChild(cizgi);
    dugme._cizgi = cizgi;
    dugme._zaman = setTimeout(function () {
      onayiKaldir(dugme);
    }, CIFT_DOKUNUS_MS);
    return false;
  }

  function onayiKaldir(dugme) {
    clearTimeout(dugme._zaman);
    dugme.classList.remove("onayla");
    if (dugme.dataset.etiket) dugme.lastChild.textContent = dugme.dataset.etiket;
    if (dugme._cizgi) dugme._cizgi.remove();
    dugme._cizgi = null;
  }

  // ------------------------------------------------------------- ekranlar

  function tekEkranGoster(ad) {
    // Çıkış ve oturum düşmesi giriş ekranını buradan açar: yarım kalan iki adım
    // kurulumunun anahtarı unutulur, aynı sekmede giren başka kişi görmez.
    if (ad === "giris") ikiAdimKurulumuUnut();
    $("kabuk").hidden = true;
    $("tek-ekran").hidden = false;
    for (const kimlik of ["yukleniyor", "kurulum", "giris"]) $(kimlik).hidden = kimlik !== ad;
  }

  /* Açılış ekranı ya yükleniyor (LED işaret yanar) ya da siteye ulaşılamadığını
     söyler (işaret söner, çubuk gizlenir). */
  function yuklemeDurumu(yukleniyor) {
    const bolum = $("yukleniyor");
    bolum.setAttribute("aria-busy", yukleniyor ? "true" : "false");
    if (yukleniyor) delete bolum.dataset.durum;
    else bolum.dataset.durum = "ulasilamiyor";
  }

  function ikiAdimKurulumuUnut() {
    ikiAdimKurulum = null;
    for (const kimlik of ["iki-adim-sir", "iki-adim-uri"]) $(kimlik).textContent = "";
  }

  /* Oturum düştü (401): giriş ekranı açılır, pano açıktıysa "süresi doldu" der. */
  function oturumuKapat() {
    // Oturum kullanılırken düştüyse sayfa yeniden yüklenir: önceki kullanıcının
    // gizli sayfada kalan verisi (kullanıcı listesi, işlem kaydı, teşhis metni,
    // bildirimler) aynı sekmede giren sonraki kişiye kalmasın (denetim 08.11.2026).
    // "Oturumunuzun süresi doldu" bandı yüklemeden sonra bu işaretle gösterilir.
    if (sonVeri) {
      try {
        sessionStorage.setItem(OTURUM_DUSTU_ISARETI, "1");
      } catch (hata) {
        /* özel pencere: bant çıkmaz, giriş yine açılır */
      }
      location.reload();
      return;
    }
    let isaretli = false;
    try {
      isaretli = sessionStorage.getItem(OTURUM_DUSTU_ISARETI) === "1";
      sessionStorage.removeItem(OTURUM_DUSTU_ISARETI);
    } catch (hata) {
      /* özel pencere */
    }
    oturumDustu = isaretli;
    sonVeri = null;
    oturum = null;
    hesapVerisi = null;
    bildirimFormunuTemizle();
    tekEkranGoster("giris");
    girisAdiminaDon();
    $("oturum-bandi").hidden = !oturumDustu;
  }

  function panoyuGoster() {
    $("tek-ekran").hidden = true;
    $("kabuk").hidden = false;
  }

  function siteUyarisi(metin) {
    const kutu = $("site-uyarisi");
    // Önce görünür olur, sonra yazılır: role=alert yeni metni bir kez okur
    kutu.hidden = !metin;
    yaz(kutu, metin);
  }

  // ------------------------------------------------------- rol ve bantlar

  function rolu() {
    return oturum ? oturum.rol : "izleyici";
  }

  /* Bu oturumun yetkisi var mı (api/_pano.py Oturum.yetkili'nin aynısı).
     Oturum daha bilinmiyorsa (ilk yükleme) yetki yoktur: ekran boş açılır,
     /api/durum gelince dolar. */
  function yetkili(yetki) {
    return !!(oturum && Array.isArray(oturum.yetkiler) && oturum.yetkiler.includes(yetki));
  }

  /* Olayı Doğru alarm / Yanlış alarm işaretleyebilir mi (eski operatorMu) */
  function inceleyebilir() {
    return yetkili("komut.olay_incele");
  }

  /* Menüdeki ve sekme çubuğundaki FABRİKA bağlantılarını role göre gösterir;
     yetkisi olmayan görünümden çıkar (docs/19 §1). */
  function rolUygula() {
    // Yalnız gezinme öğelerini (menü + sekme) gizle; görünüm kutularını
    // gorunumuUygula yönetir (data-gorunum görünüm div'inde de var). Hangi
    // öğenin gizleneceği GORUNUM_YETKISI'nden okunur: elle sayılan seçici listesi
    // yok, yeni bir ekran tabloya girince kendiliğinden doğru gizlenir.
    // (Yönetim, Kullanıcılar ve Tesisler'in telefon sekmesi yoktur; seçici boş
    // döner. Müdahale'nin hem kenar menüsü hem sekmesi vardır.)
    for (const ad of Object.keys(GORUNUM_YETKISI)) {
      const acik = yetkili(GORUNUM_YETKISI[ad]);
      for (const oge of document.querySelectorAll(
        '.menu-ogesi[data-gorunum="' + ad + '"], .sekme[data-gorunum="' + ad + '"]'
      )) {
        oge.hidden = !acik;
      }
    }
    $("fabrika-grubu").hidden = !yetkili("ekran.mudahale");
    $("fabrika-yonetim-karti").hidden = !yetkili("ekran.yonetim");
    // Yetkisiz görünümdeysek (ör. rol düşürüldü) genel bakışa dön
    if (!gorunumYetkili(aktifGorunum) && location.hash.replace("#", "") !== "genel") {
      location.hash = "genel";
    }
  }

  function bantlariCiz() {
    const onizlemeBant = $("onizleme-bandi");
    onizlemeBant.hidden = !onizleme;
    if (onizleme) yaz(onizlemeBant, ONIZLEME_BANT);
    const degismeli = !!(oturum && oturum.sifre_degismeli);
    $("sifre-bandi").hidden = !degismeli;
    if (degismeli) yaz($("sifre-bandi"), SIFRE_BANT);
  }

  // -------------------------------------------------------------- hesabım

  /* Kullanıcı adı dar ekranda harf ortasından değil noktadan bölünsün
     ("fabrika." / "muduru"): ayraçtan sonra <wbr> (metin yine textContent).
     Düzenli ifadede geriye bakış (lookbehind) yok: Safari 16.4'ten eskisi onu
     ayrıştıramaz ve bütün pano.js çalışmazdı. */
  function adYaz(oge, ad) {
    if (oge.textContent === ad) return;
    temizle(oge);
    const parcalar = [""];
    for (const harf of ad) {
      parcalar[parcalar.length - 1] += harf;
      if ("._-".includes(harf)) parcalar.push("");
    }
    parcalar.forEach(function (parca, i) {
      if (!parca) return;
      if (i) oge.appendChild(document.createElement("wbr"));
      oge.appendChild(document.createTextNode(parca));
    });
  }

  function hesabimCiz() {
    if (!oturum) return;
    const rolAdi = oturum.rol_adi || ROL_ADLARI[oturum.rol] || "";
    adYaz($("hesabim-ad"), oturum.ad);
    $("hesabim-rol").textContent = rolAdi;
    $("hesabim-bas").textContent = basHarfler(oturum.ad);
    // Rayda ad en çok iki satır, noktadan bölünür; sığmazsa tam ad üstüne
    // gelince okunur. İpucu adın kendisinde: bağda olsa ekran okuyucu adı bir
    // de açıklama diye okurdu (tam ad bağın erişilebilir adında)
    adYaz($("kenar-ad"), oturum.ad);
    $("kenar-ad").title = oturum.ad + (rolAdi ? " (" + rolAdi + ")" : "");
    $("kenar-rol").textContent = rolAdi;
    $("kenar-bas").textContent = basHarfler(oturum.ad);
    // Bağ Sistem ekranını açar: ekran okuyucu yalnız kullanıcı adını duymasın
    document.querySelector(".kenar .hesap-bagi").setAttribute(
      "aria-label",
      oturum.ad + (rolAdi ? ", " + rolAdi : "") + ": Sistem ve hesabınız"
    );
    $("ust-bas").textContent = basHarfler(oturum.ad);
    const kurucu = oturum.kurucu;
    $("sifre-ac").hidden = kurucu || !$("hesabim-formu").hidden;
    if (kurucu) $("hesabim-formu").hidden = true;
    $("hesabim-kurucu").hidden = !kurucu;
    if (kurucu) $("hesabim-kurucu").textContent = KURUCU_HESABIM;
    // Diğer cihazlar: kurucunun oturum sürümü yoktur (PANO_SIFRESI değişince
    // bütün oturumları düşer; KURUCU_HESABIM bunu söyler)
    $("cihazlar-karti").hidden = kurucu;
    if (kurucu) $("cihazlar-formu").hidden = true;
    $("cihazlar-ac").hidden = kurucu || !$("cihazlar-formu").hidden;
    const son = oturum.son_giris;
    $("son-giris").hidden = !son;
    if (son) yaz($("son-giris"), "Hesabınıza son giriş: " + (gunEtiketi(son) ? "" : "bugün ") + tarihSaatMetni(son));
    ikiAdimCiz();
    bildirimAyariniCiz();
  }

  $("sifre-ac").addEventListener("click", function () {
    $("hesabim-sonuc").hidden = true;
    $("hesabim-hatasi").textContent = "";
    $("hesabim-formu").hidden = false;
    this.hidden = true;
    $("eski-sifre").focus();
  });

  $("sifre-vazgec").addEventListener("click", function () {
    $("hesabim-formu").hidden = true;
    $("eski-sifre").value = "";
    $("yeni-sifre").value = "";
    $("sifre-ac").hidden = false;
    $("sifre-ac").focus();
  });

  // ------------------------------------------------------ diğer cihazlar

  const CIHAZLAR_SONUC = "Diğer cihazlardaki oturumlarınız kapatıldı; bu cihaz açık kalır.";

  /* Kendi hesabının öbür bütün oturumlarını kapatır (Kod maddesi 7): şifreyle
     onaylanır; sunucu bu cihaza yeni çerez verir, sayfa yenilenmeden sürer. */
  $("cihazlar-ac").addEventListener("click", function () {
    $("cihazlar-sonuc").hidden = true;
    $("cihazlar-hatasi").textContent = "";
    $("cihazlar-formu").hidden = false;
    this.hidden = true;
    $("cihazlar-sifre").focus();
  });

  $("cihazlar-vazgec").addEventListener("click", function () {
    $("cihazlar-formu").hidden = true;
    $("cihazlar-sifre").value = "";
    $("cihazlar-hatasi").textContent = "";
    $("cihazlar-ac").hidden = false;
    $("cihazlar-ac").focus();
  });

  $("cihazlar-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    $("cihazlar-hatasi").textContent = "";
    const sifre = $("cihazlar-sifre").value;
    if (!sifre) $("cihazlar-sifre").setAttribute("aria-invalid", "true");
    else $("cihazlar-sifre").removeAttribute("aria-invalid");
    if (!sifre) {
      $("cihazlar-hatasi").textContent = "Onaylamak için şu anki şifrenizi yazın.";
      $("cihazlar-sifre").focus();
      return;
    }
    const dugme = $("cihazlar-dugmesi");
    dugme.disabled = true;
    try {
      await hesapIslem({ eylem: "diger_cihazlardan_cik", sifre: sifre });
      $("cihazlar-sifre").value = "";
      $("cihazlar-formu").hidden = true;
      $("cihazlar-ac").hidden = false;
      $("cihazlar-sonuc").textContent = CIHAZLAR_SONUC;
      $("cihazlar-sonuc").hidden = false;
      $("cihazlar-ac").focus(); // form gizlendi: odak <body>'ye düşmesin
      duyur(CIHAZLAR_SONUC);
    } catch (hata) {
      $("cihazlar-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
    }
  });

  // ------------------------------------------------------- bildirimler

  /* Sistem > Bildirimler: kişinin kendi adresi ve iki anahtarı (sunucuda hesap
     kaydında; /api/durum oturum.bildirim'de döner, ek istek yok). Kutular
     yazılırken tazeleme onlara dokunmaz; Kaydet'ten sonra sunucunun hâli
     çizilir. Kurucunun kaydı olmadığı için yalnız kısa bir not görür. */
  const EPOSTA_DESENI = /^[^@\s,;<>"']+@[^@\s,;<>"']+\.[^@\s,;<>"']+$/;
  const KURUCU_BILDIRIM =
    "Kurucu hesabında bildirim ayarı tutulmaz. Bildirim almak için Kullanıcılar ekranından " +
    "kendinize ayrı bir hesap açın.";
  const BILDIRIM_ADLARI = { sistem: "sistem uyarıları", haftalik: "haftalık özet" };

  function bildirimAyari() {
    return (oturum && oturum.bildirim) || null;
  }

  function bildirimAyariniCiz() {
    if (!oturum) return;
    const kurucu = !!oturum.kurucu;
    $("bildirim-ayari-formu").hidden = kurucu;
    $("bildirim-kurucu").hidden = !kurucu;
    if (kurucu) yaz($("bildirim-kurucu"), KURUCU_BILDIRIM);
    const ayar = bildirimAyari();
    const acik = !!ayar && (ayar.sistem || ayar.haftalik);
    const durum = $("bildirim-ayari-durumu");
    const imza = kurucu ? "" : acik ? "acik" : "kapali";
    if (durum.dataset.imza !== imza) {
      durum.dataset.imza = imza;
      temizle(durum);
      if (imza) durum.appendChild(acik ? rozet("Açık", "basari") : rozet("Kapalı", ""));
    }
    if (kurucu || bildirimTaslak) return;
    const adres = ayar ? ayar.eposta : "";
    if ($("bildirim-adresi").value !== adres) $("bildirim-adresi").value = adres;
    $("bildirim-sistem").checked = !!(ayar && ayar.sistem);
    $("bildirim-haftalik").checked = !!(ayar && ayar.haftalik);
  }

  function bildirimFormunuTemizle() {
    bildirimTaslak = false;
    $("bildirim-adresi").value = "";
    $("bildirim-adresi").removeAttribute("aria-invalid");
    $("bildirim-sistem").checked = false;
    $("bildirim-haftalik").checked = false;
    $("bildirim-ayari-hatasi").textContent = "";
    $("bildirim-ayari-sonuc").hidden = true;
  }

  function bildirimDegisti() {
    bildirimTaslak = true;
    $("bildirim-ayari-sonuc").hidden = true;
    $("bildirim-ayari-hatasi").textContent = "";
    $("bildirim-adresi").removeAttribute("aria-invalid");
  }
  $("bildirim-adresi").addEventListener("input", bildirimDegisti);
  $("bildirim-sistem").addEventListener("change", bildirimDegisti);
  $("bildirim-haftalik").addEventListener("change", bildirimDegisti);

  function bildirimSonucu(metin) {
    $("bildirim-ayari-sonuc").textContent = metin;
    $("bildirim-ayari-sonuc").hidden = false;
    duyur(metin);
  }

  $("bildirim-ayari-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    const hata = $("bildirim-ayari-hatasi");
    hata.textContent = "";
    $("bildirim-ayari-sonuc").hidden = true;
    const eposta = $("bildirim-adresi").value.trim();
    const sistem = $("bildirim-sistem").checked;
    const haftalik = $("bildirim-haftalik").checked;
    let sorun = "";
    if (eposta && (eposta.length > 254 || !EPOSTA_DESENI.test(eposta))) {
      sorun = "Geçerli bir e-posta adresi yazın (ör. ad@firma.com).";
    } else if (!eposta && (sistem || haftalik)) {
      sorun = "Bildirim almak için e-posta adresinizi yazın.";
    }
    if (sorun) {
      $("bildirim-adresi").setAttribute("aria-invalid", "true");
      hata.textContent = sorun;
      $("bildirim-adresi").focus();
      return;
    }
    const dugme = $("bildirim-kaydet");
    dugme.disabled = true;
    try {
      const veri = await hesapIslem({ eylem: "bildirim_ayarla", eposta: eposta, sistem: sistem, haftalik: haftalik });
      bildirimTaslak = false;
      if (oturum) {
        if (veri.bildirim) oturum.bildirim = veri.bildirim;
        else delete oturum.bildirim;
      }
      bildirimAyariniCiz();
      const b = veri.bildirim;
      const acik = b ? ["sistem", "haftalik"].filter((tur) => b[tur]).map((tur) => BILDIRIM_ADLARI[tur]) : [];
      bildirimSonucu(
        acik.length
          ? "Kaydedildi: " + acik.join(" ve ") + " " + b.eposta + " adresine gelir."
          : "Kaydedildi: size bildirim e-postası gelmez."
      );
    } catch (e) {
      hata.textContent = e.message;
    } finally {
      dugme.disabled = false;
    }
  });

  /* Kendime deneme gönder: deneme KAYITLI adrese gider (sunucu oturumdan okur);
     saatte 5, Kurulum denetimindeki denemeyle aynı sayaç. */
  $("bildirim-dene").addEventListener("click", async function () {
    const hata = $("bildirim-ayari-hatasi");
    hata.textContent = "";
    $("bildirim-ayari-sonuc").hidden = true;
    const ayar = bildirimAyari();
    if (bildirimTaslak || !ayar) {
      hata.textContent = bildirimTaslak
        ? "Önce Kaydet'e basın: deneme kayıtlı adrese gider."
        : "Önce e-posta adresinizi yazıp kaydedin.";
      return;
    }
    const dugme = $("bildirim-dene");
    dugme.disabled = true;
    try {
      const veri = await hesapIslem({ eylem: "bildirim_dene" });
      bildirimSonucu(
        "Deneme e-postası " +
          ayar.eposta +
          " adresine gönderildi. Gelmezse istenmeyen e-posta klasörüne bakın."
      );
    } catch (e) {
      hata.textContent = e.message;
    } finally {
      dugme.disabled = false;
    }
  });

  // ------------------------------------------------- iki adımlı doğrulama

  const IKI_ADIM_KURTARMA =
    "Telefonunuzu kaybederseniz yöneticiniz Kullanıcılar ekranından iki adımı sıfırlar; " +
    "sonra yalnız şifrenizle girer, isterseniz yeniden açarsınız.";
  const IKI_ADIM_KURTARMA_KURUCU =
    "Kurucu hesabında telefon kaybolursa sistem yöneticinize başvurun; kurucu şifresi " +
    "yenilenince iki adımlı doğrulama kendiliğinden kapanır.";

  /* Durum (açık / kapalı), kurulum ya da kapatma formu. Sır yalnız kurulum
     sürerken ve yalnız textContent ile yazılır; tazelemede kutular korunur. */
  function ikiAdimCiz() {
    if (!oturum) return;
    const acik = oturum.iki_adim === true;
    // Anahtar yalnız kurulumu başlatan hesaba çizilir
    if (acik || (ikiAdimKurulum && ikiAdimKurulum.ad !== oturum.ad)) ikiAdimKurulumuUnut();
    if (acik && ikiAdimAsamasi === "sifre") ikiAdimAsamasi = null;
    if (!acik && ikiAdimAsamasi === "kapat") ikiAdimAsamasi = null;
    const durum = $("iki-adim-durumu");
    temizle(durum);
    durum.appendChild(acik ? rozet("Açık", "basari") : rozet("Kapalı", ""));
    const kurulum = !acik && !!ikiAdimKurulum;
    $("iki-adim-ac-formu").hidden = acik || kurulum || ikiAdimAsamasi !== "sifre";
    $("iki-adim-kurulum").hidden = !kurulum;
    $("iki-adim-kapat-formu").hidden = !acik || ikiAdimAsamasi !== "kapat";
    $("iki-adim-baslat").hidden = acik || kurulum || ikiAdimAsamasi === "sifre";
    $("iki-adim-kapat-ac").hidden = !acik || ikiAdimAsamasi === "kapat";
    const sir = ikiAdimKurulum ? ikiAdimKurulum.sir : "";
    if ($("iki-adim-sir").textContent !== sir) {
      $("iki-adim-sir").textContent = sir;
      $("iki-adim-uri").textContent = ikiAdimKurulum ? ikiAdimKurulum.uri : "";
      kopyaDugmesiniSifirla($("iki-adim-sir-kopyala"));
      kopyaDugmesiniSifirla($("iki-adim-uri-kopyala"));
    }
    $("iki-adim-notu").textContent = oturum.kurucu ? IKI_ADIM_KURTARMA_KURUCU : IKI_ADIM_KURTARMA;
    $("iki-adim-notu").hidden = !acik && !kurulum;
  }

  function kodMetni(deger) {
    return String(deger || "").replace(/\s+/g, "");
  }

  function kopyaDugmesiniSifirla(dugme) {
    dugme.querySelector("use").setAttribute("href", "#i-kopyala");
    dugme.lastChild.textContent = "Kopyala";
  }

  async function metniKopyala(kimlik, dugme) {
    try {
      await navigator.clipboard.writeText($(kimlik).textContent);
      dugme.querySelector("use").setAttribute("href", "#i-onay");
      dugme.lastChild.textContent = "Kopyalandı";
      setTimeout(function () {
        kopyaDugmesiniSifirla(dugme);
      }, 2000);
    } catch (hata) {
      // Pano izni yoksa metni seçili bırak: kullanıcı kendisi kopyalar
      const secim = window.getSelection();
      const aralik = document.createRange();
      aralik.selectNodeContents($(kimlik));
      secim.removeAllRanges();
      secim.addRange(aralik);
      dugme.lastChild.textContent = "Seçildi, kopyalayın";
    }
  }

  $("iki-adim-sir-kopyala").addEventListener("click", function () {
    metniKopyala("iki-adim-sir", this);
  });
  $("iki-adim-uri-kopyala").addEventListener("click", function () {
    metniKopyala("iki-adim-uri", this);
  });

  $("iki-adim-baslat").addEventListener("click", function () {
    ikiAdimAsamasi = "sifre";
    $("iki-adim-hatasi").textContent = "";
    ikiAdimCiz();
    $("iki-adim-ac-sifre").focus();
  });
  $("iki-adim-kapat-ac").addEventListener("click", function () {
    ikiAdimAsamasi = "kapat";
    $("iki-adim-hatasi").textContent = "";
    ikiAdimCiz();
    $("iki-adim-kapat-sifre").focus();
  });
  for (const kimlik of ["iki-adim-ac-vazgec", "iki-adim-kapat-vazgec"]) {
    $(kimlik).addEventListener("click", function () {
      ikiAdimAsamasi = null;
      $("iki-adim-hatasi").textContent = "";
      for (const girdi of ["iki-adim-ac-sifre", "iki-adim-kapat-sifre", "iki-adim-kapat-kodu"]) {
        $(girdi).value = "";
      }
      ikiAdimCiz();
    });
  }

  $("iki-adim-ac-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    $("iki-adim-hatasi").textContent = "";
    const sifre = $("iki-adim-ac-sifre").value;
    if (!sifre) {
      $("iki-adim-hatasi").textContent = "Açmak için şu anki şifrenizi yazın.";
      $("iki-adim-ac-sifre").focus();
      return;
    }
    const dugme = $("iki-adim-ac-dugmesi");
    dugme.disabled = true;
    try {
      const cevap = await hesapIslem({ eylem: "iki_adim_baslat", sifre: sifre });
      $("iki-adim-ac-sifre").value = "";
      ikiAdimAsamasi = null;
      ikiAdimKurulum = {
        ad: oturum.ad,
        sir: cevap.sir || "",
        uri: cevap.uri || "",
      };
      ikiAdimCiz();
      $("iki-adim-onay-kodu").focus();
    } catch (hata) {
      $("iki-adim-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
    }
  });

  $("iki-adim-onay-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    $("iki-adim-hatasi").textContent = "";
    const kod = kodMetni($("iki-adim-onay-kodu").value);
    if (!/^[0-9]{6}$/.test(kod)) {
      $("iki-adim-hatasi").textContent = "Uygulamanın gösterdiği 6 haneli kodu yazın.";
      $("iki-adim-onay-kodu").focus();
      return;
    }
    const dugme = $("iki-adim-onay-dugmesi");
    dugme.disabled = true;
    try {
      await hesapIslem({ eylem: "iki_adim_onayla", kod: kod });
      ikiAdimKurulum = null;
      duyur("İki adımlı doğrulama açıldı.");
      await yukle();
    } catch (hata) {
      // Kurulum düştüyse (süre doldu ya da başka sekmede açıldı) başa dönülür
      if (hata.hata === "iki_adim_bekleyen_yok" || hata.hata === "iki_adim_acik") {
        ikiAdimKurulum = null;
        ikiAdimCiz();
      }
      $("iki-adim-hatasi").textContent = hata.message;
    } finally {
      $("iki-adim-onay-kodu").value = "";
      dugme.disabled = false;
    }
  });

  $("iki-adim-vazgec").addEventListener("click", function () {
    ikiAdimKurulum = null; // bekleyen sır sunucuda 10 dakikada kendiliğinden düşer
    $("iki-adim-hatasi").textContent = "";
    ikiAdimCiz();
  });

  $("iki-adim-kapat-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    $("iki-adim-hatasi").textContent = "";
    const sifre = $("iki-adim-kapat-sifre").value;
    const kod = kodMetni($("iki-adim-kapat-kodu").value);
    if (!sifre || !/^[0-9]{6}$/.test(kod)) {
      $("iki-adim-hatasi").textContent =
        "Kapatmak için şifrenizi ve uygulamanın gösterdiği 6 haneli kodu yazın.";
      return;
    }
    const dugme = $("iki-adim-kapat-dugmesi");
    dugme.disabled = true;
    try {
      await hesapIslem({ eylem: "iki_adim_kapat", sifre: sifre, kod: kod });
      $("iki-adim-kapat-sifre").value = "";
      ikiAdimAsamasi = null;
      duyur("İki adımlı doğrulama kapatıldı.");
      await yukle();
    } catch (hata) {
      $("iki-adim-hatasi").textContent = hata.message;
    } finally {
      $("iki-adim-kapat-kodu").value = "";
      dugme.disabled = false;
    }
  });

  $("hesabim-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    $("hesabim-hatasi").textContent = "";
    const eski = $("eski-sifre").value;
    const yeni = $("yeni-sifre").value;
    if (!eski) $("eski-sifre").setAttribute("aria-invalid", "true");
    else $("eski-sifre").removeAttribute("aria-invalid");
    if (eski && yeni.length < 10) $("yeni-sifre").setAttribute("aria-invalid", "true");
    else $("yeni-sifre").removeAttribute("aria-invalid");
    if (!eski || !yeni) {
      $("hesabim-hatasi").textContent = "Şu anki ve yeni şifrenizi yazın.";
      $(!eski ? "eski-sifre" : "yeni-sifre").focus();
      return;
    }
    const dugme = $("hesabim-dugmesi");
    dugme.disabled = true;
    try {
      await hesapIslem({ eylem: "sifre_degistir", eski_sifre: eski, yeni_sifre: yeni });
      $("eski-sifre").value = "";
      $("yeni-sifre").value = "";
      $("hesabim-formu").hidden = true;
      $("sifre-ac").hidden = false;
      $("hesabim-sonuc").textContent = "Şifreniz değiştirildi.";
      $("hesabim-sonuc").hidden = false;
      duyur("Şifreniz değiştirildi.");
      await yukle();
    } catch (hata) {
      $("hesabim-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
    }
  });

  // ------------------------------------------------------------ görünüm

  /* Adresteki görünüm; görünüm olmayan bir çapa (ör. "İçeriğe geç" -> #icerik)
     açık görünümü değiştirmez. */
  function gorunumAdi() {
    const ad = location.hash.replace("#", "");
    return Object.prototype.hasOwnProperty.call(GORUNUMLER, ad) ? ad : null;
  }

  /* Rolü bu görünüme yetiyor mu (docs/19 §1). Rol daha bilinmiyorsa (ilk
     yükleme) izin verilir; /api/durum gelince yetkisiz görünümden çıkılır. */
  function gorunumYetkili(ad) {
    const gereken = GORUNUM_YETKISI[ad];
    if (!gereken || !oturum) return true;
    return yetkili(gereken);
  }

  function gorunumuUygula() {
    let ad = gorunumAdi() || aktifGorunum;
    if (!gorunumYetkili(ad)) ad = "genel";
    aktifGorunum = ad;
    // Kabuk hangi ekranda olduğunu bilir (pano.css: Genel bakış masaüstünde başlıksız)
    $("kabuk").dataset.gorunum = ad;
    for (const kutu of document.querySelectorAll(".gorunum")) {
      kutu.hidden = kutu.dataset.gorunum !== ad;
    }
    for (const bag of document.querySelectorAll(".menu-ogesi[data-gorunum], .sekme, .hesap-bagi")) {
      // Telefonda Yönetim, Kullanıcılar ve Tesisler Sistem sekmesinin altındadır
      const etkin =
        bag.dataset.gorunum === ad ||
        (bag.classList.contains("sekme") && bag.dataset.gorunum === "sistem" && SISTEM_ALTI.includes(ad));
      if (etkin) bag.setAttribute("aria-current", "page");
      else bag.removeAttribute("aria-current");
    }
    const [baslik, aciklama] = GORUNUMLER[ad];
    $("gorunum-basligi").textContent = baslik;
    $("gorunum-aciklamasi").textContent =
      ad === "olaylar" && arsivAcik ? "Arşiv · son 90 gün" : aciklama;
    $("geri-dugmesi").hidden = !SISTEM_ALTI.includes(ad);
    document.title = baslik + " · Uzak izleme panosu";
    aracSatiriniYerlestir();
    if (sonVeri) durumBandiniCiz(sonVeri);
  }

  /* Ekranın araç satırı (sekmeler ve yanındaki eylemler, data-ust-arac) geniş
     ekranda kabuğun üst çubuğuna taşınır (AsilPOS'un TopTabsSlot'u); başka
     ekrana geçince ya da telefona inince yerine döner. Öğe aynıdır: dinleyiciler
     ve seçim durumu korunur. */
  function aracSatiriniYerlestir() {
    const yuva = $("ust-sekmeler");
    const genis = window.matchMedia(UST_ARAC_EKRANI).matches;
    let tasindi = false;
    for (const satir of document.querySelectorAll("[data-ust-arac]")) {
      if (!satir._ev) {
        satir._ev = {
          kap: satir.parentNode,
          sonraki: satir.nextElementSibling,
          gorunum: satir.closest(".gorunum").dataset.gorunum,
        };
      }
      const ev = satir._ev;
      if (genis && ev.gorunum === aktifGorunum) {
        if (satir.parentNode !== yuva) yuva.appendChild(satir);
        tasindi = true;
      } else if (satir.parentNode === yuva) {
        ev.kap.insertBefore(satir, ev.sonraki);
      }
    }
    yuva.hidden = !tasindi;
  }

  function gorunumeGit(ad) {
    if (location.hash === "#" + ad) gorunumuUygula();
    else location.hash = ad;
  }

  // ------------------------------------------------------- derin bağ

  /* E-postadaki bağlantılar (api/_pano.py pano_bagi): /pano?hafta=2026-11-16&tip=...#olaylar.
     Ekran adresin çapasıdır (gorunumAdi okur). Sorgu SIKI bir beyaz listeyle
     okunur: gün biçimindeki hafta (Olaylar > Arşiv'i o günden 7 güne açar), onunla
     bilinen tür dilimi ve durum, düz metin olay türü / kamera süzgeci (kontrol
     karakteri atılır, en çok 160), bilinen bölüm. Başka her şey yok sayılır;
     değerler yalnız süzgece, sorguya ve textContent'e gider, HTML'e yazılmaz. */
  const DERIN_BOLUMLER = { bildirimler: "bildirim-ayari" };

  function derinBagCoz(sorgu) {
    const p = new URLSearchParams(sorgu);
    const bag = {};
    const hafta = p.get("hafta") || "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(hafta) && !isNaN(Date.parse(hafta))) {
      bag.hafta = hafta;
      if (["ihlal", "sistem"].includes(p.get("tur"))) bag.tur = p.get("tur");
      if (["new", "reviewed", "false_alarm"].includes(p.get("durum"))) bag.durum = p.get("durum");
      for (const ad of ["tip", "yer"]) {
        const deger = (p.get(ad) || "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 160);
        if (deger) bag[ad] = deger;
      }
    }
    const bolum = p.get("bolum");
    if (bolum && Object.prototype.hasOwnProperty.call(DERIN_BOLUMLER, bolum)) bag.bolum = bolum;
    return Object.keys(bag).length ? bag : null;
  }

  // Sayfa açılırken okunur; giriş gerekiyorsa girişten sonraki ilk yüklemeye kadar bekler
  let derinBag = derinBagCoz(location.search);

  /* Bağlantının istediği yer bir kez açılır: ilk başarılı yüklemede (giriş
     gerekiyorsa girişten sonra; /demo'da da). Adres çubuğundaki sorgu silinir
     (yenileyince süzgeç yeniden kurulmaz), çapa bağlantının ekranı olur (olay
     tetiklenmeden: sayfa başa kaymaz). Hafta bağlantısı arşivi e-postanın
     haftasına ve süzgecine açar: listedeki olaylar e-postadaki sayıyla aynıdır. */
  async function derinBagiUygula() {
    const bag = derinBag;
    if (!bag || !oturum) return;
    derinBag = null;
    try {
      history.replaceState(null, "", location.pathname + "#" + (bag.bolum ? "sistem" : "olaylar"));
    } catch (hata) {
      /* adres değiştirilemedi: sorgu adreste kalır, yeniden uygulanmaz */
    }
    gorunumuUygula();
    if (bag.hafta) {
      Object.assign(arsivSuzgeci, { hafta: bag.hafta, tip: bag.tip || "", yer: bag.yer || "", durum: bag.durum || "", ara: "", sayfa: 1 });
      arsivDoneminiIsaretle();
      $("arsiv-ara").value = "";
      olaySuzgeciSec(bag.tur || "hepsi", false);
      if (arsivAcik) arsiviYukle();
      else arsivModu(true);
    } else if (bag.bolum) {
      const hedef = document.getElementById(DERIN_BOLUMLER[bag.bolum]);
      if (!hedef || hedef.hidden) return;
      hedef.scrollIntoView({ block: "start" });
      const baslik = hedef.querySelector("h2, h3");
      if (baslik) {
        baslik.setAttribute("tabindex", "-1");
        baslik.focus({ preventScroll: true });
      }
    }
  }

  window.addEventListener("hashchange", function () {
    if (!gorunumAdi()) return;
    // Ekran değişince açık yeni ihlal kartları kapanır, hap yerinde kalır
    if (tespitAcik) tespitAcikAyarla(false);
    gorunumuUygula();
    window.scrollTo(0, 0);
    // Ekran değişti: odak menüde kalmasın, okuyucu yeni başlığı duysun
    $("gorunum-basligi").focus({ preventScroll: true });
    const g = aktifGorunum;
    if ((g === "mudahale" || g === "kameralar" || g === "yonetim") && sonVeri) {
      sonEtkilesim = Date.now();
      if (g === "mudahale") mudahaleyiCiz(sonVeri);
      else if (g === "yonetim") yonetimiCiz(sonVeri);
      else kareleriCiz(sonVeri);
      yukle();
    }
    if (g === "olaylar" && sonVeri && sonVeri.rapor) olaylariCiz(sonVeri.rapor);
    if (g === "kullanicilar" && gorunumYetkili("kullanicilar")) hesaplariYukle();
    if (tesislerAcik()) {
      if (!sonVeri || !sonVeri.filo) tesisIskeleti();
      yukle();
    }
  });

  // ------------------------------------------------------------- kurulum

  /* Sunucu kurulumu bitmemişse: kullanıcıya teknik ayrıntı gösterilmez, yalnız
     panonun hazırlandığı söylenir (eksik ayarların adları sunucu günlüğündedir). */
  function kurulumGoster() {
    tekEkranGoster("kurulum");
  }

  // ------------------------------------------------- uyarı ve hap

  /* Üst çubuğun hapı ve Sistem kartındaki hap: Canlı 14:32 / Haber yok 4 dk /
     Kapalı 14:20. Telefonda yalnız kısa metin görünür. */
  function hapBilgisi(veri) {
    const durum = baglantiDurumu(veri);
    const gecikme = gecikmeSn(veri);
    if (durum === "canli") {
      const saat = saatMetni(veri.son_rapor);
      return { sinif: "basari", metin: "Canlı", saat: saat, kisa: saat };
    }
    if (durum === "yok") {
      const sure = gecikme === null ? "" : kisaSure(gecikme);
      return { sinif: "tehlike", metin: "Haber yok", saat: sure, kisa: sure || "Haber yok" };
    }
    if (durum === "kapandi") {
      return { sinif: "", metin: "Kapalı", saat: tarihSaatMetni(veri.son_rapor), kisa: "Kapalı" };
    }
    return { sinif: "", metin: "Rapor yok", saat: "", kisa: "Rapor yok" };
  }

  /* Tek uyarı. Bağlantı uyarısı her ekranda; kamera ve sistem sorunları
     yalnız Genel bakışta (orada sayılarla birlikte okunur). */
  function uyariBilgisi(veri) {
    const rapor = veri.rapor;
    const durum = baglantiDurumu(veri);
    const gecikme = gecikmeSn(veri);
    if (durum === "hic") {
      return {
        sinif: "",
        ikon: "i-bilgi",
        baslik: "Fabrikadan henüz rapor gelmedi",
        alt:
          "Fabrikadaki program bağlandığında rakamlar burada görünür. Bağlantıyı kurulum " +
          "ekibi tamamlar.",
      };
    }
    if (durum === "yok") {
      return {
        sinif: "tehlike",
        ikon: "i-kopuk",
        baslik: "Fabrikadan " + sureDir(gecikme || 0) + " haber yok",
        alt:
          (rapor ? "Gösterilen veriler " + tarihSaatMetni(veri.son_rapor) + " raporundan. " : "") +
          "Komutlar bağlantı gelene kadar gönderilemez.",
        liste: [
          "Fabrika bilgisayarı açık mı",
          "NextGen Detector programı çalışıyor mu",
          "İnternet bağlantısı var mı",
        ],
      };
    }
    if (durum === "kapandi") {
      const sebep = rapor && rapor.kapanis_sebebi;
      if (sebep === "guncelleme" || sebep === "yeniden_baslatma") {
        return {
          sinif: "",
          ikon: "i-yenile",
          baslik: sebep === "guncelleme" ? "Program güncelleniyor" : "Program yeniden başlatılıyor",
          alt: "Birkaç dakika kapalı kalabilir; açılınca pano kendiliğinden güncellenir.",
        };
      }
      const gun = gunEtiketi(veri.son_rapor);
      return {
        sinif: "",
        ikon: "i-saat",
        baslik: "Program " + (gun ? gun + " " : "") + saatteMetni(saatMetni(veri.son_rapor)) + " kapatıldı",
        alt: "Bilerek kapatıldı; yeniden açılınca pano kendiliğinden güncellenir.",
      };
    }
    if (aktifGorunum !== "genel" || !rapor) return null;

    // Canlı: Genel bakışta dikkat gereken sistem sorunları tek uyarıda. Kopan kamera
    // burada ayrıca söylenmez (5.12.2026): aynı ekranda "2 kamera kopuk" kutusunda ve
    // Kameralar kartında adıyla yazıyor; uzun süre kopuk kalan kamera bandı kalıcı
    // yapıyordu. Sistem şeridindeki aynı kameranın sorunu da bu yüzden atlanır.
    const sistem = rapor.sistem;
    const kopuklar = rapor.kameralar.filter((k) => k.durum !== "pasif" && k.durum !== "online");
    const liste = [...sistem.sorunlar];
    if (rapor.sayilar.aktif_kural === 0 && rapor.sayilar.kamera_toplam > 0) {
      liste.push("Aktif kural yok: kural kurulmadan ihlal üretilmez.");
    }
    if (sistem.analiz === false) {
      return {
        sinif: "tehlike",
        ikon: "i-uyari",
        baslik: "Program açık ama analiz çalışmıyor",
        alt: "Şu an ihlal yakalanmıyor; fabrikada sistemi başlatın.",
        liste: liste,
        eylem: kopuklar.length ? "kameralar" : "",
      };
    }
    const kameraDisi = liste.filter((m) => !kopuklar.some((k) => m.includes(k.ad)));
    if (kameraDisi.length) {
      return {
        sinif: "turuncu",
        ikon: "i-uyari",
        // Tek sorun: liste yerine açıklamada sorunun kendisi (UYARILAR.md §4)
        baslik: kameraDisi.length === 1 ? "Dikkat gereken bir sorun var" : "Dikkat gereken " + kameraDisi.length + " sorun var",
        alt: kameraDisi.length === 1 ? kameraDisi[0] : "",
        liste: kameraDisi.length === 1 ? [] : kameraDisi,
      };
    }
    return null;
  }

  /* Biriken olaylar (29.11.2026): raporun kapsamadığı olayları (internet kesintisi
     ya da iki rapor arasında 20'den çok olay) fabrika sayfa sayfa siteye aktarır,
     rapor kalan sayıyı taşır (api/_pano.py _birikim). Metin bu yüzden nötrdür.
     Bant yalnız bağlantı canlıyken çıkar: haber yokken aktarım da durmuştur. */
  function birikimBandiniCiz(veri) {
    const birikim = veri.rapor && veri.rapor.birikim;
    const canli = baglantiDurumu(veri) === "canli";
    const sayi = canli && birikim && birikim.olay > 0 ? birikim.olay : 0;
    const bant = $("birikim-bandi");
    bant.hidden = !sayi;
    if (sayi) {
      yaz(bant, "Biriken " + sayiMetni(sayi) + " olay aktarılıyor; Olaylar > Arşiv'de tek tek görünecek.");
    }
  }

  function durumBandiniCiz(veri) {
    birikimBandiniCiz(veri);
    const hap = hapBilgisi(veri);
    for (const [kimlik, metin] of [
      ["baglanti-hapi", "hap-metni"],
      ["sistem-hapi", "sistem-hap-metni"],
    ]) {
      hapCiz(kimlik, metin, hap.sinif, hap.metin);
    }
    yaz($("son-rapor"), hap.saat);
    yaz($("hap-kisa"), hap.kisa);
    $("baglanti-hapi").setAttribute("aria-label", "Bağlantı: " + hap.metin + (hap.saat ? ", " + hap.saat : ""));
    // Rayın dibindeki durum satırı (AsilPOS .lp-rail-foot): canlıyken son raporun
    // saati, değilse durumun kendisi; nokta hapla aynı renkte
    const rayDurum = $("ray-durum");
    rayDurum.className = "ray-durum" + (hap.sinif ? " " + hap.sinif : "");
    yaz($("ray-saat"), hap.sinif === "basari" ? hap.saat : hap.metin);
    // Geniş menüde canlıyken saatin önüne "Canlı" yazılır (rayda yer yok, gizli)
    yaz($("ray-durum-metni"), hap.sinif === "basari" ? hap.metin : "");
    $("ray-durum-metni").hidden = hap.sinif !== "basari";
    rayDurum.setAttribute("aria-label", "Bağlantı: " + hap.metin + (hap.saat ? ", " + hap.saat : "") + "; Genel bakış");
    // Dar rayda yazı kısalırsa tam durum üstüne gelince okunur. İpucu yazının
    // kendisinde: bağda olsa ekran okuyucu durumu bir de açıklama diye okurdu
    $("ray-saat").title = "Bağlantı: " + hap.metin + (hap.saat ? ", " + hap.saat : "");

    const uyari = uyariBilgisi(veri);
    const bant = $("durum-bandi");
    bant.hidden = !uyari;
    if (!uyari) {
      duyur(baglantiDurumu(veri) === "canli" ? "Sistem çalışıyor" : hap.metin);
      return;
    }
    bant.className = "uyari-bandi" + (uyari.sinif ? " " + uyari.sinif : "");
    $("durum-simgesi").setAttribute("href", "#" + uyari.ikon);
    yaz($("durum-baslik"), uyari.baslik);
    yaz($("durum-alt"), uyari.alt);
    const liste = $("durum-listesi");
    const imza = (uyari.liste || []).join("\n");
    if (liste.dataset.imza !== imza) {
      liste.dataset.imza = imza;
      temizle(liste);
      (uyari.liste || []).forEach(function (metin, i) {
        const satir = el("li");
        satir.appendChild(el("span", "no", String(i + 1)));
        satir.appendChild(el("span", "", metin));
        liste.appendChild(satir);
      });
    }
    liste.hidden = !(uyari.liste && uyari.liste.length);
    $("durum-eylemi").hidden = !uyari.eylem;
    duyur(uyari.baslik);
  }

  $("durum-eylemi").addEventListener("click", function () {
    kameraSuzgeciSec("sorunlu");
  });

  // ------------------------------------------------------------- sayılar

  function degisimCiz(kimlik, fark, metin, etiket) {
    const kutu = $(kimlik);
    kutu.hidden = fark === 0;
    // Daha az ihlal iyi haber (yeşil), daha çok kötü haber (kırmızı)
    kutu.className = "degisim " + (fark > 0 ? "kotu" : "iyi");
    kutu.querySelector("use").setAttribute("href", fark > 0 ? "#i-yukari" : "#i-asagi");
    kutu.lastChild.textContent = metin;
    kutu.setAttribute("aria-label", etiket);
  }

  function haftalar(rapor) {
    if (rapor.gunluk) {
      return { bu: toplamAl(rapor.gunluk.slice(7)), gecen: toplamAl(rapor.gunluk.slice(0, 7)) };
    }
    if (rapor.yedi_gun && typeof rapor.yedi_gun.ihlal === "number") {
      return { bu: rapor.yedi_gun.ihlal, gecen: null };
    }
    return null;
  }

  function sayilariCiz(rapor) {
    const s = rapor.sayilar;
    const eskiGun = eskiRaporGunu();
    const dun = eskiGun ? "Önceki gün" : "Dün";
    $("kahraman-etiket").textContent = raporGunuEtiketi(eskiGun) + " ihlal";
    $("k-ihlal").textContent = sayiMetni(s.bugun_ihlal);
    // Dün karosu: dünün sayısı, köşede bugünün düne göre farkı (az ihlal iyi haber)
    $("k-dun").textContent = sayiMetni(s.dun_ihlal);
    $("k-ihlal-ref").textContent = dun;
    const fark = s.bugun_ihlal - s.dun_ihlal;
    degisimCiz(
      "k-ihlal-degisim",
      fark,
      String(Math.abs(fark)),
      (eskiGun ? "önceki güne göre " : "düne göre ") + (fark > 0 ? fark + " fazla" : -fark + " az")
    );

    const hafta = haftalar(rapor);
    $("kpi-hafta").hidden = !hafta;
    $("kpi-hafta").parentNode.classList.toggle("uclu", !hafta);
    if (hafta) {
      $("k-hafta").textContent = sayiMetni(hafta.bu);
      if (hafta.gecen === null) {
        $("k-hafta-ref").textContent = "Son 7 gün";
        $("kpi-hafta").title = "";
        $("k-hafta-degisim").hidden = true;
      } else {
        // Karo etiketi kısa (AsilPOS karosu tek satır); önceki hafta hapın açıklamasında
        $("k-hafta-ref").textContent = "Son 7 gün";
        $("kpi-hafta").title = "Son 7 gün " + sayiMetni(hafta.bu) + " ihlal, önceki 7 gün " + sayiMetni(hafta.gecen);
        const hf = hafta.bu - hafta.gecen;
        const oran = hafta.gecen ? "%" + Math.round((Math.abs(hf) / hafta.gecen) * 100) : String(Math.abs(hf));
        degisimCiz("k-hafta-degisim", hf, oran, "önceki haftaya göre " + oran + (hf > 0 ? " arttı" : " azaldı"));
      }
    }

    $("k-bekleyen").textContent = sayiMetni(s.bekleyen);
    $("k-bekleyen").classList.toggle("dikkat", s.bekleyen > 0);
    $("k-bekleyen-ref").textContent = !s.bekleyen
      ? "İnceleme bekleyen yok"
      : inceleyebilir()
        ? "İnceleme bekliyor"
        : "Fabrikada incelenir";

    const pasif = rapor.kameralar.filter((k) => k.durum === "pasif").length;
    const kopuk = kopukKameraSayisi(rapor);
    $("k-kamera").textContent = s.kamera_canli + " / " + s.kamera_toplam;
    $("k-kamera").classList.toggle("dikkat", kopuk > 0);
    let not = "Canlı kamera";
    if (s.kamera_toplam === 0) not = "Henüz kamera yok";
    else if (kopuk > 0) not = kopuk + " kamera kopuk";
    else if (pasif > 0) not = "Canlı · " + pasif + " pasif";
    $("k-kamera-ref").textContent = not;
    kiyasCiz(rapor);
    turleriCiz(rapor);
  }

  /* Kahramanın üst satırı (AsilPOS'un "GÜN AÇIK · AZ ÖNCE · 4 Aralık 2026 Cuma"sı):
     bağlantı noktası, durum ve son raporun saati büyük harfle, tarih soluk. Altındaki
     "Fabrika canlı izleniyor · son ihlal ..." satırı kaldırıldı (5.12.2026): üst satırı
     ve Son olaylar'ın ilk satırını tekrar ediyordu. */
  function kahramanCiz(veri) {
    const hap = hapBilgisi(veri);
    $("kahraman-nokta").className = "canli-nokta" + (hap.sinif ? " " + hap.sinif : "");
    const ust = [hap.metin, hap.saat].filter(Boolean).join(" · ");
    yaz($("kahraman-durum"), ust.toLocaleUpperCase("tr-TR"));
    const gun = eskiRaporGunu() || new Date(simdiMs());
    yaz(
      $("kahraman-tarih"),
      gun.toLocaleDateString("tr-TR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        weekday: "long",
        timeZone: eskiRaporGunu() ? "UTC" : SAAT_DILIMI,
      })
    );
  }

  /* Kıyas kartı (AsilPOS'un bloklu mini grafiği): bugün turuncu ve üstünde sayı hapı;
     dün, geçen hafta bugün ve 7 günlük ortalama gri bloklar, verisi yoksa kesik
     çizgili. Sayılar ve fark hemen altındaki satırlarda yazıyla. */
  function kiyasCiz(rapor) {
    const s = rapor.sayilar;
    const g = rapor.gunluk && rapor.gunluk.length >= 14 ? rapor.gunluk : null;
    const eskiGun = eskiRaporGunu();
    const bugun = s.bugun_ihlal;
    const ort = g ? toplamAl(g.slice(6, 13)) / 7 : null;
    const kalemler = [
      { ad: eskiGun ? "Önceki" : "Dün", uzun: eskiGun ? "Önceki gün" : "Dün", deger: s.dun_ihlal },
      { ad: raporGunuEtiketi(eskiGun), uzun: "", deger: bugun, bugun: true },
      { ad: "G. hafta", uzun: "Geçen hafta bugün", deger: g ? g[6] : null },
      { ad: "Ort.", uzun: "Önceki 7 gün ortalaması", deger: ort },
    ];
    // Başlık "Kıyas"; rapor eski bir güne aitse soluk gün adı (En çok ihlal · son 7
    // gün ile aynı biçim). Şimdiki saat yazılmaz: menüde ve üst satırda zaten var.
    const kiyasBasligi = $("kiyas-baslik");
    temizle(kiyasBasligi);
    kiyasBasligi.append("Kıyas");
    if (eskiGun) kiyasBasligi.append(" ", el("span", "grup-soluk", "· " + raporGunuEtiketi(eskiGun)));
    const enCok = Math.max(1, ...kalemler.map((k) => k.deger || 0));
    const kutu = $("kiyas-grafigi");
    kutu.classList.toggle("canlandir", !kutu.dataset.cizildi);
    kutu.dataset.cizildi = "1";
    temizle(kutu);
    const sutunlar = el("div", "kiyas-sutunlar");
    const adlar = el("div", "kiyas-adlar");
    for (const k of kalemler) {
      const blok = el("div", "kiyas-blok" + (k.bugun ? " bugun" : k.deger === null ? " yok" : ""));
      const yukseklik = k.deger === null ? 14 : k.deger <= 0 ? 4 : Math.max(10, Math.round((k.deger / enCok) * 100));
      blok.style.height = yukseklik + "%";
      if (k.bugun) blok.appendChild(el("span", "kiyas-hap", sayiMetni(k.deger)));
      sutunlar.appendChild(blok);
      adlar.appendChild(el("span", k.bugun ? "bugun" : "", k.ad));
    }
    kutu.appendChild(sutunlar);
    kutu.appendChild(adlar);
    const liste = $("kiyas-satirlari");
    temizle(liste);
    for (const k of kalemler) {
      if (k.bugun) continue;
      const satir = el("li", "satir");
      const sol = el("span", "satir-sol");
      sol.appendChild(el("span", "satir-ad", k.uzun));
      let not = "veri yok";
      if (k.deger !== null) {
        const fark = Math.round((bugun - k.deger) * 10) / 10;
        not = fark === 0 ? "bugünle aynı" : "bugün " + ondalik(Math.abs(fark)) + (fark > 0 ? " fazla" : " az");
      }
      sol.appendChild(el("span", "satir-not", not));
      satir.appendChild(sol);
      satir.appendChild(el("b", "satir-deger", k.deger === null ? "yok" : ondalik(k.deger)));
      liste.appendChild(satir);
    }
  }

  /* Koyu kart (AsilPOS'un ödeme türleri göstergesi): son 7 günün ihlalleri türe
     göre yarım halkada; en büyük tür iri yüzdeyle, altında tür tür sayı ve yüzde.
     İlk üç tür ayrı, kalanı "Diğer". */
  const TUR_RENKLERI = ["t1", "t2", "t3", "t4"];
  function turleriCiz(rapor) {
    const ogeler = (rapor.ogeler || []).filter((o) => o.sayi > 0).sort((a, b) => b.sayi - a.sayi);
    const toplam = toplamAl(ogeler.map((o) => o.sayi));
    const gruplar = ogeler.slice(0, 3).map((o) => ({ ad: o.ad, sayi: o.sayi }));
    if (ogeler.length > 3) gruplar.push({ ad: "Diğer", sayi: toplamAl(ogeler.slice(3).map((o) => o.sayi)) });
    gruplar.forEach((g, i) => {
      g.pay = toplam ? Math.round((g.sayi / toplam) * 1000) / 10 : 0;
      g.renk = TUR_RENKLERI[i];
    });
    const yuzde = (n) => "%" + new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(n);
    $("tur-oran").textContent = toplam ? yuzde(gruplar[0].pay) : "-";
    $("tur-adi").textContent = toplam ? gruplar[0].ad : "Son 7 günde ihlal yok";
    const svg = $("tur-gosterge");
    svg.classList.toggle("canlandir", !svg.dataset.cizildi);
    svg.dataset.cizildi = "1";
    temizle(svg);
    const NS = "http://www.w3.org/2000/svg";
    const yay = function (sinif) {
      const yol = document.createElementNS(NS, "path");
      yol.setAttribute("d", "M 14 98 A 86 86 0 0 1 186 98");
      yol.setAttribute("class", sinif);
      yol.setAttribute("pathLength", "100");
      return yol;
    };
    svg.appendChild(yay("gosterge-iz"));
    const BOSLUK = 5;
    const kullanilir = 100 - BOSLUK * Math.max(0, gruplar.length - 1);
    let konum = 0;
    for (const g of gruplar) {
      const uzunluk = Math.max(1.5, (g.pay / 100) * kullanilir);
      const yol = yay("gosterge-dilim " + g.renk);
      yol.setAttribute("stroke-dasharray", uzunluk + " " + (100 - uzunluk));
      yol.setAttribute("stroke-dashoffset", String(-konum));
      svg.appendChild(yol);
      konum += uzunluk + BOSLUK;
    }
    svg.setAttribute(
      "aria-label",
      toplam ? "İhlal türleri: " + gruplar.map((g) => g.ad + " " + yuzde(g.pay)).join(", ") : "Son 7 günde ihlal yok"
    );
    const liste = $("tur-listesi");
    temizle(liste);
    if (!gruplar.length) liste.appendChild(el("li", "ters-bos", "Tür dağılımı ihlal olunca görünür"));
    for (const g of gruplar) {
      const satir = el("li");
      const sol = el("span", "ters-ad");
      sol.appendChild(el("i", g.renk));
      // Uzun tür adı satırda üç noktayla kısalır: tam adı üstüne gelince
      const ad = el("span", "", g.ad);
      ad.title = g.ad;
      sol.appendChild(ad);
      satir.appendChild(sol);
      const sag = el("span", "ters-sayi");
      sag.appendChild(el("b", "", sayiMetni(g.sayi)));
      sag.appendChild(el("span", "", yuzde(g.pay)));
      satir.appendChild(sag);
      liste.appendChild(satir);
    }
  }

  $("kpi-ihlal").addEventListener("click", function () {
    if (arsivAcik) arsivModu(false); // Genel bakıştan gelen bugünün listesini görür
    olaySuzgeciSec("ihlal", false);
    gorunumeGit("olaylar");
  });
  $("kpi-dun").addEventListener("click", function () {
    if (!sonVeri || !sonVeri.rapor || !sonVeri.rapor.gunluk) return;
    grafikDonemiSec("gun14");
    $("grafik").scrollIntoView({ behavior: window.matchMedia(AZ_HAREKET).matches ? "auto" : "smooth", block: "nearest" });
  });
  $("kpi-hafta").addEventListener("click", function () {
    if (!sonVeri || !sonVeri.rapor || !sonVeri.rapor.gunluk) return;
    grafikDonemiSec("gun14");
    $("grafik").scrollIntoView({ behavior: window.matchMedia(AZ_HAREKET).matches ? "auto" : "smooth", block: "nearest" });
  });
  $("kpi-bekleyen").addEventListener("click", function () {
    if (arsivAcik) arsivModu(false);
    olaySuzgeciSec("hepsi", true);
    gorunumeGit("olaylar");
  });
  $("kpi-kamera").addEventListener("click", function () {
    const kopuk = sonVeri && sonVeri.rapor ? kopukKameraSayisi(sonVeri.rapor) : 0;
    kameraSuzgeciSec(kopuk ? "sorunlu" : "hepsi");
    gorunumeGit("kameralar");
  });

  function kopukKameraSayisi(rapor) {
    return rapor.kameralar.filter((k) => k.durum !== "pasif" && k.durum !== "online").length;
  }

  function bekleyenOlaylar(rapor) {
    return rapor.son_olaylar.filter((o) => o.tur === "ihlal" && o.durum === "new");
  }

  // --------------------------------------------------- grafik ve listeler

  function toplamAl(dizi) {
    return dizi.reduce((a, b) => a + b, 0);
  }

  function grafikDonemiSec(donem) {
    grafikDonemi = donem;
    for (const d of document.querySelectorAll("#grafik-segmenti button")) {
      secimiIsaretle(d, d.dataset.grafik === donem);
    }
    if (sonVeri && sonVeri.rapor) grafigiCiz(sonVeri.rapor);
  }

  for (const dugme of document.querySelectorAll("#grafik-segmenti button")) {
    dugme.addEventListener("click", function () {
      grafikDonemiSec(this.dataset.grafik);
    });
  }

  /* Tek grafik iki dönem: bugün saat saat (24 çubuk) ya da son 14 gün.
     Şimdiki saat / bugün mor-mavi geçişle; boş çubuk ince bir iz. */
  /* Çubuğa dokununca (telefonda title ipucu çıkmaz) değeri grafiğin altında
     yazılır; tazelemede seçim korunur, dönem değişince kalkar. */
  let grafikSecimi = null; // { donem, i }
  $("grafik").addEventListener("click", function (olay) {
    const sutun = olay.target.closest(".sutun-cubuk");
    if (!sutun) return;
    const i = Number(sutun.dataset.i);
    const ayni = grafikSecimi && grafikSecimi.donem === grafikDonemi && grafikSecimi.i === i;
    grafikSecimi = ayni ? null : { donem: grafikDonemi, i: i };
    for (const s of this.querySelectorAll(".sutun-cubuk.secili")) s.classList.remove("secili");
    if (!ayni) {
      sutun.classList.add("secili");
      yaz($("grafik-secili"), sutun.title);
    }
    $("grafik-secili").hidden = ayni;
  });

  /* İnce çubuklu grafik (AsilPOS'un "Gün boyu" grafiği, KeelPanel ThinBars): her
     dilim (saat ya da gün) altı ince çubuk; geçmiş gri, şimdiki dilim turuncu (bu saat,
     14 günde bugün; rapor eskiyse en yoğun dilim), gelecek soluk. Eksende de aynı dilim
     turuncu. Toplam, en yoğun dilim ve bu saatin sayısı başlığın altındaki özette yazar;
     çubukların üstünde yüzen çip yok (5.12.2026: çubukları örtüyor, özeti tekrar
     ediyordu). Dilime dokununca değeri altında yazılır. */
  const SERIT = 6;
  function grafigiCiz(rapor) {
    const gunlukVar = !!rapor.gunluk;
    $("grafik-segmenti").hidden = !gunlukVar;
    if (!gunlukVar) grafikDonemi = "bugun";
    const bugun = grafikDonemi === "bugun";
    const kutu = $("grafik");
    const etiketler = $("grafik-etiketleri");
    // Çubuklar yalnız ilk çizimde ve dönem değişince büyür; her tazelemede değil
    const canlandir = kutu.dataset.cizim !== grafikDonemi;
    kutu.dataset.cizim = grafikDonemi;
    kutu.className = "grafik " + (bugun ? "saatlik" : "gunluk") + (canlandir ? " canlandir" : "");
    temizle(kutu);
    temizle(etiketler);
    const degerler = bugun ? rapor.saatlik : rapor.gunluk;
    const n = degerler.length;
    const enCok = Math.max(...degerler, 0);
    const simdikiSaat =
      Number(
        new Date(simdiMs()).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: SAAT_DILIMI })
      ) % 24;
    const eskiGun = eskiRaporGunu();
    // Rapor bugüne ait değilse "şimdi" yoktur; 14 gün raporun gününe göre tarihlenir
    const simdi = eskiGun ? -1 : bugun ? simdikiSaat : n - 1;
    const tabanMs = eskiGun ? eskiGun.getTime() : simdiMs();
    $("grafik-segmenti").querySelector('[data-grafik="bugun"]').textContent = raporGunuEtiketi(eskiGun);
    const tepe = degerler.indexOf(enCok);
    const vurgu = simdi >= 0 ? simdi : tepe;
    const adi = function (i) {
      if (bugun) return String(i).padStart(2, "0") + ":00";
      const gun = new Date(tabanMs - (n - 1 - i) * 86400000);
      return gun.toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: SAAT_DILIMI });
    };
    const cubuklar = el("div", "ince-cubuklar");
    degerler.forEach(function (deger, i) {
      const vurgulu = enCok > 0 && i === vurgu;
      const gelecek = simdi >= 0 && i > simdi;
      const sutun = el("div", "sutun-cubuk" + (vurgulu ? " vurgu" : "") + (gelecek ? " gelecek" : "") + (i === simdi ? " simdi" : ""));
      sutun.title = adi(i) + " · " + deger + " ihlal";
      sutun.dataset.i = String(i);
      for (let c = 0; c < SERIT; c++) {
        const serit = el("i");
        // CSP satır içi stile izin vermez; yükseklik CSSOM ile verilir
        serit.style.height = deger > 0 && enCok ? Math.max(3, (deger / enCok) * 100) + "%" : "1.5%";
        sutun.appendChild(serit);
      }
      if (grafikSecimi && grafikSecimi.donem === grafikDonemi && grafikSecimi.i === i) {
        sutun.classList.add("secili");
        yaz($("grafik-secili"), sutun.title);
      }
      cubuklar.appendChild(sutun);
    });
    kutu.appendChild(cubuklar);
    // Hap eksen: 24 saatte üç saatte bir, 14 günde iki günde bir
    const adim = n > 14 ? 3 : 2;
    degerler.forEach(function (deger, i) {
      if ((n - 1 - i) % adim !== 0 && bugun === false) return;
      if (bugun && i % adim !== 0) return;
      const vurgulu = enCok > 0 && i === vurgu;
      const gelecek = simdi >= 0 && i > simdi;
      const metin = bugun
        ? String(i).padStart(2, "0")
        : new Date(tabanMs - (n - 1 - i) * 86400000).toLocaleDateString("tr-TR", { day: "numeric", timeZone: SAAT_DILIMI });
      const hap = el("span", vurgulu ? "vurgu" : gelecek ? "gelecek" : "", metin);
      hap.style.left = ((i + 0.5) / n) * 100 + "%";
      etiketler.appendChild(hap);
    });
    const seciliVar = !!kutu.querySelector(".sutun-cubuk.secili");
    $("grafik-secili").hidden = !seciliVar;
    if (!seciliVar) grafikSecimi = null;
    let ozet;
    const gunAdi = raporGunuEtiketi(eskiGun);
    if (bugun) {
      const toplam = toplamAl(degerler);
      ozet = eskiGun ? gunAdi + " ihlal yoktu" : "Bugün henüz ihlal yok";
      if (toplam) {
        ozet = gunAdi + " " + sayiMetni(toplam) + " ihlal · en yoğun saat " + String(tepe).padStart(2, "0") + ":00 (" + sayiMetni(enCok) + ")";
        // Turuncu çubuk bu saat: sayısı da özette (yüzen çipin yerine)
        if (simdi >= 0) ozet += " · bu saat " + sayiMetni(degerler[simdi]);
      }
    } else {
      const bu = toplamAl(degerler.slice(7));
      const gecen = toplamAl(degerler.slice(0, 7));
      ozet = "Son 7 gün " + sayiMetni(bu) + ", önceki 7 gün " + sayiMetni(gecen) + " · günde ortalama " + ondalik(bu / 7);
    }
    $("grafik-ozet").textContent = ozet;
    kutu.setAttribute("aria-label", (bugun ? gunAdi + " saat saat ihlal. " : "Son 14 gün günlük ihlal. ") + ozet);
  }

  function olayDurumBilgisi(o) {
    if (OLAY_DURUMU[o.durum]) return OLAY_DURUMU[o.durum];
    return o.durum_adi ? [buyukBasla(o.durum_adi), ""] : null;
  }

  function olaySimgesi(o) {
    if (o.tur === "sistem") return ["i-sistem", "mavi"];
    return [o.onem === "critical" ? "i-siren" : "i-uyari", ONEM_KUTUSU[o.onem] || ""];
  }

  function genelOlaylariCiz(rapor) {
    const liste = $("genel-olaylar");
    temizle(liste);
    if (!rapor.son_olaylar.length) liste.appendChild(el("li", "bos-satir", "Henüz olay yok"));
    for (const o of rapor.son_olaylar.slice(0, GENEL_OLAY_SAYISI)) {
      const satir = el("li");
      const [ikon, ton] = olaySimgesi(o);
      satir.appendChild(ikonKutu(ikon, ton));
      const govde = el("div", "satir-govde");
      govde.appendChild(el("b", "", o.baslik));
      govde.appendChild(el("span", "kisa kucuk", o.yer || "Sistem"));
      satir.appendChild(govde);
      const sag = el("div", "satir-sag");
      sag.appendChild(zamanOgesi(o.zaman));
      const durum = o.tur === "sistem" ? ["Sistem", "bilgi"] : olayDurumBilgisi(o);
      if (durum) sag.appendChild(rozet(durum[0], durum[1]));
      satir.appendChild(sag);
      liste.appendChild(satir);
    }
  }

  function genelKameralariCiz(rapor) {
    const kameralar = rapor.kameralar;
    const serit = $("kamera-seridi");
    temizle(serit);
    const SERIT = { online: "", connecting: "baglaniyor", offline: "kopuk", pasif: "pasif" };
    for (const k of kameralar) {
      const parca = el("span", SERIT[k.durum] === undefined ? "kopuk" : SERIT[k.durum]);
      parca.title = k.ad + " · " + (KAMERA_DURUMLARI[k.durum] || KAMERA_DURUMLARI.offline)[0];
      serit.appendChild(parca);
    }
    serit.hidden = !kameralar.length;
    const s = rapor.sayilar;
    serit.setAttribute("aria-label", s.kamera_toplam + " kameradan " + s.kamera_canli + " tanesi canlı");
    const ozet = $("kamera-ozeti");
    temizle(ozet);
    if (kameralar.length) {
      ozet.appendChild(el("b", "", s.kamera_canli + " / " + s.kamera_toplam));
      ozet.appendChild(document.createTextNode(" kamera canlı"));
    }
    const liste = $("genel-kameralar");
    temizle(liste);
    const sorunlu = kameralar.filter((k) => k.durum !== "online" && k.durum !== "pasif");
    if (!kameralar.length) liste.appendChild(el("li", "bos-satir", "Henüz kamera eklenmedi"));
    else if (!sorunlu.length) liste.appendChild(el("li", "bos-satir", "Açık bütün kameralar görüntü veriyor"));
    for (const k of sorunlu) {
      const satir = el("li");
      const govde = el("div", "satir-govde");
      govde.appendChild(el("b", "", k.ad));
      const alt = [k.bolum];
      if (k.son_kare_yasi_sn !== null && k.son_kare_yasi_sn !== undefined) {
        alt.push("son görüntü " + kisaSure(k.son_kare_yasi_sn) + " önce");
      }
      govde.appendChild(el("span", "kucuk", alt.filter(Boolean).join(" · ")));
      satir.appendChild(govde);
      const [ad, sinif] = KAMERA_DURUMLARI[k.durum] || KAMERA_DURUMLARI.offline;
      satir.appendChild(rozet(ad, sinif, true));
      liste.appendChild(satir);
    }
  }

  /* En çok ihlal: son 7 gün, kamera (yer) başına; en büyüğe göre çubuk. Tür seçeneği
     kaldırıldı (5.12.2026): türler yanındaki koyu kartta aynı sayılarla yazıyor. Yer
     verisi olmayan eski raporda tür başına. */
  function encokCiz(rapor) {
    const yerVar = !!(rapor.yerler && rapor.yerler.length);
    const grup = yerVar ? "yer" : "tur";
    const ogeler = (grup === "yer" ? rapor.yerler : rapor.ogeler).filter((o) => o.sayi > 0).slice(0, 5);
    const liste = $("encok");
    temizle(liste);
    if (!ogeler.length) {
      liste.appendChild(el("li", "bos-satir", "Son 7 günde ihlal yok"));
      return;
    }
    const enCok = Math.max(...ogeler.map((o) => o.sayi));
    for (const o of ogeler) {
      const satir = el("li");
      const ust = el("div", "ust");
      ust.appendChild(el("span", "", o.ad));
      ust.appendChild(el("b", "", sayiMetni(o.sayi)));
      satir.appendChild(ust);
      const iz = el("span", "iz");
      const dolgu = el("i");
      dolgu.style.width = Math.max(3, Math.round((o.sayi / enCok) * 100)) + "%";
      iz.appendChild(dolgu);
      satir.appendChild(iz);
      liste.appendChild(satir);
    }
  }

  // ------------------------------------------------------- anlık görüntü

  function kareIzleniyor() {
    return aktifGorunum === "kameralar" && Date.now() - sonEtkilesim < DINLEME_SURESI_MS;
  }

  /* Ekranda görünen (ya da yarım ekran yakınındaki) kutucukların kamera
     kimlikleri, `&kameralar=4,5` olarak: fabrika yalnız bunların anlık
     görüntüsünü gönderir (50-60 kamerada yük ekrandakilerle sınırlı kalsın).
     Büyütülmüş görüntünün kamerası da eklenir. Hiçbiri yoksa (ilk okumada
     kutucuklar henüz çizilmedi) ek BOŞ gider: site onu sorgusu hiç olmayan
     eski panodan ayırır ve "hepsini iste" işaretini koymaz. */
  function gorunenKameraSorgusu() {
    const yukseklik = window.innerHeight || document.documentElement.clientHeight;
    const pay = yukseklik * GORUNUR_PAY;
    const kimlikler = new Set();
    for (const kutu of kareKutulari.values()) {
      if (!kutu.kamera.id || kutu.dugme.hidden) continue;
      const sinir = kutu.dugme.getBoundingClientRect();
      if (!sinir.width || !sinir.height) continue;
      if (sinir.bottom >= -pay && sinir.top <= yukseklik + pay) kimlikler.add(kutu.kamera.id);
    }
    const acik = acikKare && $("foto-penceresi").open ? kareKutulari.get(acikKare) : null;
    if (acik && acik.kamera.id) kimlikler.add(acik.kamera.id);
    return "&kameralar=" + Array.from(kimlikler).join(",");
  }

  function kareAdresi(kimlik, zaman) {
    if (DEMO) return DEMO.kareAdresi(kimlik, zaman);
    return "/api/kare?kamera=" + kimlik + "&z=" + encodeURIComponent(zaman);
  }

  function kareYasi(zaman) {
    return zaman ? Math.max(0, (simdiMs() - Date.parse(zaman)) / 1000) : null;
  }

  function yasMetni(yas) {
    return yas < 3 ? "az önce" : kisaSure(yas) + " önce";
  }

  function kareAltMetni(veri, kimlikli, izleniyor, kareler) {
    if (baglantiDurumu(veri) !== "canli") return "Fabrikadan haber gelmediği için görüntü gelmiyor.";
    if (!kimlikli.length) {
      return (
        "Fabrika programı anlık görüntü göndermiyor. Programın uzak pano bağlantısı " +
        "güncellenince kameraların görüntüsü burada çıkar."
      );
    }
    if (!izleniyor) return "Görüntü beklemede: ekrana 10 dakikadır dokunulmadı.";
    if (!Object.keys(kareler).length) {
      return "Fabrika bir sonraki raporunda (en çok " + veri.rapor.aralik_sn + " saniye) göndermeye başlar.";
    }
    return "Görüntüye dokunun, büyür. Akıcı canlı görüntü fabrikadaki ekrandadır.";
  }

  function kameraAnahtari(k) {
    return k.id ? "id:" + k.id : "ad:" + k.ad;
  }

  /* Kutu kamera anahtarıyla bir kez kurulur ve yerinde güncellenir: resim
     yalnız yeni kare gelince yeniden istenir, eski kare yenisi inene kadar
     ekranda kalır (titremez). */
  function kareKutusu(k) {
    const kutu = { kamera: k, zaman: "" };
    kutu.dugme = el("button", "kare");
    kutu.dugme.type = "button";
    kutu.resim = el("img");
    kutu.resim.alt = "";
    kutu.resim.decoding = "async";
    kutu.resim.hidden = true;
    kutu.resim.addEventListener("load", function () {
      if (kutu.zaman) {
        kutu.resim.hidden = false;
        kutu.bos.hidden = true;
      }
    });
    kutu.resim.addEventListener("error", function () {
      // Kare istekle gösterim arasında silinmiş olabilir: bir sonraki kare bekler
      kutu.zaman = "";
      kutu.resim.hidden = true;
      kutu.bos.hidden = false;
      kutu.bosMetni.textContent = "Görüntü alınamadı";
    });
    kutu.bos = el("span", "kare-bos");
    kutu.bosSimge = simge("i-kamera");
    kutu.bos.appendChild(kutu.bosSimge);
    kutu.bosMetni = el("span");
    kutu.bos.appendChild(kutu.bosMetni);
    kutu.durum = el("span", "kare-durum");
    kutu.durum.appendChild(el("span", "nokta"));
    kutu.durumMetni = el("span");
    kutu.durum.appendChild(kutu.durumMetni);
    kutu.yavas = el("span", "kare-yavas", "Yavaş");
    // Sağ üstte kameranın sıra kodu (KAM 01), alttaki cam şeritte işlenen kare hızı
    kutu.kod = el("span", "kare-kod");
    const alt = el("span", "kare-alti");
    const adlar = el("span");
    kutu.ad = el("b");
    kutu.bolum = el("small");
    adlar.append(kutu.ad, kutu.bolum);
    const sag = el("span", "kare-sag");
    kutu.fps = el("span", "kare-fps");
    kutu.yas = el("span", "kare-yasi");
    sag.append(kutu.fps, kutu.yas);
    alt.append(adlar, sag);
    kutu.dugme.append(kutu.resim, kutu.bos, kutu.durum, kutu.kod, kutu.yavas, alt);
    kutu.dugme.addEventListener("click", function () {
      acikKare = kameraAnahtari(kutu.kamera);
      fotoGoster(kutu.zaman ? kutu.resim.src : "", kutu.kamera.ad, kareAciklamasi(kutu), {
        bos: kutu.bosMetni.textContent,
        detay: kareDetayi(kutu.kamera),
        simge: ["i-kamera", KAMERA_KUTUSU[kutu.kamera.durum] || ""],
      });
      // Kutu bir düğmedir: Yeniden bağla düğmesi kutuya değil pencereye konur
      kameraEylemiCiz(kutu.kamera);
    });
    return kutu;
  }

  /* Kamerayı yeniden bağlama (G70, 29.11.2026) yalnız yetkisi olana (yalnız
     Yönetici), bağlantı canlıyken, yönetim açık ve program işi bildiriyorsa,
     kimlikli ve pasif olmayan kamerada çıkar. Eski program: çıkmaz. */
  function kameraYenidenBaglanabilir(k) {
    const y = sonVeri && sonVeri.rapor && sonVeri.rapor.yonetim;
    return (
      yetkili("komut.kamera_yeniden_bagla") &&
      canliMi() &&
      !!(y && y.acik && (y.isler || []).includes("kamera_yeniden_bagla")) &&
      !!k.id &&
      k.durum !== "pasif"
    );
  }

  /* Büyütülmüş görüntünün altında "Yeniden bağla": çift dokunuşla, şifresiz.
     Pencere açılırken bir kez kurulur; tazeleme (kareKutusunuGuncelle) onu
     yeniden kurmaz. */
  function kameraEylemiCiz(k) {
    const kap = $("foto-eylem");
    temizle(kap);
    if (kameraYenidenBaglanabilir(k)) {
      const kutu = ciftDokunusluEylem({
        ikon: "i-yenile",
        etiket: "Yeniden bağla",
        ipucu: KAMERA_IPUCU,
        gonder: async function () {
          await mudahaleGonder({ tur: "kamera_yeniden_bagla", kamera_id: k.id });
          kutu.replaceWith(gonderildiDurumu("Fabrikaya gönderildi"));
          setTimeout(yukle, 1500);
        },
      });
      kap.appendChild(kutu);
    }
    kap.hidden = !kap.firstChild;
  }

  function kareDetayi(k) {
    const [durumAdi] = KAMERA_DURUMLARI[k.durum] || KAMERA_DURUMLARI.offline;
    const islenen =
      k.islenen_fps === null || k.islenen_fps === undefined
        ? "-"
        : ondalik(k.islenen_fps) + (k.hedef_fps ? " / " + ondalik(k.hedef_fps) : "") + " /sn";
    const okunan = k.okunan_fps === null || k.okunan_fps === undefined ? "-" : ondalik(k.okunan_fps) + " /sn";
    return [
      ["Durum", durumAdi + (k.yavas ? " · yavaş" : "")],
      ["İşlenen kare", islenen],
      ["Okunan kare", okunan],
    ];
  }

  function kareAciklamasi(kutu) {
    const yas = kutu.zaman ? kareYasi(kutu.zaman) : kutu.kamera.son_kare_yasi_sn;
    return [kutu.kamera.bolum, yas === null || yas === undefined ? "" : "görüntü " + yasMetni(yas)]
      .filter(Boolean)
      .join(" · ");
  }

  function kareBosMetni(veri, k, izleniyor) {
    if (baglantiDurumu(veri) !== "canli") return ["Fabrikadan haber yok", "i-kopuk"];
    if (k.durum === "pasif") return ["Kamera pasif", "i-kamera"];
    if (k.durum === "offline") return ["Kameradan görüntü gelmiyor", "i-kopuk"];
    if (k.durum === "connecting") return ["Yeniden bağlanıyor", "i-yenile"];
    if (!k.id) return ["Program görüntü göndermiyor", "i-kamera"];
    if (!izleniyor) return ["Görüntü beklemede", "i-saat"];
    return ["Görüntü bekleniyor", "i-kamera"];
  }

  function kareKutusunuGuncelle(veri, kutu, k, zaman, izleniyor) {
    kutu.kamera = k;
    kutu.ad.textContent = k.ad;
    kutu.bolum.textContent = k.bolum || "";
    // Tek satırlık şeritte uzun bölüm adı kısalır: tam adı üstüne gelince
    kutu.bolum.title = k.bolum || "";
    const [durumAdi, durumSinifi] = KAMERA_DURUMLARI[k.durum] || KAMERA_DURUMLARI.offline;
    kutu.durum.className = "kare-durum" + (durumSinifi ? " " + durumSinifi : "");
    kutu.durumMetni.textContent = durumAdi;
    if (!zaman) {
      kutu.zaman = "";
      kutu.resim.hidden = true;
      kutu.resim.removeAttribute("src");
    } else if (zaman !== kutu.zaman) {
      kutu.zaman = zaman;
      kutu.resim.src = kareAdresi(k.id, zaman);
      if (acikKare === kameraAnahtari(k) && $("foto-penceresi").open) fotoResmi(kutu.resim.src, "");
    }
    const [bosMetin, bosSimge] = kareBosMetni(veri, k, izleniyor);
    kutu.bos.hidden = !!kutu.zaman && !kutu.resim.hidden;
    kutu.bosMetni.textContent = bosMetin;
    kutu.bosSimge.firstChild.setAttribute("href", "#" + bosSimge);
    kutu.yavas.hidden = !(k.yavas && k.durum === "online");
    kutu.fps.textContent =
      k.durum === "online" && k.islenen_fps !== null && k.islenen_fps !== undefined
        ? ondalik(k.islenen_fps) + " kare/sn"
        : "";
    const yas = kutu.zaman ? kareYasi(kutu.zaman) : k.durum !== "pasif" ? k.son_kare_yasi_sn : null;
    const bayat = yas !== null && yas !== undefined && yas > KARE_BAYAT_SN;
    kutu.dugme.classList.toggle("bayat", bayat && !!kutu.zaman);
    kutu.yas.textContent = yas === null || yas === undefined ? "" : yasMetni(yas);
    // Bölüm şeritte kısalabilir: tam adı ekran okuyucu da duyar
    kutu.dugme.setAttribute(
      "aria-label",
      k.ad + (k.bolum ? ", " + k.bolum : "") + ", " + durumAdi + (kutu.zaman ? ", büyütmek için dokunun" : ", " + bosMetin)
    );
    if (acikKare === kameraAnahtari(k) && $("foto-penceresi").open) {
      $("foto-alt").textContent = kareAciklamasi(kutu);
      fotoDetayiCiz(kareDetayi(k));
      fotoBasligi(["i-kamera", KAMERA_KUTUSU[k.durum] || ""], null);
    }
  }

  function kameraSuz(k) {
    if (kameraSuzgeci === "canli") return k.durum === "online";
    if (kameraSuzgeci === "sorunlu") return k.durum !== "online" && k.durum !== "pasif";
    return true;
  }

  function kameraSuzgeciSec(suzgec) {
    kameraSuzgeci = suzgec;
    for (const cip of document.querySelectorAll("#kamera-cipleri .cip")) {
      secimiIsaretle(cip, cip.dataset.suzgec === suzgec);
    }
    if (sonVeri) kareleriCiz(sonVeri);
  }

  for (const cip of document.querySelectorAll("#kamera-cipleri .cip")) {
    cip.addEventListener("click", function () {
      kameraSuzgeciSec(this.dataset.suzgec);
    });
  }

  function kareleriCiz(veri) {
    const rapor = veri.rapor;
    const kameralar = rapor ? rapor.kameralar : [];
    // Pasif kamera görüntü vermez; kimliği olmayan kamerayı eski program gönderir
    const kimlikli = kameralar.filter((k) => k.id && k.durum !== "pasif");
    const izleniyor = kareIzleniyor();
    // Görüntü yalnız ?kare=1 ile gelen cevapta vardır; öbür cevapta kutular bekler
    const kareler = (izleniyor && veri.kareler) || {};
    $("kare-alt").textContent = rapor
      ? kareAltMetni(veri, kimlikli, izleniyor, kareler)
      : "Fabrikadan ilk rapor gelince kameralar burada görünür.";
    $("kare-surdur").hidden = izleniyor || !kimlikli.length || baglantiDurumu(veri) !== "canli";

    const sayilar = {
      hepsi: kameralar.length,
      canli: kameralar.filter((k) => k.durum === "online").length,
      sorunlu: rapor ? kopukKameraSayisi(rapor) : 0,
    };
    for (const sayac of document.querySelectorAll("[data-cip]")) {
      sayac.textContent = String(sayilar[sayac.dataset.cip]);
    }

    const izgara = $("kare-izgarasi");
    const gorunenler = new Set();
    let onceki = null;
    let sira = 0;
    for (const k of kameralar) {
      sira += 1;
      const anahtar = kameraAnahtari(k);
      let kutu = kareKutulari.get(anahtar);
      if (!kutu) {
        kutu = kareKutusu(k);
        kareKutulari.set(anahtar, kutu);
      }
      gorunenler.add(anahtar);
      // Rapordaki sırayla dizilir. Yerinde duran kutu taşınmaz: taşınan öğe odağı
      // kaybederdi (her tazelemede klavye odağı <body>'ye düşüyordu).
      const beklenen = onceki ? onceki.nextElementSibling : izgara.firstElementChild;
      if (kutu.dugme !== beklenen) izgara.insertBefore(kutu.dugme, beklenen);
      onceki = kutu.dugme;
      kutu.kod.textContent = "KAM " + String(sira).padStart(2, "0");
      kareKutusunuGuncelle(veri, kutu, k, k.id ? kareler[String(k.id)] || "" : "", izleniyor);
      kutu.dugme.hidden = !kameraSuz(k);
    }
    for (const [anahtar, kutu] of kareKutulari) {
      if (!gorunenler.has(anahtar)) {
        kutu.dugme.remove();
        kareKutulari.delete(anahtar);
      }
    }
    const gorunen = kameralar.filter(kameraSuz).length;
    $("kamera-bos").hidden = gorunen > 0;
    $("kamera-bos-baslik").textContent = kameralar.length ? "Bu süzgeçte kamera yok" : "Henüz kamera eklenmedi";
  }

  $("kare-surdur").addEventListener("click", function () {
    sonEtkilesim = Date.now();
    if (sonVeri) kareleriCiz(sonVeri);
    yukle();
  });

  // -------------------------------------------------- fotoğraf penceresi

  function fotoResmi(adres, bos) {
    const resim = $("foto-buyuk");
    if (adres) resim.src = adres;
    else resim.removeAttribute("src");
    resim.hidden = !adres;
    $("foto-bos").textContent = bos || "";
    $("foto-bos").hidden = !!adres;
    $("foto-yakinlik").hidden = !adres;
    $("foto-alani").classList.toggle("bos", !adres);
  }

  /* Başlığın solundaki simge kutusu (olayın önemi ya da kameranın durumu
     rengiyle) ve sağındaki durum rozeti; verilmezse saklanır. */
  function fotoBasligi(simgeBilgisi, rozetBilgisi) {
    const kutu = $("foto-simge");
    temizle(kutu);
    if (simgeBilgisi) kutu.appendChild(ikonKutu(simgeBilgisi[0], simgeBilgisi[1]));
    kutu.hidden = !simgeBilgisi;
    const yer = $("foto-rozet");
    temizle(yer);
    if (rozetBilgisi) yer.appendChild(rozet(rozetBilgisi[0], rozetBilgisi[1]));
    yer.hidden = !rozetBilgisi;
  }

  /* Olayın ayrıntı listesi (fotoğraf penceresinde yan panel) */
  function olayDetayi(o) {
    const detay = [];
    if (o.tur !== "sistem") detay.push(["Önem", o.onem_adi || "-"]);
    detay.push(["Süre", o.suruyor ? "Sürüyor" + (o.sure ? " · " + o.sure : "") : o.sure || "-"]);
    if (o.ayrinti) detay.push(["Ayrıntı", o.ayrinti]);
    detay.push(["Olay no", String(o.id)]);
    return detay;
  }

  /* Yakınlaştırma (04.12.2026): fotoğraf pencereye sığar; çubuktaki - / + ya da
     tekerlek, iki parmak ve çift dokunuşla büyür, büyükken sürükleyince kayar.
     Ölçek ve kayma CSSOM ile CSS değişkenine yazılır (CSP satır içi stil
     yasaklar). Kayma, resmin görünen kısmı alanın dışına kaçmayacak kadardır.
     Yeni fotoğrafta ve kapanışta sıfırlanır; aynı kameranın canlı yenilenen
     karesinde yakınlık korunur. */
  const YAKINLIK_EN_COK = 6;
  const YAKINLIK_ADIM = 1.5;
  const yakinlik = { olcek: 1, x: 0, y: 0 };

  function yakinlikSiniri() {
    const resim = $("foto-buyuk");
    const en = resim.clientWidth;
    const boy = resim.clientHeight;
    // object-fit: contain ile resmin alan içinde gerçekten kapladığı kutu
    const oran = resim.naturalWidth && resim.naturalHeight ? Math.min(en / resim.naturalWidth, boy / resim.naturalHeight) : 1;
    const gEn = resim.naturalWidth ? resim.naturalWidth * oran : en;
    const gBoy = resim.naturalHeight ? resim.naturalHeight * oran : boy;
    return {
      x: Math.max(0, (gEn * yakinlik.olcek - en) / 2),
      y: Math.max(0, (gBoy * yakinlik.olcek - boy) / 2),
    };
  }

  function yakinlikUygula() {
    const sinir = yakinlikSiniri();
    yakinlik.x = Math.min(sinir.x, Math.max(-sinir.x, yakinlik.x));
    yakinlik.y = Math.min(sinir.y, Math.max(-sinir.y, yakinlik.y));
    const resim = $("foto-buyuk");
    resim.style.setProperty("--foto-olcek", String(yakinlik.olcek));
    resim.style.setProperty("--foto-x", yakinlik.x + "px");
    resim.style.setProperty("--foto-y", yakinlik.y + "px");
    const yakin = yakinlik.olcek > 1.001;
    $("foto-alani").classList.toggle("yakin", yakin);
    const yuzde = Math.round(yakinlik.olcek * 100);
    $("foto-sigdir").textContent = "%" + yuzde;
    $("foto-sigdir").setAttribute("aria-label", "Ekrana sığdır, şu an yüzde " + yuzde);
    // disabled değil aria-disabled: düğme odağı kaybetmesin (klavyede art arda basılır)
    $("foto-uzaklas").setAttribute("aria-disabled", String(!yakin));
    $("foto-sigdir").setAttribute("aria-disabled", String(!yakin));
    $("foto-yakinlas").setAttribute("aria-disabled", String(yakinlik.olcek >= YAKINLIK_EN_COK - 0.001));
  }

  /* `merkez`: büyümenin sabit kalan noktası (ekran koordinatı); verilmezse alanın ortası */
  function yakinlastir(yeni, merkez) {
    const olcek = Math.min(YAKINLIK_EN_COK, Math.max(1, yeni));
    const alan = $("foto-alani").getBoundingClientRect();
    const fx = merkez ? merkez.x - (alan.left + alan.width / 2) : 0;
    const fy = merkez ? merkez.y - (alan.top + alan.height / 2) : 0;
    const k = olcek / yakinlik.olcek;
    yakinlik.x = fx - (fx - yakinlik.x) * k;
    yakinlik.y = fy - (fy - yakinlik.y) * k;
    yakinlik.olcek = olcek;
    if (olcek === 1) yakinlik.x = yakinlik.y = 0;
    yakinlikUygula();
  }

  function yakinlikSifirla() {
    yakinlik.olcek = 1;
    yakinlik.x = yakinlik.y = 0;
    yakinlikUygula();
  }

  function tamEkran(acik) {
    const pencere = $("foto-penceresi");
    pencere.classList.toggle("tam", acik);
    $("foto-buyut").setAttribute("aria-pressed", String(acik));
    $("foto-buyut").setAttribute("aria-label", acik ? "Tam ekrandan çık" : "Tam ekran");
    $("foto-buyut").title = acik ? "Tam ekrandan çık (F)" : "Tam ekran (F)";
    // Alan boyu değişti: kayma sınırı yeniden hesaplanır (yerleşim bitince)
    requestAnimationFrame(yakinlikUygula);
  }

  function dugmeEtkinMi(dugme) {
    return dugme.getAttribute("aria-disabled") !== "true";
  }
  $("foto-uzaklas").addEventListener("click", function () {
    if (dugmeEtkinMi(this)) yakinlastir(yakinlik.olcek / YAKINLIK_ADIM);
  });
  $("foto-yakinlas").addEventListener("click", function () {
    if (dugmeEtkinMi(this)) yakinlastir(yakinlik.olcek * YAKINLIK_ADIM);
  });
  $("foto-sigdir").addEventListener("click", function () {
    if (dugmeEtkinMi(this)) yakinlikSifirla();
  });
  $("foto-buyut").addEventListener("click", function () {
    tamEkran(!$("foto-penceresi").classList.contains("tam"));
  });
  // Canlı karede ya da tam ekranda resim boyu değişince kayma sınırı tazelenir
  $("foto-buyuk").addEventListener("load", yakinlikUygula);
  window.addEventListener("resize", function () {
    if ($("foto-penceresi").open) yakinlikUygula();
  });

  // Tekerlek (dokunmatik yüzeyde iki parmak sıkıştırma da ctrl+tekerlek gelir)
  $("foto-alani").addEventListener(
    "wheel",
    function (olay) {
      if ($("foto-buyuk").hidden) return;
      olay.preventDefault();
      const hiz = olay.ctrlKey ? 0.01 : 0.0015;
      const fark = olay.deltaMode === 1 ? olay.deltaY * 16 : olay.deltaY;
      this.classList.add("suruk");
      yakinlastir(yakinlik.olcek * Math.exp(-fark * hiz), { x: olay.clientX, y: olay.clientY });
      clearTimeout(yakinlik.tekerSure);
      yakinlik.tekerSure = setTimeout(() => this.classList.remove("suruk"), 120);
    },
    { passive: false }
  );

  // Sürükleme ve iki parmak: Pointer Events. Tek parmak yalnız büyükken kaydırır
  // (1x'te pencere dikey kayabilsin diye alan touch-action: pan-y).
  const parmaklar = new Map();
  let sikistirma = null;
  let surukleme = null;
  let sonDokunus = null;

  function parmakOrtasi() {
    const [a, b] = [...parmaklar.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, uzaklik: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function suruklemeBaslat(nokta) {
    surukleme = { x: nokta.x, y: nokta.y, kx: yakinlik.x, ky: yakinlik.y };
  }

  $("foto-alani").addEventListener("pointerdown", function (olay) {
    if ($("foto-buyuk").hidden || (olay.pointerType === "mouse" && olay.button !== 0)) return;
    parmaklar.set(olay.pointerId, { x: olay.clientX, y: olay.clientY });
    if (parmaklar.size === 2) {
      const orta = parmakOrtasi();
      sikistirma = { uzaklik: orta.uzaklik || 1, olcek: yakinlik.olcek, x: orta.x, y: orta.y };
      surukleme = null;
    } else if (parmaklar.size === 1 && yakinlik.olcek > 1) {
      suruklemeBaslat(parmaklar.get(olay.pointerId));
    } else {
      return;
    }
    this.setPointerCapture(olay.pointerId);
    this.classList.add("suruk");
  });

  $("foto-alani").addEventListener("pointermove", function (olay) {
    if (!parmaklar.has(olay.pointerId)) return;
    parmaklar.set(olay.pointerId, { x: olay.clientX, y: olay.clientY });
    if (sikistirma && parmaklar.size === 2) {
      const orta = parmakOrtasi();
      // Parmak ortası kayarsa resim de kayar, aralık açılırsa büyür
      yakinlik.x += orta.x - sikistirma.x;
      yakinlik.y += orta.y - sikistirma.y;
      sikistirma.x = orta.x;
      sikistirma.y = orta.y;
      yakinlastir((sikistirma.olcek * orta.uzaklik) / sikistirma.uzaklik, orta);
    } else if (surukleme) {
      yakinlik.x = surukleme.kx + (olay.clientX - surukleme.x);
      yakinlik.y = surukleme.ky + (olay.clientY - surukleme.y);
      yakinlikUygula();
    }
  });

  function parmakBirak(olay) {
    if (!parmaklar.has(olay.pointerId)) return;
    const ilk = parmaklar.get(olay.pointerId);
    parmaklar.delete(olay.pointerId);
    if (parmaklar.size === 1) {
      // Sıkıştırmadan tek parmak kaldı: kaldığı yerden sürüklemeye geçer
      sikistirma = null;
      if (yakinlik.olcek > 1) suruklemeBaslat([...parmaklar.values()][0]);
      return;
    }
    if (parmaklar.size) return;
    sikistirma = surukleme = null;
    $("foto-alani").classList.remove("suruk");
    // Dokunmatikte çift dokunuş (dblclick dokunmada her tarayıcıda gelmez)
    if (olay.type === "pointerup" && olay.pointerType !== "mouse") {
      const simdi = Date.now();
      if (sonDokunus && simdi - sonDokunus.zaman < 320 && Math.hypot(ilk.x - sonDokunus.x, ilk.y - sonDokunus.y) < 30) {
        fotoCiftDokunus(ilk);
        sonDokunus = null;
      } else {
        sonDokunus = { zaman: simdi, x: ilk.x, y: ilk.y };
      }
    }
  }
  $("foto-alani").addEventListener("pointerup", parmakBirak);
  $("foto-alani").addEventListener("pointercancel", parmakBirak);

  // Adı onay işlevi ciftDokunus'tan ayrı: aynı kapsamda iki bildirim sonrakini kazandırır
  // ve onaylı bütün karar düğmelerini bozar (test_sayfalar)
  function fotoCiftDokunus(nokta) {
    if ($("foto-buyuk").hidden) return;
    if (yakinlik.olcek > 1) yakinlikSifirla();
    else yakinlastir(2.5, nokta);
  }
  $("foto-alani").addEventListener("dblclick", function (olay) {
    fotoCiftDokunus({ x: olay.clientX, y: olay.clientY });
  });

  // Klavye: + / - / 0 ve F (inceleme kısayolları ok tuşları, D ve Y'dir)
  document.addEventListener("keydown", function (olay) {
    const pencere = $("foto-penceresi");
    if (!pencere.open || olay.altKey || olay.ctrlKey || olay.metaKey) return;
    if (olay.target && /^(INPUT|TEXTAREA|SELECT)$/.test(olay.target.tagName)) return;
    const tus = olay.key;
    if (tus === "f" || tus === "F") {
      if (!olay.repeat) tamEkran(!pencere.classList.contains("tam"));
    } else if ($("foto-buyuk").hidden) {
      return;
    } else if (tus === "+" || tus === "=") {
      yakinlastir(yakinlik.olcek * YAKINLIK_ADIM);
    } else if (tus === "-" || tus === "_") {
      yakinlastir(yakinlik.olcek / YAKINLIK_ADIM);
    } else if (tus === "0") {
      yakinlikSifirla();
    } else {
      return;
    }
    olay.preventDefault();
  });

  // Tam ekrandayken Esc önce tam ekrandan çıkar, ikinci Esc pencereyi kapatır
  $("foto-penceresi").addEventListener("cancel", function (olay) {
    if (this.classList.contains("tam")) {
      olay.preventDefault();
      tamEkran(false);
    }
  });

  function fotoDetayiCiz(detay) {
    const liste = $("foto-detay");
    temizle(liste);
    for (const [ad, deger] of detay || []) {
      const satir = el("div");
      satir.appendChild(el("dt", "", ad));
      satir.appendChild(el("dd", "", deger));
      liste.appendChild(satir);
    }
    liste.hidden = !(detay && detay.length);
  }

  function fotoGoster(adres, baslik, aciklama, ek) {
    fotoResmi(adres, ek && ek.bos);
    yakinlikSifirla();
    $("foto-buyuk").alt = baslik;
    $("foto-baslik").textContent = baslik;
    $("foto-alt").textContent = aciklama;
    fotoDetayiCiz(ek && ek.detay);
    fotoBasligi(ek && ek.simge, ek && ek.rozet);
    fotoEylemiCiz(null);
    const pencere = $("foto-penceresi");
    if (!pencere.open) pencere.showModal();
  }

  /* Bekleyen ihlalin fotoğrafı açıkken Doğru alarm / Yanlış alarm fotoğrafın
     altında da durur: kanıta bakıp aynı yerde karar verilir. Satırdaki
     denetim önbellekte (inceleKontrolu) ve tazelemede satıra geri taşınır;
     pencere kendi kopyasını kurar. Kalıcı sakla karardan sonra çıkar. */
  function fotoEylemiCiz(o) {
    const kap = $("foto-eylem");
    temizle(kap);
    if (o && inceleGosterilsin(o) && !inceleDurum.has(String(o.id))) kap.appendChild(inceleKutusuKur(o));
    // Kalıcı saklama da (G70): pencere kendi kopyasını kurar
    if (o && saklaGosterilsin(o)) {
      kap.appendChild(saklaGonderildi(o) ? gonderildiDurumu("Kalıcı saklamaya gönderildi") : saklaKutusuKur(o));
    }
    kap.hidden = !kap.firstChild;
  }

  $("foto-kapat").addEventListener("click", function () {
    $("foto-penceresi").close();
  });
  // Karartılmış zemine dokununca kapanır (pencerenin içi tamamen dolu)
  $("foto-penceresi").addEventListener("click", function (olay) {
    if (olay.target === this) this.close();
  });
  $("foto-penceresi").addEventListener("close", function () {
    acikKare = null;
    $("foto-buyuk").removeAttribute("src");
    yakinlikSifirla();
    if (this.classList.contains("tam")) tamEkran(false);
    if (inceleme) {
      inceleme = null;
      this.classList.remove("inceleme");
      $("inceleme-gezinti").hidden = true;
      $("foto-eylem").dataset.imza = "";
      incelemeDugmesiniCiz();
      if (!$("inceleme-bandi").hidden) $("inceleme-ac").focus();
    }
    fotoEylemiCiz(null);
  });

  // -------------------------------------------------------------- olaylar

  function olaySuzgeciSec(tur, bekleyen) {
    const turDegisti = tur !== olayTuru;
    olayTuru = tur;
    yalnizBekleyen = bekleyen;
    for (const d of document.querySelectorAll("#olay-segmenti button")) {
      secimiIsaretle(d, d.dataset.tur === tur);
    }
    $("bekleyen-cipi").setAttribute("aria-pressed", String(bekleyen));
    if (sonVeri && sonVeri.rapor) olaylariCiz(sonVeri.rapor);
    // Tümü / İhlal / Sistem dilimi arşivi de süzer
    if (arsivAcik && turDegisti) arsivSuzgeciniDegistir({});
  }

  for (const dugme of document.querySelectorAll("#olay-segmenti button")) {
    dugme.addEventListener("click", function () {
      olaySuzgeciSec(this.dataset.tur, yalnizBekleyen);
    });
  }
  $("bekleyen-cipi").addEventListener("click", function () {
    olaySuzgeciSec(olayTuru, !yalnizBekleyen);
  });

  function olayAciklamasi(o) {
    return [o.yer, tarihSaatMetni(o.zaman)].filter(Boolean).join(" · ");
  }

  function olayFotoEki(o) {
    return { detay: olayDetayi(o), simge: olaySimgesi(o), rozet: o.tur === "sistem" ? null : olayDurumBilgisi(o) };
  }

  function fotoAc(o) {
    acikKare = null;
    fotoGoster(DEMO ? DEMO.fotoAdresi(o.id) : "/api/foto?olay=" + o.id, o.baslik, olayAciklamasi(o), olayFotoEki(o));
    fotoEylemiCiz(o);
  }

  /* `arsiv`: arşivden gelen satır (Arşiv ve Olaylar'da son 20'nin altı). Kanıtın
     küçüğü yerine "Fotoğraf" düğmesi durur: kaydırdıkça yüzlerce fotoğraf inmesin.
     Bekleyen ihlalde karar düğmeleri burada da çıkar (sunucu olayı arşivde bulur). */
  function olaySatiri(o, arsiv) {
    const satir = el("li", "olay-satiri");
    const sistem = o.tur === "sistem";
    const [ikon, ton] = olaySimgesi(o);
    satir.appendChild(ikonKutu(ikon, ton));

    const govde = el("div", "olay-govde");
    const ust = el("div", "olay-ust");
    ust.appendChild(el("b", "", o.baslik));
    if (!sistem && o.onem_adi) ust.appendChild(rozet(o.onem_adi, ONEM_ROZETI[o.onem] || ""));
    if (o.suruyor && o.durum === "new") {
      ust.appendChild(rozet("Sürüyor" + (o.sure ? " · " + o.sure : ""), "tehlike", true, true));
    }
    govde.appendChild(ust);
    govde.appendChild(o.yer ? yerOgesi("", o.yer) : el("span", "", "Sistem"));
    if (o.ayrinti) govde.appendChild(el("span", "", o.ayrinti));
    satir.appendChild(govde);

    const sag = el("div", "olay-sag");
    sag.appendChild(zamanOgesi(o.zaman, true));
    const durum = sistem ? null : olayDurumBilgisi(o);
    if (durum) sag.appendChild(rozet(durum[0], durum[1]));
    satir.appendChild(sag);

    if (arsiv) {
      if (o.foto && o.id) {
        const alti = el("div", "olay-alti");
        const dugme = el("button", "dugme ikincil kucuk arsiv-foto");
        dugme.type = "button";
        dugme.setAttribute("aria-label", "Kanıt fotoğrafını aç: " + o.baslik);
        dugme.append(simge("i-foto"), el("span", "", "Fotoğraf"));
        dugme.addEventListener("click", function () {
          acikKare = null;
          fotoGoster(DEMO ? DEMO.fotoAdresi(o.id) : "/api/foto?olay=" + o.id, o.baslik, olayAciklamasi(o), olayFotoEki(o));
        });
        alti.appendChild(dugme);
        satir.appendChild(alti);
      }
      const incele = inceleGosterilsin(o);
      const sakla = saklaGosterilsin(o);
      if (incele || sakla) {
        const alti = satir.querySelector(".olay-alti") || satir.appendChild(el("div", "olay-alti"));
        if (incele) alti.appendChild(inceleKontrolu(o));
        if (sakla) alti.appendChild(saklaKontrolu(o));
      }
      eskiSatirlari.set(olayAnahtari(o), { satir: satir, o: o });
      return satir;
    }
    // Kanıt fotoğrafının küçüğü: masaüstünde sağda, telefonda satırın başında
    // (pano.css .olay-satiri). Ekran okuyucu önce olayın adını duysun diye
    // gövdeden sonra gelir.
    if (o.foto && o.id) {
      satir.classList.add("fotolu");
      satir.appendChild(fotoKucuk(o));
    }
    const incele = inceleGosterilsin(o);
    const sakla = saklaGosterilsin(o);
    if (incele || sakla) {
      const alti = el("div", "olay-alti");
      if (incele) alti.appendChild(inceleKontrolu(o));
      if (sakla) alti.appendChild(saklaKontrolu(o));
      satir.appendChild(alti);
    }
    return satir;
  }

  function fotoHatasiTaze(kimlik) {
    const hata = fotoHatalari.get(kimlik);
    return !!hata && Date.now() - hata < FOTO_YENIDEN_MS;
  }

  /* Kanıt fotoğrafının küçüğü; dokununca büyür. Liste her tazelemede yeniden
     kurulur ama küçük fotoğraf aynı öğedir (yeni satıra taşınır): resim
     yeniden inmez, ekran titremez. Gelmeyen fotoğraf FOTO_YENIDEN_MS
     geçmeden yeniden istenmez. */
  function fotoKucuk(o) {
    const hazir = fotoKucukleri.get(o.id);
    if (hazir) return hazir;
    if (fotoHatasiTaze(o.id)) return el("span", "foto-yok", "Fotoğraf alınamadı");
    const adres = DEMO ? DEMO.fotoAdresi(o.id) : "/api/foto?olay=" + o.id;
    const dugme = el("button", "olay-foto");
    dugme.type = "button";
    dugme.setAttribute("aria-label", "Kanıt fotoğrafını büyüt: " + o.baslik);
    const resim = el("img");
    resim.alt = "";
    resim.width = 160;
    resim.height = 90;
    resim.loading = "lazy";
    resim.addEventListener("error", function () {
      fotoHatalari.set(o.id, Date.now());
      fotoKucukleri.delete(o.id);
      dugme.replaceWith(el("span", "foto-yok", "Fotoğraf alınamadı"));
    });
    resim.src = adres;
    dugme.appendChild(resim);
    dugme.addEventListener("click", function () {
      fotoAc(o);
    });
    fotoKucukleri.set(o.id, dugme);
    return dugme;
  }

  /* İnceleme düğmeleri yalnız son raporda durumu "new" olan ihlal satırında,
     yalnız operatör/yönetici hesaplarında ve bağlantı canlıyken çıkar
     (docs/19 §3.5, §3.9). */
  function inceleGosterilsin(o) {
    return o.tur === "ihlal" && o.id && o.durum === "new" && inceleyebilir() && canliMi();
  }

  /* Gönderilen işaretin durumu ve çift dokunuş hali tazelemede silinmesin diye
     denetim öğesi fotoKucukleri gibi önbelleğe alınır (olaylariCiz yeniden kurar). */
  function inceleKontrolu(o) {
    const anahtar = String(o.id);
    const gonderim = inceleDurum.get(anahtar);
    if (gonderim !== undefined && simdiMs() - gonderim > INCELE_BEKLEME_MS) {
      inceleDurum.delete(anahtar);
      inceleGecti.add(anahtar); // sonuç gelmedi: düğmeler geri gelir
      inceleKutulari.delete(anahtar);
    }
    let kutu = inceleKutulari.get(anahtar);
    if (kutu) return kutu;
    kutu = inceleKutusuKur(o);
    inceleKutulari.set(anahtar, kutu);
    return kutu;
  }

  function inceleKutusuKur(o) {
    const anahtar = String(o.id);
    if (inceleDurum.has(anahtar)) {
      const kutu = el("span", "incele-durum");
      kutu.setAttribute("role", "status");
      kutu.appendChild(simge("i-tamam"));
      kutu.appendChild(el("span", "", "Fabrikaya gönderildi"));
      return kutu;
    }
    const kutu = el("div", "incele-kutusu");
    if (inceleGecti.has(anahtar)) {
      kutu.appendChild(el("p", "incele-not", "Sonuç gelmedi; Müdahale ekranındaki son müdahalelere bakın."));
    }
    const satir = el("div", "incele-satiri");
    satir.appendChild(inceleDugmesi(o, "reviewed", "Doğru alarm", "i-onay", kutu));
    satir.appendChild(inceleDugmesi(o, "false_alarm", "Yanlış alarm", "i-kapat", kutu));
    kutu.appendChild(satir);
    kutu.appendChild(el("p", "hata incele-hatasi"));
    return kutu;
  }

  /* Çift dokunuş: ilk dokunuş sorar, ikincisi gönderir (cepte yanlış işaret
     olmasın). Soru 4 saniye sonra kendiliğinden kalkar. */
  function inceleDugmesi(o, karar, etiket, ikon, kutu) {
    const dugme = el("button", "dugme ikincil");
    dugme.type = "button";
    dugme.appendChild(simge(ikon));
    dugme.appendChild(el("span", "", etiket));
    dugme.addEventListener("click", function () {
      if (ciftDokunus(dugme, "Emin misiniz?", kutu)) inceleGonder(o, karar, dugme);
    });
    return dugme;
  }

  async function inceleGonder(o, karar, dugme) {
    const kutu = dugme.closest(".incele-kutusu, .tespit");
    const hata = kutu.querySelector(".incele-hatasi");
    if (hata) hata.textContent = "";
    for (const d of kutu.querySelectorAll("button")) d.disabled = true;
    try {
      const komut = await mudahaleGonder({ tur: "olay_incele", olay_id: o.id, olay_zaman: o.zaman, karar: karar });
      inceleDurum.set(String(o.id), simdiMs());
      inceleGecti.delete(String(o.id));
      inceleKutulari.delete(String(o.id));
      eskiKarariIzle(o, komut, karar);
      // Fotoğraf penceresinden gönderildiyse pencere kapanır: satır artık
      // "Fabrikaya gönderildi" der, ilerleyiş bildirimde izlenir
      if (kutu.closest("#foto-penceresi")) $("foto-penceresi").close();
      if (sonVeri && sonVeri.rapor) {
        olaylariCiz(sonVeri.rapor);
        tespitleriCiz(sonVeri.rapor); // tespit kartından gönderildiyse kart kapanır
      }
      setTimeout(yukle, 1500);
    } catch (e) {
      for (const d of kutu.querySelectorAll("button")) d.disabled = false;
      if (hata) hata.textContent = e.message;
    }
  }

  /* Kalıcı saklama (G70, 29.11.2026) yalnız son rapordaki ihlalde, yetkisi
     olana, bağlantı canlıyken ve program işi bildiriyorsa çıkar. Durum serbest:
     incelenmiş ihlal de saklanır. Eski program (isler'de yok): denetim çıkmaz. */
  function saklanabilir(o) {
    const m = sonVeri && sonVeri.rapor && sonVeri.rapor.mudahale;
    return (
      o.tur === "ihlal" &&
      !!o.id &&
      yetkili("komut.olay_dondur") &&
      canliMi() &&
      !!(m && m.acik && (m.isler || []).includes("olay_dondur"))
    );
  }

  /* Sade akış: bekleyen ihlalde önce karar (Doğru alarm / Yanlış alarm), Kalıcı
     sakla karardan sonra çıkar. Fabrika kalıcı saklamadaki olayın kararını
     siteden almaz; sıra böylece kendiliğinden doğru kalır. Karar veremeyen ama
     saklayabilen hesap (özel yetki) bekleyen olayda da görür. */
  function saklaGosterilsin(o) {
    return saklanabilir(o) && (o.durum !== "new" || !inceleyebilir());
  }

  /* Rapor saklama durumunu taşımaz: gönderilen olay INCELE_BEKLEME_MS boyunca
     "gönderildi" der, sonra düğme geri gelir (sonuç bildirimde ve Müdahale'de). */
  function saklaGonderildi(o) {
    const anahtar = String(o.id);
    const an = saklaDurum.get(anahtar);
    if (an === undefined) return false;
    if (simdiMs() - an <= INCELE_BEKLEME_MS) return true;
    saklaDurum.delete(anahtar);
    return false;
  }

  function gonderildiDurumu(metin) {
    const kutu = el("span", "incele-durum");
    kutu.setAttribute("role", "status");
    kutu.appendChild(simge("i-tamam"));
    kutu.appendChild(el("span", "", metin));
    return kutu;
  }

  /* Satırdaki denetim kimlikle önbellekte: liste yeniden kurulunca aynı öğe geri
     takılır, açık onay silinmez (inceleKontrolu gibi). */
  function saklaKontrolu(o) {
    const anahtar = String(o.id);
    if (saklaGonderildi(o)) {
      saklaKutulari.delete(anahtar);
      return gonderildiDurumu("Kalıcı saklamaya gönderildi");
    }
    let kutu = saklaKutulari.get(anahtar);
    if (kutu) return kutu;
    kutu = saklaKutusuKur(o);
    saklaKutulari.set(anahtar, kutu);
    return kutu;
  }

  /* Kalıcı sakla: çift dokunuşla, şifresiz (giriş yapmış hesap yeter). `ek`
     eskiden penceredeki kopyanın kimlik ekiydi; düğmenin kimliği yoktur. */
  function saklaKutusuKur(o) {
    const kutu = ciftDokunusluEylem({
      ikon: "i-kilit",
      etiket: "Kalıcı sakla",
      ipucu: SAKLA_IPUCU,
      gonder: async function () {
        await mudahaleGonder({ tur: "olay_dondur", olay_id: o.id, olay_zaman: o.zaman });
        saklaDurum.set(String(o.id), simdiMs());
        saklaKutulari.delete(String(o.id));
        eskiSatiriYenile(o);
        // Penceredeki kopya yerinde "gönderildi" der; satır aşağıda yeniden kurulur
        if (kutu.closest("#foto-penceresi")) kutu.replaceWith(gonderildiDurumu("Kalıcı saklamaya gönderildi"));
        if (sonVeri && sonVeri.rapor) olaylariCiz(sonVeri.rapor);
        setTimeout(yukle, 1500);
      },
    });
    return kutu;
  }

  /* Tek düğmelik satır içi eylem (kalıcı saklama, kamerayı yeniden bağlama):
     ilk dokunuş "Emin misiniz?" diye sorar, ikincisi gönderir (İnceleme
     düğmeleriyle aynı). `s.gonder()` hata atarsa metni düğmenin altına yazılır.
     Bütün metinler textContent ile (el); fabrikadan gelen hiçbir metin HTML
     olarak yazılmaz. */
  function ciftDokunusluEylem(s) {
    const kutu = el("div", "incele-kutusu tek-eylem");
    const dugme = el("button", "dugme ikincil");
    dugme.type = "button";
    dugme.title = s.ipucu;
    dugme.appendChild(simge(s.ikon));
    dugme.appendChild(el("span", "", s.etiket));
    const hata = el("p", "hata incele-hatasi");
    hata.setAttribute("role", "alert");
    kutu.append(dugme, hata);
    dugme.addEventListener("click", async function () {
      hata.textContent = "";
      if (!ciftDokunus(dugme, "Emin misiniz?", kutu)) return;
      dugme.disabled = true;
      try {
        await s.gonder();
      } catch (e) {
        hata.textContent = e.message;
      } finally {
        dugme.disabled = false;
      }
    });
    return kutu;
  }

  function olayGunu(o) {
    if (!o.zaman) return "Tarihsiz";
    const gun = gunEtiketi(o.zaman);
    if (!gun) return "Bugün";
    return gun === "dün" ? "Dün" : gunMetni(o.zaman);
  }

  function olaylariCiz(rapor) {
    genelOlaylariCiz(rapor);
    const bekleyen = bekleyenOlaylar(rapor).length;
    $("bekleyen-sayisi").textContent = String(bekleyen);
    const kap = $("olay-gruplari");
    const gorunen = rapor.son_olaylar.filter(
      (o) =>
        (olayTuru === "hepsi" || o.tur === olayTuru) &&
        (!yalnizBekleyen || (o.tur === "ihlal" && o.durum === "new"))
    );
    // Liste yalnız gösterdiği bir şey değişince yeniden kurulur: aynıysa
    // dokunulmaz (odak ve ekran okuyucunun yeri korunur)
    const imza = JSON.stringify([
      olayTuru,
      yalnizBekleyen,
      gorunen.map((o) => [
        o.id, o.tur, o.durum, o.durum_adi, o.foto, o.suruyor, o.sure, o.onem, o.onem_adi,
        o.baslik, o.yer, o.ayrinti, o.zaman, olayGunu(o), inceleGosterilsin(o),
        fotoHatasiTaze(o.id), fotoKucukleri.has(o.id), saklaGosterilsin(o), saklaGonderildi(o),
      ]),
    ]);
    eskiyiEsle(rapor);
    eskiKararlariniIsle();
    if (kap.dataset.imza === imza) return;
    kap.dataset.imza = imza;
    odagiKoru(kap, function () {
      olayGruplariniKur(kap, gorunen);
    });
    eskiBasliklari();
    $("olay-bos").hidden = gorunen.length > 0 || eski.olaylar.length > 0;
    $("olay-bos-baslik").textContent = yalnizBekleyen ? "İnceleme bekleyen ihlal yok" : "Bu türde olay yok";
    $("olay-bos-metni").textContent = yalnizBekleyen ? "Hepsi işaretlendi." : "Son 90 günde.";
    // Listeden düşen ya da artık "new" olmayan olayın önbelleği unutulur
    for (const [anahtar, dugme] of fotoKucukleri) {
      if (!dugme.isConnected) fotoKucukleri.delete(anahtar);
    }
    for (const [anahtar, kutu] of inceleKutulari) {
      if (!kutu.isConnected) inceleKutulari.delete(anahtar);
    }
    for (const [anahtar, kutu] of saklaKutulari) {
      if (!kutu.isConnected) saklaKutulari.delete(anahtar);
    }
    incelemeDugmesiniCiz();
    if (inceleme) incelemeyiCiz(false);
  }

  // "YYYY-AA-GG": sunucunun gün sayılarının anahtarı (arsiv.gunler)
  function gunAnahtari(o) {
    return o.zaman ? gunMetni(o.zaman).split(".").reverse().join("-") : "";
  }

  function olayAnahtari(o) {
    return o.id + "|" + o.zaman;
  }

  function olayGrubuKur(o) {
    const bolum = el("section", "olay-grubu");
    const gun = olayGunu(o);
    bolum.dataset.gun = gun;
    bolum.dataset.anahtar = gunAnahtari(o);
    bolum.setAttribute("aria-label", gun);
    bolum.append(el("h2"), el("ul"));
    return bolum;
  }

  // Başlık: "Dün · 43 olay"; sayı sunucunun bütün gün sayısıdır (biliniyorsa)
  function grupBasligi(bolum, gunler, ek) {
    const satir = bolum.lastElementChild.childElementCount + (ek || 0);
    const sayi = Math.max(satir, (gunler && gunler[bolum.dataset.anahtar]) || 0);
    yaz(bolum.firstElementChild, bolum.dataset.gun + " · " + sayi + " olay");
  }

  /* Olaylar güne göre gruplanır (Bugün, Dün, 21.10.2026 ...). `ekle`: liste
     silinmez, sona eklenir (kaydırarak yükleme; var olan satıra dokunulmaz). */
  function olayGruplariniKur(kap, gorunen, arsiv, ekle, gunler) {
    if (!ekle) temizle(kap);
    const degisen = new Set();
    let bolum = kap.lastElementChild;
    for (const o of gorunen) {
      if (!bolum || bolum.dataset.gun !== olayGunu(o)) {
        bolum = olayGrubuKur(o);
        kap.appendChild(bolum);
      }
      bolum.lastElementChild.appendChild(olaySatiri(o, arsiv));
      degisen.add(bolum);
    }
    for (const b of degisen) grupBasligi(b, gunler);
  }

  // ------------------------------------------------- kaydırarak yükleme

  /* Olaylar'da rapor son 20 olayı taşır; altı arşivden imleçle, sayfa sayfa
     eklenir (GET /api/durum?arsiv=1&imlec=...). Liste yeniden kurulmaz: yalnız
     eklenir. Yeni olay gelip son 20'den düşen olay eskilerin başına geçer. */
  const eski = {
    olaylar: [],
    anahtarlar: new Set(),
    gunler: {},
    imlec: null,
    basladi: false,
    bitti: false,
    yukleniyor: false,
    hata: "",
    suzgec: "",
    sira: 0,
    canli: [],
  };
  const eskiSatirlari = new Map(); // olay anahtarı -> { satir, o } (arşivden gelen satırlar)
  const eskiKararlar = new Map(); // komut kimliği -> { o, karar }

  function eskiSuzgeci() {
    return olayTuru + "|" + yalnizBekleyen;
  }

  function eskiUyar(o) {
    return (olayTuru === "hepsi" || o.tur === olayTuru) && (!yalnizBekleyen || (o.tur === "ihlal" && o.durum === "new"));
  }

  function eskiSifirla() {
    Object.assign(eski, { olaylar: [], anahtarlar: new Set(), gunler: {}, imlec: null, basladi: false, bitti: false, hata: "" });
    eski.sira++;
    eski.suzgec = eskiSuzgeci();
    temizle($("olay-eski"));
    devamCiz($("olay-devam"), eski, false);
    eskiSatirlariniTemizle();
    kaydirildi = false;
  }

  function eskiSatirlariniTemizle() {
    for (const [anahtar, kayit] of eskiSatirlari) if (!kayit.satir.isConnected) eskiSatirlari.delete(anahtar);
  }

  /* Her tazelemede: süzgeç değiştiyse eskiler sıfırlanır; son 20'den düşen olay
     (yeni olay geldi) eskilerin başına alınır, arada boşluk kalmaz. */
  function eskiyiEsle(rapor) {
    if (eski.suzgec !== eskiSuzgeci()) eskiSifirla();
    const simdiki = new Set(rapor.son_olaylar.map(olayAnahtari));
    if (eski.basladi) {
      const dusen = eski.canli.filter((o) => !simdiki.has(olayAnahtari(o)) && !eski.anahtarlar.has(olayAnahtari(o)) && eskiUyar(o));
      if (dusen.length) {
        for (const o of dusen) eski.anahtarlar.add(olayAnahtari(o));
        eski.olaylar = dusen.concat(eski.olaylar);
        odagiKoru($("olay-eski"), function () {
          olayGruplariniKur($("olay-eski"), eski.olaylar, true, false, eski.gunler);
        });
      }
    }
    eski.canli = rapor.son_olaylar.slice();
  }

  async function eskiYukle() {
    const rapor = sonVeri && sonVeri.rapor;
    if (!rapor || eski.yukleniyor || eski.bitti || eski.hata || arsivAcik || aktifGorunum !== "olaylar") return;
    if (!$("olay-gruplari").dataset.imza) return; // son 20 daha çizilmedi (dip yalnız boş ekranda görünür)
    if (eski.suzgec !== eskiSuzgeci()) eskiSifirla();
    if (!eski.basladi) {
      // Son 20'nin en eskisinin saniyesinden (dahil; aynı olay ikilenmez)
      const son = rapor.son_olaylar[rapor.son_olaylar.length - 1];
      const an = son && Date.parse(son.zaman);
      eski.imlec = Math.floor((an || Date.now() + 60000) / 1000) + ":0";
      eski.basladi = true;
      eski.canli = rapor.son_olaylar.slice();
    }
    const sira = eski.sira;
    const p = new URLSearchParams({ arsiv: "1", donem: "90", imlec: eski.imlec });
    if (yalnizBekleyen) {
      p.set("tur", "ihlal");
      p.set("durum", "new");
    } else if (olayTuru !== "hepsi") p.set("tur", olayTuru);
    eski.yukleniyor = true;
    devamCiz($("olay-devam"), eski, false);
    try {
      const a = await arsivIste(p);
      if (sira !== eski.sira) return;
      const canli = new Set(rapor.son_olaylar.map(olayAnahtari));
      const yeni = a.olaylar.filter((o) => !canli.has(olayAnahtari(o)) && !eski.anahtarlar.has(olayAnahtari(o)));
      for (const o of yeni) eski.anahtarlar.add(olayAnahtari(o));
      Object.assign(eski.gunler, a.gunler || {});
      eski.olaylar = eski.olaylar.concat(yeni);
      eski.imlec = a.imlec;
      eski.bitti = !a.imlec;
      olayGruplariniKur($("olay-eski"), yeni, true, true, eski.gunler);
      eskiBasliklari();
      $("olay-bos").hidden = !!$("olay-gruplari").childElementCount || eski.olaylar.length > 0;
      incelemeDugmesiniCiz();
    } catch (hata) {
      if (sira === eski.sira) eski.hata = hata.message;
    } finally {
      if (sira === eski.sira) {
        eski.yukleniyor = false;
        devamCiz($("olay-devam"), eski, false);
        if (!eski.hata && !eski.bitti) dipiIzle($("olay-devam"));
      }
    }
  }

  /* Eskilerin ilk günü son 20'nin son günüyle aynıysa ayrı başlık çıkmaz; üstteki
     başlık bütün günü sayar. */
  function eskiBasliklari() {
    const ust = $("olay-gruplari").lastElementChild;
    const alt = $("olay-eski").firstElementChild;
    const ayni = !!ust && !!alt && ust.dataset.gun === alt.dataset.gun;
    if (alt) alt.firstElementChild.hidden = ayni;
    if (ust) grupBasligi(ust, ayni ? eski.gunler : null, ayni ? alt.lastElementChild.childElementCount : 0);
  }

  async function arsivIste(p) {
    const yanit = await fetch("/api/durum?" + p, { credentials: "same-origin", cache: "no-store" });
    const veri = await yanit.json().catch(() => ({}));
    if (yanit.status === 401) {
      oturumuKapat();
      throw new Error("Oturumun süresi doldu.");
    }
    if (!yanit.ok || !veri.arsiv) throw new Error(veri.mesaj || "Eski olaylar yüklenemedi (HTTP " + yanit.status + ").");
    return veri.arsiv;
  }

  // Listenin dibi: yükleniyor, hata (Yeniden dene), bitti ya da boş
  function devamCiz(kap, durum, arsiv) {
    const imza = [durum.yukleniyor, durum.hata, durum.bitti && durum.basladi !== false].join("|");
    if (kap.dataset.imza === imza) return;
    kap.dataset.imza = imza;
    temizle(kap);
    if (durum.yukleniyor) {
      kap.append(simge("i-yukleniyor"), el("span", "", "Eski olaylar yükleniyor…"));
      kap.firstChild.classList.add("donus");
    } else if (durum.hata) {
      kap.appendChild(el("span", "", durum.hata));
      const dugme = el("button", "dugme ikincil kucuk", "Yeniden dene");
      dugme.type = "button";
      dugme.addEventListener("click", function () {
        durum.hata = "";
        dipYukle(kap);
      });
      kap.appendChild(dugme);
    } else if (durum.bitti && durum.basladi !== false && !arsiv) {
      kap.appendChild(el("span", "", "Son 90 günün olaylarının hepsi bu kadar."));
    }
  }

  /* Tembel yükleme: yalnız kullanıcı listenin dibine yaklaşınca (300 px) bir
     sayfa (25 olay) gelir. Zamanlayıcı ya da tazeleme yükleme başlatmaz. Sayfa
     bitince dip izlenmeye yeniden alınır: dip hâlâ ekrandaysa (kısa liste) bir
     sayfa daha, değilse kullanıcı kaydırana kadar hiçbir şey. */
  function dipYukle(kap) {
    if (kap.id === "olay-devam") eskiYukle();
    else arsiviYukle(true);
  }

  /* Kullanıcı kaydırmadan hiçbir şey yüklenmez (kısa listede, ör. Bekleyenler, dip
     ekranda dursa da): liste kurulunca ya da süzgeç değişince sıfırlanır, ilk
     kaydırma hareketiyle (tekerlek, dokunup sürükleme, klavye) açılır. */
  let kaydirildi = false;
  let kaydirmaKaresi = 0;

  function dipYakinMi(kap) {
    return !!kap.offsetParent && kap.getBoundingClientRect().top < window.innerHeight + 300;
  }

  function kaydirmaGeldi() {
    kaydirildi = true;
    if (kaydirmaKaresi) return;
    kaydirmaKaresi = requestAnimationFrame(function () {
      kaydirmaKaresi = 0;
      for (const kap of [$("olay-devam"), $("arsiv-devam")]) if (dipYakinMi(kap)) dipYukle(kap);
    });
  }

  for (const tur of ["wheel", "touchmove"]) {
    document.addEventListener(tur, kaydirmaGeldi, { passive: true, capture: true });
  }
  document.addEventListener("keydown", function (olay) {
    if (["ArrowDown", "PageDown", "End", " "].includes(olay.key) && !/^(INPUT|TEXTAREA|SELECT)$/.test(olay.target.tagName)) {
      kaydirmaGeldi();
    }
  });

  const dipGozcusu =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          function (girdiler) {
            if (!kaydirildi) return;
            for (const g of girdiler) if (g.isIntersecting && g.target.offsetParent) dipYukle(g.target);
          },
          { rootMargin: "0px 0px 300px 0px" }
        )
      : null;

  function dipiIzle(kap) {
    if (!dipGozcusu) return;
    dipGozcusu.unobserve(kap);
    dipGozcusu.observe(kap);
  }

  if (dipGozcusu) {
    dipGozcusu.observe($("olay-devam"));
    dipGozcusu.observe($("arsiv-devam"));
  }

  function eskiSatiriYenile(o) {
    const kayit = eskiSatirlari.get(olayAnahtari(o));
    if (!kayit || !kayit.satir.isConnected) return;
    kayit.satir.replaceWith(olaySatiri(kayit.o, true));
  }

  // Arşivden gelen ihlale verilen karar: komut bitince satırın durumu yazılır
  function eskiKarariIzle(o, komut, karar) {
    if (!komut || !eskiSatirlari.has(olayAnahtari(o))) return;
    eskiKararlar.set(komut.id, { o: eskiSatirlari.get(olayAnahtari(o)).o, karar: karar });
    eskiSatiriYenile(o);
  }

  function eskiKararlariniIsle() {
    if (!eskiKararlar.size) return;
    const komutlar = tumKomutlar();
    for (const [kimlik, { o, karar }] of eskiKararlar) {
      const k = komutlar.find((x) => x.id === kimlik);
      if (k && komutSuruyor(k)) continue;
      eskiKararlar.delete(kimlik);
      if (!k) continue;
      if (k.durum === "yapildi") {
        o.durum = karar;
        o.durum_adi = "";
      }
      inceleDurum.delete(String(o.id));
      inceleKutulari.delete(String(o.id));
      eskiSatiriYenile(o);
    }
  }

  // ------------------------------------------------------------- arşiv

  /* Olaylar > Arşiv: sitenin biriktirdiği son 90 günün olayları (api/_pano.py
     arsiv_getir). Süzgeç ve sayfa sunucuda uygulanır; Tümü / İhlal / Sistem
     dilimi de süzer. CSV aynı süzgeçle aynı adresten iner (bicim=csv). */
  function arsivSorgusu(csv, imlec) {
    const p = new URLSearchParams({ arsiv: "1", donem: arsivSuzgeci.donem });
    if (arsivSuzgeci.hafta) p.set("hafta", arsivSuzgeci.hafta);
    if (olayTuru !== "hepsi") p.set("tur", olayTuru);
    for (const ad of ["tip", "yer", "durum", "ara"]) if (arsivSuzgeci[ad]) p.set(ad, arsivSuzgeci[ad]);
    if (csv) p.set("bicim", "csv");
    else if (imlec) p.set("imlec", imlec);
    return p;
  }

  function arsivModu(acik) {
    arsivAcik = acik;
    $("arsiv-cipi").setAttribute("aria-pressed", String(acik));
    $("arsiv-paneli").hidden = !acik;
    $("canli-olaylar").hidden = acik;
    $("bekleyen-cipi").hidden = acik;
    if (aktifGorunum === "olaylar") gorunumuUygula(); // başlığın altı: "Arşiv · son 90 gün"
    incelemeDugmesiniCiz();
    if (acik) arsiviYukle();
  }

  $("arsiv-cipi").addEventListener("click", function () {
    arsivModu(!arsivAcik);
  });

  function arsivSuzgeciniDegistir(degisen) {
    Object.assign(arsivSuzgeci, { sayfa: 1 }, degisen);
    arsiviYukle();
  }

  /* Dönem düğmeleri: e-postadaki hafta açıkken hiçbiri seçili değildir (sonuç
     satırı haftayı yazar; ilki klavyeyle ulaşılır kalır), düğme haftadan çıkarır. */
  function arsivDoneminiIsaretle() {
    const dugmeler = document.querySelectorAll("#arsiv-donemi button");
    for (const d of dugmeler) secimiIsaretle(d, !arsivSuzgeci.hafta && d.dataset.donem === arsivSuzgeci.donem);
    if (arsivSuzgeci.hafta) dugmeler[0].tabIndex = 0;
  }

  for (const dugme of document.querySelectorAll("#arsiv-donemi button")) {
    dugme.addEventListener("click", function () {
      arsivSuzgeciniDegistir({ donem: this.dataset.donem, hafta: "" });
      arsivDoneminiIsaretle();
    });
  }

  // "16.11 - 22.11.2026": haftanın ilk ve son günü (takvim günü; saat dilimi girmez)
  function haftaMetni(gun) {
    const [y, a, g] = gun.split("-").map(Number);
    const son = new Date(Date.UTC(y, a - 1, g + 6));
    const iki = (n) => String(n).padStart(2, "0");
    return iki(g) + "." + iki(a) + " - " + iki(son.getUTCDate()) + "." + iki(son.getUTCMonth() + 1) + "." + son.getUTCFullYear();
  }

  for (const [kimlik, ad] of [
    ["arsiv-tip", "tip"],
    ["arsiv-yer", "yer"],
    ["arsiv-durum", "durum"],
  ]) {
    $(kimlik).addEventListener("change", function () {
      arsivSuzgeciniDegistir({ [ad]: this.value });
    });
  }
  // Arama yazarken 350 ms durunca, Enter'da hemen
  $("arsiv-ara").addEventListener("input", function () {
    clearTimeout(arsivZamanlayici);
    const metin = this.value.trim();
    arsivZamanlayici = setTimeout(function () {
      if (metin !== arsivSuzgeci.ara) arsivSuzgeciniDegistir({ ara: metin });
    }, 350);
  });
  $("arsiv-formu").addEventListener("submit", function (olay) {
    olay.preventDefault();
    clearTimeout(arsivZamanlayici);
    arsivSuzgeciniDegistir({ ara: $("arsiv-ara").value.trim() });
  });

  // Demoda istek sunucuya gitmez: dosya tarayıcıda kurulur (demo.js arsivCsv)
  $("arsiv-csv").addEventListener("click", function (olay) {
    if (!DEMO) return;
    olay.preventDefault();
    const dosya = DEMO.arsivCsv(arsivSorgusu(true));
    const adres = URL.createObjectURL(new Blob([dosya.metin], { type: "text/csv;charset=utf-8" }));
    const bag = el("a");
    bag.href = adres;
    bag.download = dosya.ad;
    document.body.appendChild(bag);
    bag.click();
    bag.remove();
    setTimeout(function () {
      URL.revokeObjectURL(adres);
    }, 1000);
  });

  /* İlk sayfa süzgeçle baştan (toplam, seçenekler); `devam`: imleçten sonraki
     sayfa listenin sonuna eklenir (dibe yaklaşınca kendiliğinden). */
  async function arsiviYukle(devam) {
    if (devam && (!arsivAcik || !arsivDevam.imlec || arsivDevam.yukleniyor || arsivDevam.hata)) return;
    const sira = devam ? arsivSirasi : ++arsivSirasi;
    if (!devam) kaydirildi = false;
    $("arsiv-listesi").setAttribute("aria-busy", "true");
    if (!arsivVerisi) yaz($("arsiv-sonuc"), "Arşiv okunuyor…");
    arsivDevam.yukleniyor = devam;
    devamCiz($("arsiv-devam"), arsivDevam, true);
    try {
      const a = await arsivIste(arsivSorgusu(false, devam ? arsivDevam.imlec : ""));
      if (sira !== arsivSirasi) return;
      if (!devam) arsivVerisi = a;
      $("arsiv-hatasi").textContent = "";
      arsiviCiz(a, devam);
    } catch (hata) {
      if (sira !== arsivSirasi) return;
      if (devam) arsivDevam.hata = hata.message;
      else $("arsiv-hatasi").textContent = hata.message === "Failed to fetch" ? "Siteye ulaşılamıyor." : hata.message;
      if (!arsivVerisi) yaz($("arsiv-sonuc"), ""); // "okunuyor" kalmasın
    } finally {
      if (sira === arsivSirasi) {
        $("arsiv-listesi").setAttribute("aria-busy", "false");
        arsivDevam.yukleniyor = false;
        devamCiz($("arsiv-devam"), arsivDevam, true);
        if (!arsivDevam.hata && !arsivDevam.bitti) dipiIzle($("arsiv-devam"));
      }
    }
  }

  /* Seçeneği dönemdeki değerlerden kurar; seçili değer dönemde yoksa da
     listede kalır (süzgeç görünür olsun, sessizce kaybolmasın). */
  function arsivSecenekleri(kimlik, degerler, secili) {
    const secici = $(kimlik);
    const liste = degerler.includes(secili) || !secili ? degerler : [secili, ...degerler];
    const imza = JSON.stringify(liste);
    if (secici.dataset.imza !== imza) {
      secici.dataset.imza = imza;
      temizle(secici);
      secici.appendChild(el("option", "", "Hepsi")).value = "";
      for (const deger of liste) secici.appendChild(el("option", "", deger)).value = deger;
    }
    secici.value = secili;
  }

  function arsiviCiz(a, devam) {
    const kap = $("arsiv-listesi");
    if (devam) {
      const yeni = a.olaylar.filter((o) => !arsivDevam.anahtarlar.has(olayAnahtari(o)));
      for (const o of yeni) arsivDevam.anahtarlar.add(olayAnahtari(o));
      Object.assign(arsivDevam.gunler, a.gunler || {});
      olayGruplariniKur(kap, yeni, true, true, arsivDevam.gunler);
    } else {
      arsivSecenekleri("arsiv-tip", a.tipler, arsivSuzgeci.tip);
      arsivSecenekleri("arsiv-yer", a.yerler, arsivSuzgeci.yer);
      $("arsiv-durum").value = arsivSuzgeci.durum;
      const donem = a.hafta ? haftaMetni(a.hafta) : { bugun: "Bugün", 7: "Son 7 gün", 30: "Son 30 gün", 90: "Son 90 gün" }[a.donem] || "";
      yaz(
        $("arsiv-sonuc"),
        a.toplam
          ? donem + ": " + sayiMetni(a.toplam) + " olay" + (a.imlec ? " · aşağı kaydırdıkça yüklenir" : "")
          : donem + ": süzgece uyan olay yok"
      );
      $("arsiv-csv").href = "/api/durum?" + arsivSorgusu(true);
      $("arsiv-csv").hidden = !a.toplam;
      arsivDevam.anahtarlar = new Set(a.olaylar.map(olayAnahtari));
      arsivDevam.gunler = Object.assign({}, a.gunler || {});
      olayGruplariniKur(kap, a.olaylar, true, false, arsivDevam.gunler);
      eskiSatirlariniTemizle();
      $("arsiv-bos").hidden = a.olaylar.length > 0;
    }
    arsivDevam.imlec = a.imlec || null;
    arsivDevam.bitti = !a.imlec;
    arsivDevam.hata = "";
  }

  // ----------------------------------------------------- inceleme modu

  /* İnceleme modu (operatör+): bekleyen ihlaller fotoğraf penceresinde büyük
     kanıtla tek tek, "3 / 12" sayacıyla. Karar mevcut olay_incele komutuyla
     gider (satırdaki düğmelerle aynı yol); sonra sıradaki bekleyene geçilir.
     Masaüstünde D = Doğru alarm, Y = Yanlış alarm, oklar = önceki / sonraki.
     Pencerede tek dokunuş yeter: mod açıkça seçildi, düğmeler büyük ve ayrık. */
  function incelemeDugmesiniCiz() {
    const rapor = sonVeri && sonVeri.rapor;
    const canli = rapor ? bekleyenOlaylar(rapor) : [];
    const bekleyen = canli
      .concat(eski.olaylar.filter((o) => o.tur === "ihlal" && o.durum === "new"))
      .filter((o) => o.id && !inceleDurum.has(String(o.id)));
    const goster = inceleyebilir() && canliMi() && !arsivAcik && bekleyen.length > 0;
    $("inceleme-bandi").hidden = !goster;
    yaz($("inceleme-bandi-sayi"), sayiMetni(bekleyen.length));
    return bekleyen;
  }

  $("inceleme-ac").addEventListener("click", function () {
    const liste = incelemeDugmesiniCiz();
    if (!liste.length) return;
    inceleme = { liste: liste.slice(), sira: 0, kararlar: new Map() };
    acikKare = null;
    incelemeyiCiz(true);
    $("foto-penceresi").classList.add("inceleme");
    $("inceleme-gezinti").hidden = false;
    $("foto-penceresi").showModal();
  });

  /* Sıradaki olayın son raporda bilinen hâli (fabrika inceledi mi) */
  function incelemeOlayi() {
    const o = inceleme.liste[inceleme.sira];
    const taze = sonVeri && sonVeri.rapor ? sonVeri.rapor.son_olaylar.find((x) => x.id === o.id) : null;
    return taze || o;
  }

  /* `tam`: olay değişti (fotoğraf ve başlık yeniden); değilse yalnız karar
     alanı ve sayaç (tazelemede fotoğraf yeniden inmesin). */
  function incelemeyiCiz(tam) {
    incelemeAlaniniCiz(tam);
    incelemeOdagi();
  }

  /* Karar düğmesi silinince ya da "Sonraki" sonda kapanınca odak <body>'ye
     düşmesin: pencerenin içinde kalır (Tab sırası ve ekran okuyucu). */
  function incelemeOdagi() {
    const pencere = $("foto-penceresi");
    const odak = document.activeElement;
    if (!pencere.open || (odak && odak !== document.body && pencere.contains(odak) && !odak.disabled)) return;
    const aday =
      pencere.querySelector(".inceleme-kararlari button:not(:disabled)") ||
      [$("inceleme-sonraki"), $("inceleme-onceki")].find((d) => !d.disabled) ||
      $("foto-kapat");
    aday.focus();
  }

  function incelemeAlaniniCiz(tam) {
    const o = incelemeOlayi();
    const sayi = inceleme.liste.length;
    if (tam) {
      fotoResmi(o.foto ? (DEMO ? DEMO.fotoAdresi(o.id) : "/api/foto?olay=" + o.id) : "", "Bu ihlalin fotoğrafı sitede yok.");
      yakinlikSifirla();
      $("foto-buyuk").alt = o.baslik;
      $("foto-baslik").textContent = o.baslik;
      $("foto-alt").textContent = olayAciklamasi(o);
      fotoDetayiCiz(olayDetayi(o));
      fotoBasligi(olaySimgesi(o), null);
    }
    yaz($("inceleme-sayac"), sayiMetni(inceleme.sira + 1) + " / " + sayiMetni(sayi));
    $("inceleme-onceki").disabled = inceleme.sira === 0;
    $("inceleme-sonraki").disabled = inceleme.sira >= sayi - 1;
    const kap = $("foto-eylem");
    const karar = inceleme.kararlar.get(o.id) || (o.durum && o.durum !== "new" ? o.durum : null);
    const imza = JSON.stringify([o.id, karar, canliMi(), inceleDurum.has(String(o.id))]);
    if (!tam && kap.dataset.imza === imza) return;
    kap.dataset.imza = imza;
    temizle(kap);
    kap.hidden = false;
    if (karar || inceleDurum.has(String(o.id))) {
      const kutu = el("p", "incele-durum");
      kutu.setAttribute("role", "status");
      kutu.appendChild(simge("i-tamam"));
      const ad = karar ? OLAY_DURUMU[karar][0] : "Fabrikaya gönderildi";
      kutu.appendChild(el("span", "", inceleme.kararlar.has(o.id) ? "Fabrikaya gönderildi: " + ad : ad));
      kap.appendChild(kutu);
      return;
    }
    const satir = el("div", "inceleme-kararlari");
    for (const [deger, etiket, ikon, tus] of [
      ["reviewed", "Doğru alarm", "i-onay", "D"],
      ["false_alarm", "Yanlış alarm", "i-kapat", "Y"],
    ]) {
      const dugme = el("button", "dugme ikincil");
      dugme.type = "button";
      dugme.dataset.karar = deger;
      dugme.setAttribute("aria-keyshortcuts", tus);
      dugme.disabled = !canliMi();
      const kisayol = el("kbd", "kisayol", tus);
      kisayol.setAttribute("aria-hidden", "true"); // aria-keyshortcuts söyler
      dugme.append(simge(ikon), el("span", "", etiket), kisayol);
      dugme.addEventListener("click", function () {
        incelemeKarari(deger);
      });
      satir.appendChild(dugme);
    }
    kap.appendChild(satir);
    kap.appendChild(el("p", "hata incele-hatasi"));
    if (!canliMi()) kap.appendChild(el("p", "incele-not", "Fabrikadan haber yok: karar şimdi gönderilemez."));
  }

  function incelemeGit(adim) {
    if (!inceleme) return;
    const sira = Math.min(inceleme.liste.length - 1, Math.max(0, inceleme.sira + adim));
    if (sira === inceleme.sira) return;
    inceleme.sira = sira;
    incelemeyiCiz(true);
  }

  $("inceleme-onceki").addEventListener("click", function () {
    incelemeGit(-1);
  });
  $("inceleme-sonraki").addEventListener("click", function () {
    incelemeGit(1);
  });

  async function incelemeKarari(karar) {
    if (!inceleme || !canliMi()) return;
    const o = incelemeOlayi();
    const kap = $("foto-eylem");
    const dugmeler = kap.querySelectorAll(".inceleme-kararlari button");
    if (!dugmeler.length || dugmeler[0].disabled) return; // karar verildi ya da gidiyor
    for (const d of dugmeler) d.disabled = true;
    const hata = kap.querySelector(".incele-hatasi");
    let komut;
    try {
      komut = await mudahaleGonder({ tur: "olay_incele", olay_id: o.id, olay_zaman: o.zaman, karar: karar });
    } catch (e) {
      for (const d of dugmeler) d.disabled = false;
      if (hata) hata.textContent = e.message;
      return;
    }
    // Satırdaki düğmelerle aynı defter: liste "Fabrikaya gönderildi" der
    inceleDurum.set(String(o.id), simdiMs());
    inceleGecti.delete(String(o.id));
    inceleKutulari.delete(String(o.id));
    eskiKarariIzle(o, komut, karar);
    if (!inceleme) return; // pencere bu arada kapandı
    inceleme.kararlar.set(o.id, karar);
    incelemeyiCiz(false);
    if (sonVeri && sonVeri.rapor) olaylariCiz(sonVeri.rapor);
    setTimeout(yukle, 1500);
    // Sıradaki karar bekleyen olaya geç (önce ileri, yoksa geri)
    const bekleyen = (i) => !inceleme.kararlar.has(inceleme.liste[i].id) && !inceleDurum.has(String(inceleme.liste[i].id));
    const simdiki = inceleme.sira;
    setTimeout(function () {
      if (!inceleme || inceleme.sira !== simdiki) return;
      for (let i = 1; i < inceleme.liste.length; i++) {
        const j = (simdiki + i) % inceleme.liste.length;
        if (bekleyen(j)) {
          inceleme.sira = j;
          incelemeyiCiz(true);
          return;
        }
      }
      duyur("Bekleyen ihlal kalmadı.");
    }, 700);
  }

  function incelemeTusu(olay) {
    if (!inceleme || !$("foto-penceresi").open || olay.altKey || olay.ctrlKey || olay.metaKey || olay.repeat) return;
    if (olay.target && /^(INPUT|TEXTAREA|SELECT)$/.test(olay.target.tagName)) return;
    const tus = olay.key;
    if (tus === "ArrowRight") incelemeGit(1);
    else if (tus === "ArrowLeft") incelemeGit(-1);
    else if (["d", "D"].includes(tus)) incelemeKarari("reviewed");
    else if (["y", "Y"].includes(tus)) incelemeKarari("false_alarm");
    else return;
    olay.preventDefault();
  }

  // Belgeye bağlı: odak bir an <body>'de kalsa da kısayollar çalışır
  document.addEventListener("keydown", incelemeTusu);

  // ------------------------------------------------------- bilgisayar

  function bilgisayariCiz(rapor) {
    const b = rapor && rapor.bilgisayar;
    $("bilgisayar-yok").hidden = !!b;
    $("bilgisayar-ac").hidden = !b;
    if (!b) $("bilgisayar-bilgisi").hidden = true;
    $("bilgisayar-alt").textContent = b
      ? [b.ad, b.bilgisayar_adi, b.isletim_sistemi].filter(Boolean).join(" · ")
      : "Programın çalıştığı makine";
    const liste = $("bilgisayar-bilgisi");
    temizle(liste);
    if (!b) return;
    const bos = rapor.sistem.bos_disk_gb;
    const satirlar = [
      ["IP adresi", (b.ip || []).join(", ")],
      ["İşlemci", b.islemci + (b.islemci && b.cekirdek ? " · " + b.cekirdek + " çekirdek" : "")],
      ["Bellek", b.bellek_gb ? ondalik(b.bellek_gb) + " GB" : ""],
      ["Ekran kartı", b.ekran_karti],
      ["Tespit", b.cikarim],
      ["Seçilen donanım", b.cikarim_secimi],
      ["Kart notu", b.cikarim_notu],
      [
        "Disk",
        b.disk_toplam_gb
          ? (bos !== null ? ondalik(bos) + " GB boş / " : "") + ondalik(b.disk_toplam_gb) + " GB"
          : "",
      ],
      [
        "Kurulum",
        [b.kurulum_turu, b.kurulum_tarihi ? gunMetni(b.kurulum_tarihi) : ""].filter(Boolean).join(" · "),
      ],
      ["Açık", b.acilis ? sureDir((simdiMs() - Date.parse(b.acilis)) / 1000) : ""],
    ];
    for (const [ad, deger] of satirlar) {
      if (!deger) continue;
      const satir = el("div");
      satir.appendChild(el("dt", "", ad));
      satir.appendChild(el("dd", "", deger));
      liste.appendChild(satir);
    }
  }

  $("bilgisayar-ac").addEventListener("click", function () {
    const acik = this.getAttribute("aria-expanded") !== "true";
    this.setAttribute("aria-expanded", String(acik));
    $("bilgisayar-ac-metni").textContent = acik ? "Gizle" : "Ayrıntılar";
    $("bilgisayar-bilgisi").hidden = !acik;
  });

  // ------------------------------------------------------------- müdahale

  function dinleniyor() {
    return aktifGorunum === "mudahale" && Date.now() - sonEtkilesim < DINLEME_SURESI_MS;
  }

  /* Müdahalenin şu an yapılıp yapılamayacağı ve neden. `kisa` kartın
     başlığındaki hapta, `alt` (varsa) hapın altındaki satırda yazılır. */
  function mudahaleHali(veri) {
    const rapor = veri.rapor;
    const m = rapor && rapor.mudahale;
    if (!rapor || baglantiDurumu(veri) !== "canli") {
      // Neden ekranın üstündeki uyarıda yazar; burada tekrar edilmez
      return { acik: false, sinif: "tehlike", kisa: "Bağlantı yok", alt: "" };
    }
    if (!m || !m.acik) {
      return {
        acik: false,
        sinif: "",
        kisa: "Müdahale kapalı",
        alt:
          "Fabrikadaki bilgisayarda Ayarlar → Uzak izleme panosu → Uzaktan müdahale'yi " +
          "\"Açık\" yapıp sistemi yeniden başlatın. Kapalıyken pano yalnız izler.",
      };
    }
    if (rapor.sistem.analiz === false) {
      return {
        acik: false,
        sinif: "uyari",
        kisa: "Analiz çalışmıyor",
        alt: "Anons ve deneme sesi analizin kuyruğundan çalar; önce fabrikada sistemi başlatın.",
      };
    }
    if (!m.kanallar.length) {
      return {
        acik: false,
        sinif: "uyari",
        kisa: "Ses kanalı yok",
        alt: "Fabrikada Anons ekranında açık bir hoparlör kanalı olmadan anons çalınamaz.",
      };
    }
    if (!dinleniyor()) {
      return {
        acik: true,
        bekliyor: true,
        sinif: "",
        kisa: "Dinleme beklemede",
        alt: "Ekrana 10 dakikadır dokunulmadı. Fabrikanın komutları sık sorması için sürdürün.",
      };
    }
    const yas = veri.mudahale ? veri.mudahale.yoklama_yasi_sn : null;
    if (yas !== null && yas !== undefined && yas <= DINLIYOR_SN) {
      return { acik: true, sinif: "basari", kisa: "Fabrika dinliyor", alt: "" };
    }
    return {
      acik: true,
      sinif: "uyari",
      kisa: "Birazdan dinler",
      alt:
        "Bu ekran açıkken fabrika bir sonraki raporunda (en çok " + rapor.aralik_sn +
        " saniye) sık sormaya başlar. Komutu şimdi gönderebilirsiniz; sırada bekler.",
    };
  }

  /* "Nerede çalsın" çipleri: Tüm fabrika (fabrikada bölümsüz bir kanal varsa)
     ve bölümü olan her kanal. */
  function kanalCipleri(kanallar) {
    const cipler = [];
    if (kanallar.some((k) => !k.bolum)) cipler.push({ deger: "", ad: "Tüm fabrika" });
    const bolumler = kanallar.filter((k) => k.bolum).map((k) => k.bolum);
    for (const k of kanallar) {
      if (!k.bolum) continue;
      // Aynı bölümde iki kanal varsa kanalın adı yazılır
      const ad = bolumler.filter((b) => b === k.bolum).length > 1 ? k.ad : k.bolum;
      cipler.push({ deger: String(k.id), ad: ad, kanal: k });
    }
    return cipler;
  }

  function kanalCipiniSec(deger) {
    seciliKanal = deger;
    for (const cip of document.querySelectorAll("#kanal-cipleri .cip")) {
      secimiIsaretle(cip, cip.dataset.kanal === deger);
    }
    anonsOnayiniKapat();
  }

  function secenekleriCiz(m) {
    const mesajlar = (m && m.mesajlar) || [];
    const kanallar = (m && m.kanallar) || [];
    // Liste değişmediyse yeniden kurulmaz: seçim ve odak kaybolmasın
    const imza = JSON.stringify([mesajlar, kanallar]);
    if (imza === mudahaleImzasi) return;
    mudahaleImzasi = imza;

    const kutu = $("mesaj-secenekleri");
    temizle(kutu);
    if (!mesajlar.some((ms) => ms.id === seciliMesaj)) seciliMesaj = null;
    if (!mesajlar.length) {
      kutu.appendChild(el("p", "ikincil-metin", "Fabrikada açık bir anons mesajı yok."));
    }
    for (const ms of mesajlar) {
      const secim = el("label", "secim");
      const girdi = el("input");
      girdi.type = "radio";
      girdi.name = "mesaj";
      girdi.value = String(ms.id);
      girdi.checked = ms.id === seciliMesaj;
      girdi.addEventListener("change", function () {
        seciliMesaj = ms.id;
        $("anons-hatasi").textContent = "";
        anonsOnayiniKapat();
      });
      secim.appendChild(girdi);
      secim.appendChild(el("span", "", ms.metin));
      kutu.appendChild(secim);
    }

    const cipKutusu = $("kanal-cipleri");
    temizle(cipKutusu);
    const cipler = kanalCipleri(kanallar);
    if (!cipler.some((c) => c.deger === seciliKanal)) seciliKanal = cipler.length ? cipler[0].deger : null;
    for (const c of cipler) {
      const cip = el("button", "cip", c.ad);
      cip.type = "button";
      cip.dataset.kanal = c.deger;
      cip.setAttribute("role", "radio");
      secimiIsaretle(cip, c.deger === seciliKanal);
      if (c.kanal) cip.title = c.kanal.ad;
      cip.addEventListener("click", function () {
        kanalCipiniSec(c.deger);
      });
      cipKutusu.appendChild(cip);
    }

    const liste = $("kanal-listesi");
    temizle(liste);
    if (!kanallar.length) liste.appendChild(el("li", "bos-satir", "Açık ses kanalı yok; fabrikada Anons ekranından eklenir"));
    for (const k of kanallar) {
      const satir = el("li");
      satir.appendChild(ikonKutu("i-hoparlor", "koyu"));
      const govde = el("div", "satir-govde");
      govde.appendChild(el("b", "ince", k.ad));
      govde.appendChild(el("span", "kucuk", k.bolum || "Bütün bölümler"));
      satir.appendChild(govde);
      const kap = el("div", "deneme-kutusu");
      const dugme = el("button", "dugme ikincil");
      dugme.type = "button";
      dugme.appendChild(el("span", "", "Dene"));
      dugme.dataset.kanal = String(k.id);
      dugme.addEventListener("click", denemeTiklandi);
      kap.appendChild(dugme);
      satir.appendChild(kap);
      liste.appendChild(satir);
    }
  }

  /* Komutun ekranda görünen durum etiketi ve rozet sınıfı (docs/19 §3.6, O10):
     iletildi ve suruyor türe göre adlandırılır. */
  function komutDurumBilgisi(k) {
    const d = k.durum;
    if (d === "bekliyor") return ["Sırada", "uyari"];
    if (d === "iletildi") return [ILETILDI_ETIKETI[k.tur] || "Fabrikada", "bilgi"];
    if (d === "suruyor") return [SURUYOR_ETIKETI[k.tur] || "Sürüyor", "bilgi"];
    if (d === "yapildi") return ["Yapıldı", "basari"];
    if (d === "suresi_doldu") return ["Süresi doldu", ""];
    if (d === "sonuc_yok") return ["Sonuç gelmedi", "uyari"];
    return ["Yapılamadı", "tehlike"];
  }

  function komutSuruyor(k) {
    return k.durum === "bekliyor" || k.durum === "iletildi" || k.durum === "suruyor";
  }

  /* Müdahale ve Yönetim geçmişinin satırı; yönetimde kim yaptı ve teşhis
     metni de yazılır. */
  function komutSatiri(k, yonetim) {
    const satir = el("li", yonetim ? "alt-alta" : "");
    const ust = yonetim ? el("div", "satir-ust") : satir;
    const [etiket, sinif] = komutDurumBilgisi(k);
    ust.appendChild(ikonKutu(KOMUT_IKONU[k.tur] || "i-anons", SINIF_TONU[sinif] || ""));
    const govde = el("div", "satir-govde");
    govde.appendChild(el("b", "", k.ozet));
    const alt = [];
    if (yonetim && k.kim && k.kim.ad) {
      alt.push(k.kim.ad);
    }
    if (k.mesaj) alt.push(k.mesaj);
    if (alt.length) govde.appendChild(el("span", "kucuk", alt.join(" · ")));
    ust.appendChild(govde);
    const sag = el("div", "satir-sag");
    sag.appendChild(zamanOgesi(k.olusturuldu));
    sag.appendChild(rozet(etiket, sinif, true, komutSuruyor(k)));
    ust.appendChild(sag);
    if (yonetim) {
      satir.appendChild(ust);
      if (k.ek) {
        const det = el("details", "teshis-ek");
        det.dataset.odak = "teshis:" + k.id; // tazelemede açık kalır (odagiKoru)
        const ozet = el("summary", "", "Teşhis metnini göster");
        ozet.dataset.odak = "teshis-ozet:" + k.id;
        det.appendChild(ozet);
        const pre = el("pre", "teshis-metni");
        pre.textContent = k.ek; // fabrikadan gelen metin: yalnız textContent
        det.appendChild(pre);
        satir.appendChild(det);
      }
    }
    return satir;
  }

  /* Gönderilip henüz sunucudan okunmayan komutları da gösterir ve bekleyen
     listesini sunucu kimliği görünce temizler (iki ekran da buradan okur). */
  function birlesikKomutlar(veri, turler) {
    const sunucudan = (veri.mudahale && veri.mudahale.komutlar) || [];
    const bilinen = new Set(sunucudan.map((k) => k.id));
    bekleyenKomutlar = bekleyenKomutlar.filter((k) => !bilinen.has(k.id));
    return [...bekleyenKomutlar, ...sunucudan].filter((k) => turler.includes(k.tur));
  }

  function komutlariCiz(veri) {
    const komutlar = birlesikKomutlar(veri, MUDAHALE_TURLERI);
    const liste = $("komut-listesi");
    temizle(liste);
    if (!komutlar.length) liste.appendChild(el("li", "bos-satir", "Henüz müdahale yok; gönderdiğiniz anons burada görünür"));
    for (const k of komutlar.slice(0, MUDAHALE_LISTE_SAYISI)) liste.appendChild(komutSatiri(k, false));
  }

  function mudahaleyiCiz(veri) {
    const hal = mudahaleHali(veri);
    hapCiz("dinleme-hapi", "dinleme-metni", hal.sinif, hal.kisa);
    $("mudahale-alt").textContent = hal.alt;
    $("mudahale-durumu").hidden = !hal.alt;
    $("dinlemeyi-surdur").hidden = !hal.bekliyor;
    secenekleriCiz(veri.rapor && veri.rapor.mudahale);
    const kilitli = !hal.acik;
    for (const oge of document.querySelectorAll(
      "#anons-formu input, #anons-formu button, #kanal-listesi button"
    )) {
      oge.disabled = kilitli;
    }
    if (kilitli) anonsOnayiniKapat();
    komutlariCiz(veri);
  }

  function anonsOnayiniKapat() {
    const icinde = $("anons-onayi").contains(document.activeElement);
    $("anons-onayi").hidden = true;
    $("anons-alt").hidden = false;
    if (icinde) $("anons-dugmesi").focus();
  }

  /* Escape açık onay kutusunu ve hesap menüsünü kapatır; odak açan düğmeye döner.
     Fotoğraf penceresi (<dialog>) Escape'i kendisi işler. */
  document.addEventListener("keydown", function (olay) {
    if (olay.key !== "Escape" || olay.defaultPrevented) return;
    if (!$("anons-onayi").hidden) {
      $("anons-dugmesi").focus();
      anonsOnayiniKapat();
    } else if (!$("yeniden-onayi").hidden) {
      $("yeniden-dugmesi").focus();
      yenidenOnayiniKapat();
    } else if (!$("guncelle-onayi").hidden) {
      $("guncelle-dugmesi").focus();
      guncelleOnayiniKapat();
    } else if (!$("yedek-onayi").hidden) {
      $("yedek-dugmesi").focus();
      yedekOnayiniKapat();
    } else if (!$("uzak-masaustu-onayi").hidden) {
      $("uzak-masaustu-dugmesi").focus();
      uzakMasaustuOnayiniKapat();
    } else if (acikHesap && hesapVerisi) {
      const ad = acikHesap;
      acikHesap = null;
      acikIslem = null;
      kullanicilariCiz(hesapVerisi);
      const dugme = document.querySelector('[data-odak="hesap:' + CSS.escape(ad) + '"]');
      if (dugme) dugme.focus();
    } else {
      return;
    }
    olay.preventDefault();
  });

  async function mudahaleGonder(istek) {
    // Onaylı iş şifresiz sunucuya gitmez: yanlış onay kilit sayacına girer
    if (ONAYLI_TURLER.includes(istek.tur) && !istek.sifre) throw new Error("Onaylamak için şifrenizi yazın.");
    const yanit = await fetch("/api/mudahale", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(istek),
    });
    const veri = await yanit.json().catch(() => ({}));
    if (yanit.status === 401) {
      oturumuKapat();
      throw new Error("Oturumun süresi doldu; yeniden giriş yapın.");
    }
    if (!yanit.ok) throw new Error(veri.mesaj || "Gönderilemedi (HTTP " + yanit.status + ").");
    bekleyenKomutlar.unshift(veri.komut);
    bildirimEkle(veri.komut.id);
    if (sonVeri) {
      komutlariCiz(sonVeri);
      yonetimKomutlariCiz(sonVeri);
    }
    duyur("Komut gönderildi: " + veri.komut.ozet);
    return veri.komut;
  }

  function anonsYeri() {
    if (seciliKanal === "" || seciliKanal === null) return "bütün fabrikada";
    const cip = document.querySelector('#kanal-cipleri .cip[data-kanal="' + seciliKanal + '"]');
    return (cip ? cip.textContent.toLocaleLowerCase("tr-TR") : "seçilen") + " hoparlöründen";
  }

  $("anons-dugmesi").addEventListener("click", function () {
    $("anons-hatasi").textContent = "";
    const mesajlar = (sonVeri && sonVeri.rapor && sonVeri.rapor.mudahale.mesajlar) || [];
    const mesaj = mesajlar.find((m) => m.id === seciliMesaj);
    if (!mesaj) {
      $("anons-hatasi").textContent = "Önce çalınacak mesajı seçin.";
      return;
    }
    if (seciliKanal === null) {
      $("anons-hatasi").textContent = "Nerede çalacağını seçin.";
      return;
    }
    $("anons-onay-metni").textContent = "“" + mesaj.metin + "” " + anonsYeri() + " çalınsın mı?";
    $("anons-onayi").hidden = false;
    $("anons-alt").hidden = true;
    $("anons-gonder").focus();
  });

  $("anons-vazgec").addEventListener("click", function () {
    anonsOnayiniKapat();
    $("anons-dugmesi").focus();
  });

  $("anons-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    if ($("anons-onayi").hidden) return; // Enter ile onaysız gönderilmez
    const dugme = $("anons-gonder");
    dugme.disabled = true;
    try {
      const kanal = seciliKanal;
      await mudahaleGonder({ tur: "anons", mesaj_id: seciliMesaj, kanal_id: kanal === "" ? null : Number(kanal) });
      anonsOnayiniKapat();
      setTimeout(yukle, 1500);
    } catch (hata) {
      anonsOnayiniKapat();
      $("anons-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
    }
  });

  /* Deneme iki dokunuşla gider: ilki sorar, ikincisi gönderir (cepte yanlışlıkla
     dokunulup fabrikada ses çıkmasın). Soru 4 saniye sonra kendiliğinden kalkar. */
  async function denemeTiklandi() {
    const dugme = this;
    $("deneme-hatasi").textContent = "";
    if (!ciftDokunus(dugme, "Çalınsın mı?")) return;
    dugme.disabled = true;
    try {
      await mudahaleGonder({ tur: "ses_dene", kanal_id: Number(dugme.dataset.kanal) });
      setTimeout(yukle, 1500);
    } catch (hata) {
      $("deneme-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
    }
  }

  $("dinlemeyi-surdur").addEventListener("click", function () {
    sonEtkilesim = Date.now();
    if (sonVeri) mudahaleyiCiz(sonVeri);
    yukle();
  });

  for (const tur of ["pointerdown", "keydown"]) {
    document.addEventListener(tur, function () {
      const bekliyordu = !dinleniyor() && !yonetimDinliyor() && !kareIzleniyor();
      sonEtkilesim = Date.now();
      // Bekleyen Müdahale, Yönetim ya da Kameralar ekranı dokununca hemen canlanır
      if (bekliyordu && (dinleniyor() || yonetimDinliyor() || kareIzleniyor()) && $("giris").hidden) {
        yukle();
      }
    });
  }

  // ---------------------------------------------------------- bildirimler

  const bildirimKartlari = new Map(); // komut kimliği -> ekrandaki kart

  function bildirimEkle(kimlik) {
    if (bildirimler.some((b) => b.id === kimlik)) return;
    bildirimler.push({ id: kimlik, bitti: 0, uzerinde: false, goruldu: Date.now() });
    bildirimleriCiz();
  }

  function bildirimKapat(kimlik) {
    const sira = bildirimler.findIndex((b) => b.id === kimlik);
    if (sira >= 0) bildirimler.splice(sira, 1);
    bildirimleriCiz();
  }

  function tumKomutlar() {
    if (!sonVeri) return bekleyenKomutlar;
    return birlesikKomutlar(sonVeri, MUDAHALE_TURLERI.concat(YONETIM_TURLERI));
  }

  /* Komut bildirimi: simge (sürerken döner), "Anons · Tüm fabrika · Çalınıyor",
     mesaj ve üç adımlı ilerleme çizgisi. Biten komut 6 sn sonra kapanır;
     yapılamayan komut kullanıcı kapatana kadar kalır. */
  function agirIsBitti(k) {
    duyur(
      k.tur === "guncelle"
        ? "Güncelleme bitti. Pano yenileniyor."
        : "Program yeniden açıldı. Pano yenileniyor."
    );
    setTimeout(yukle, 1000);
  }

  function bildirimleriCiz() {
    const komutlar = tumKomutlar();
    const simdi = Date.now();
    for (let i = bildirimler.length - 1; i >= 0; i--) {
      const b = bildirimler[i];
      const k = komutlar.find((x) => x.id === b.id);
      if (!k) {
        // Sunucu listesinde yok (ör. yetki alındı, komut düştü): sonsuza dek
        // "Sırada" kalıp hızlı tazelemeyi açık tutmasın
        if (simdi - b.goruldu > SAHIPSIZ_BILDIRIM_MS) bildirimler.splice(i, 1);
        continue;
      }
      b.goruldu = simdi;
      if (!komutSuruyor(k) && !b.bitti) {
        b.bitti = simdi;
        // Güncelleme ya da yeniden başlatma bitti (G79): program yeni haliyle açıldı;
        // pano beklemeden tazelenir, yeni sürüm ve kameralar hemen görünür
        if (k.durum === "yapildi" && AGIR_TURLERI.includes(k.tur)) agirIsBitti(k);
      }
      const hatali = k.durum === "hata" || k.durum === "sonuc_yok";
      if (b.bitti && !hatali && !b.uzerinde && simdi - b.bitti > BILDIRIM_KAPANIS_MS) bildirimler.splice(i, 1);
    }
    const gorunen = bildirimler.slice(darEkran() ? -1 : -2);
    const fazla = bildirimler.length - gorunen.length;
    $("bildirim-fazla").hidden = fazla <= 0;
    $("bildirim-fazla").textContent = "+" + fazla + " komut daha";
    // Kart her tazelemede yeniden kurulmaz: aynı komutun kartı yerinde
    // güncellenir. Yeniden kurulunca giriş animasyonu birkaç saniyede bir
    // baştan oynuyor (kart saydamdan geliyor), ekran okuyucu da aynı
    // bildirimi yeniden okuyordu.
    const liste = $("bildirim-listesi");
    const istenen = [];
    for (const b of gorunen) {
      const k = komutlar.find((x) => x.id === b.id);
      if (k) istenen.push([b, k]);
    }
    const kalacak = new Set(istenen.map(([b]) => b.id));
    for (const [kimlik, kart] of bildirimKartlari) {
      if (kalacak.has(kimlik)) continue;
      kart.remove();
      bildirimKartlari.delete(kimlik);
    }
    let onceki = null;
    for (const [b, k] of istenen) {
      let kart = bildirimKartlari.get(b.id);
      if (!kart) {
        kart = bildirimKarti(b);
        bildirimKartlari.set(b.id, kart);
        liste.insertBefore(kart, onceki ? onceki.nextSibling : liste.firstChild);
      }
      bildirimKartiniGuncelle(kart, k);
      onceki = kart;
    }
  }

  /* Kartın iskeleti: üstüne gelince kapanış bekler, kapat düğmesi. İçerik
     bildirimKartiniGuncelle'de. Duyuru #bildirimler'in aria-live'ındandır
     (kartta ayrıca role="status" yok: iç içe canlı bölge iki kez okutur). */
  function bildirimKarti(b) {
    const kart = el("div", "bildirim");
    kart.addEventListener("mouseenter", function () {
      b.uzerinde = true;
    });
    kart.addEventListener("mouseleave", function () {
      b.uzerinde = false;
      if (b.bitti) b.bitti = Date.now() - BILDIRIM_KAPANIS_MS + 2000; // 2 sn sonra kapanır
    });
    const kapat = el("button", "ikon-dugme");
    kapat.type = "button";
    kapat.setAttribute("aria-label", "Bildirimi kapat");
    kapat.appendChild(simge("i-kapat"));
    kapat.addEventListener("click", function () {
      bildirimKapat(b.id);
    });
    kart.appendChild(kapat);
    return kart;
  }

  /* Simge (sürerken döner), "Anons · Tüm fabrika · Çalınıyor", mesaj ve üç
     adımlı ilerleme çizgisi. Yalnız bir şey değişince yeniden yazılır; kapat
     düğmesine dokunulmaz (klavye odağı onda olabilir). */
  function bildirimKartiniGuncelle(kart, k) {
    const [etiket, sinif] = komutDurumBilgisi(k);
    const suruyor = komutSuruyor(k);
    const ikon = suruyor
      ? "i-yukleniyor"
      : k.durum === "yapildi"
        ? "i-onay"
        : k.durum === "suresi_doldu"
          ? "i-saat"
          : "i-hata";
    const baslik = k.ozet + " · " + etiket;
    const alt = k.mesaj || saatMetni(k.olusturuldu);
    const adim = k.durum === "bekliyor" ? 1 : suruyor ? 2 : 3;
    const ton = suruyor ? "" : k.durum === "yapildi" ? "basari" : k.durum === "suresi_doldu" ? "notr" : "tehlike";
    const imza = [ikon, sinif, baslik, alt, adim, ton].join("\n");
    if (kart.dataset.imza === imza) return;
    kart.dataset.imza = imza;
    kart.dataset.ton = ton || "suruyor"; // kartın rengi (pano.css, AsilPOS bildirim dili)

    const kutu = ikonKutu(ikon, SINIF_TONU[sinif] || "");
    if (suruyor) kutu.firstChild.classList.add("donus");
    const govde = el("div", "bildirim-govde");
    govde.appendChild(el("b", "", baslik));
    govde.appendChild(el("span", "", alt));
    const cizgi = el("div", "adimlar-cizgisi" + (ton ? " " + ton : ""));
    cizgi.setAttribute("aria-hidden", "true");
    for (let i = 1; i <= 3; i++) cizgi.appendChild(el("i", i <= adim ? "gecti" : ""));
    govde.appendChild(cizgi);
    const eskiKutu = kart.querySelector(":scope > .ikon-kutu");
    const eskiGovde = kart.querySelector(":scope > .bildirim-govde");
    if (eskiKutu) eskiKutu.replaceWith(kutu);
    else kart.prepend(kutu);
    if (eskiGovde) eskiGovde.replaceWith(govde);
    else kutu.after(govde);
  }

  $("bildirim-fazla").addEventListener("click", function () {
    gorunumeGit(gorunumYetkili("mudahale") ? "mudahale" : "genel");
  });

  // ------------------------------------------------------------ tespit kartı

  /* Yeni ihlal (Yumuşak Kit, pano.css 7f): son rapordaki taze (son
     TESPIT_TAZE_MS), kritik ya da yüksek önemli, bekleyen ihlal içeriğin önüne
     çıkmaz: sağ altta küçük bir hap ("2 yeni ihlal · Yasak bölge") belirir.
     Hapa basınca kanıt kareli kartlar hapın üstünde açılır (masaüstünde en çok
     2, telefonda 1; önce kritik, sonra yeni); yeniden basınca, Esc ile (odak
     içerikte de olsa) ya da ekran değişince kapanır, İncele de kapatır; hap
     yerinde kalır. Alçak ekranda liste kendi içinde kayar (pano.css 7f).
     Hapın çarpısı o an bekleyenlerin hepsini kapatır. Kritik uyarı
     kapatılana, incelenene ya da rapordan düşene dek
     kalır; yüksek önemli TESPIT_KAPANIS_MS sonra kendiliğinden kapanır (kart
     açıkken üstündeyken ya da odaktayken beklenir). Kapatılan uyarı bu sekmede
     (sessionStorage) yeniden açılmaz, sayfa yenilense de. Bağlantı canlı
     değilken yeni uyarı açılmaz. Kit kapalıysa (data-kit="kapali") hap da kart
     da yoktur. Güven, nesne ve tespit kutusu sözleşmede yok
     (SONRA-YAPILACAKLAR.md): kartta yazmaz. */
  const TESPIT_TAZE_MS = 15 * 60 * 1000;
  const TESPIT_KAPANIS_MS = 20000;
  const TESPIT_KAPANAN_ANAHTARI = "tespitKapanan";
  const tespitler = new Map(); // olay kimliği -> { kart, olay, uzerinde, zaman }
  const tespitKapanan = new Set(tespitKapananOku()); // kapatılan ya da süresi biten olay kimlikleri
  let tespitAcik = false; // kartlar hapın üstünde açık mı
  let tespitRaporu = null; // son çizilen rapor (elle kapatınca yeniden çizmek için)
  let tespitBekleyen = []; // hapın saydığı olay kimlikleri

  function tespitKapananOku() {
    try {
      const liste = JSON.parse(sessionStorage.getItem(TESPIT_KAPANAN_ANAHTARI) || "[]");
      return Array.isArray(liste) ? liste.map(String) : [];
    } catch (e) {
      return [];
    }
  }

  function tespitKapananYaz() {
    try {
      sessionStorage.setItem(TESPIT_KAPANAN_ANAHTARI, JSON.stringify([...tespitKapanan].slice(-200)));
    } catch (e) {
      /* gizli pencere ya da dolu depo: yalnız bu sayfada hatırlanır */
    }
  }

  function kitAcik() {
    return document.documentElement.getAttribute("data-kit") === "yumusak";
  }

  function tespitSurer(o) {
    return o.tur === "ihlal" && !!o.id && o.durum === "new" && !inceleDurum.has(String(o.id));
  }

  function tespitAdayi(o) {
    return (
      tespitSurer(o) &&
      (o.onem === "critical" || o.onem === "high") &&
      !tespitKapanan.has(String(o.id)) &&
      simdiMs() - Date.parse(o.zaman) < TESPIT_TAZE_MS
    );
  }

  function tespitKapat(kimlik, kalici) {
    const t = tespitler.get(kimlik);
    if (kalici && !tespitKapanan.has(kimlik)) {
      tespitKapanan.add(kimlik);
      tespitKapananYaz();
    }
    if (!t) return;
    clearTimeout(t.zaman);
    t.kart.remove();
    tespitler.delete(kimlik);
  }

  /* Elle kapatınca: yeniden çiz, odak kaybolmasın (hap ya da sayfa başlığı) */
  function tespitElleKapat(kimlikler) {
    const odaktaydi = $("bildirimler").contains(document.activeElement);
    for (const kimlik of kimlikler) tespitKapat(kimlik, true);
    tespitleriCiz(tespitRaporu);
    if (odaktaydi) {
      const hedef = $("tespit-hapi").hidden ? $("gorunum-basligi") : $("tespit-hapi-ac");
      hedef.focus({ preventScroll: true });
    }
  }

  function tespitAcikAyarla(acik) {
    tespitAcik = acik && tespitler.size > 0;
    $("tespit-listesi").hidden = !tespitAcik;
    $("tespit-hapi-ac").setAttribute("aria-expanded", String(tespitAcik));
  }

  /* Hap: bekleyen sayısı ve en önemlisinin adı; yeni bir uyarı gelince nokta
     bir kez atar (içeriğin önüne çıkmadan dikkat çeker) */
  function tespitHapiCiz(adaylar) {
    const hap = $("tespit-hapi");
    tespitBekleyen = adaylar.map((o) => String(o.id));
    if (!adaylar.length) {
      hap.hidden = true;
      tespitAcikAyarla(false);
      return;
    }
    const ilk = adaylar[0];
    hap.dataset.ton = ilk.onem === "critical" ? "tehlike" : "vurgu";
    const metin = (adaylar.length > 1 ? adaylar.length + " yeni ihlal" : "Yeni ihlal") + " · " + ilk.baslik;
    const yazi = $("tespit-hapi-metni");
    if (yazi.textContent !== metin) {
      yazi.textContent = metin;
      // Uzun başlık hapta üç noktayla kısalır: tam metin üstüne gelince okunur
      $("tespit-hapi-ac").title = metin;
      hap.classList.remove("yeni");
      void hap.offsetWidth;
      hap.classList.add("yeni");
    }
    hap.hidden = false;
    tespitAcikAyarla(tespitAcik);
  }

  function tespitleriCiz(rapor) {
    tespitRaporu = rapor;
    const olaylar = rapor && kitAcik() ? rapor.son_olaylar : [];
    const bulunan = new Map(olaylar.map((o) => [String(o.id), o]));
    for (const [kimlik, t] of tespitler) {
      const o = bulunan.get(kimlik);
      if (!o || !tespitSurer(o)) tespitKapat(kimlik, true);
      else t.olay = o;
    }
    const yeniAcilir = canliMi() && !eskiRaporGunu();
    const adaylar = olaylar.filter((o) => tespitler.has(String(o.id)) || (yeniAcilir && tespitAdayi(o)));
    adaylar.sort(function (a, b) {
      const kritik = (b.onem === "critical") - (a.onem === "critical");
      return kritik || Date.parse(b.zaman) - Date.parse(a.zaman);
    });
    const istenen = adaylar.slice(0, darEkran() ? 1 : 2);
    const kalacak = new Set(istenen.map((o) => String(o.id)));
    // Yer açmak için kapanan kart kalıcı kapanmaz: sırası gelince geri gelir
    for (const kimlik of [...tespitler.keys()]) if (!kalacak.has(kimlik)) tespitKapat(kimlik, false);
    const liste = $("tespit-listesi");
    let onceki = null;
    for (const o of istenen) {
      const kimlik = String(o.id);
      let t = tespitler.get(kimlik);
      if (!t) {
        t = { olay: o, uzerinde: false, zaman: 0 };
        t.kart = tespitKarti(t, kimlik);
        tespitler.set(kimlik, t);
        if (o.onem !== "critical") tespitZamanla(t, kimlik, TESPIT_KAPANIS_MS);
      }
      // Sıra: kart yalnız yeri değiştiyse taşınır (taşımak animasyonu yeniden oynatır)
      const yer = onceki ? onceki.nextSibling : liste.firstChild;
      if (t.kart !== yer) liste.insertBefore(t.kart, yer);
      onceki = t.kart;
    }
    tespitHapiCiz(adaylar);
  }

  $("tespit-hapi-ac").addEventListener("click", function () {
    tespitAcikAyarla(!tespitAcik);
  });
  $("tespit-hapi-kapat").addEventListener("click", function () {
    tespitElleKapat([...new Set([...tespitler.keys(), ...tespitBekleyen])]);
  });
  $("bildirimler").addEventListener("keydown", function (olay) {
    if (olay.key !== "Escape" || !tespitAcik) return;
    if (!$("tespit-listesi").contains(olay.target) && !$("tespit-hapi").contains(olay.target)) return;
    olay.preventDefault();
    tespitAcikAyarla(false);
    $("tespit-hapi-ac").focus();
  });
  /* Odak içerikteyken de Esc açık kartları kapatır (odak kartın altında
     kalmasın); odak yerinde kalır. Önce açık onay kutusu ve hesap menüsü
     kapanır (onlar Esc'yi alırsa defaultPrevented), kanıt penceresi Esc'yi
     kendisi işler. Açık açılır liste (base-select) Esc'yi önce kendisi alır
     ama defaultPrevented demez: o basış yalnız listeyi kapatır. */
  function acikSecimde(hedef) {
    const secim = hedef && hedef.closest ? hedef.closest("select") : null;
    if (!secim) return false;
    try {
      return secim.matches(":open");
    } catch (hata) {
      return false; // :open bilinmiyorsa liste de yerel: Esc sayfaya gelmez
    }
  }
  document.addEventListener("keydown", function (olay) {
    if (olay.key !== "Escape" || olay.defaultPrevented || !tespitAcik) return;
    if ($("foto-penceresi").open || acikSecimde(olay.target)) return;
    tespitAcikAyarla(false);
  });

  function tespitZamanla(t, kimlik, ms) {
    clearTimeout(t.zaman);
    t.zaman = setTimeout(function () {
      if (!t.uzerinde) tespitKapat(kimlik, true);
    }, ms);
  }

  /* Kart: gece paneli (komut bildirimleri gibi iki temada da koyu), kanıt
     karesi, ŞİDDET · KAMERA, başlık, saat / süre, eylemler. Duyuru
     #bildirimler'in aria-live'ındandır. */
  function tespitKarti(t, kimlik) {
    const o = t.olay;
    const ton = o.onem === "critical" ? "tehlike" : "vurgu";
    const kart = el("article", "tespit gece");
    kart.dataset.ton = ton;
    const kamera = (o.yer || "").split(" · ")[0];
    kart.setAttribute("aria-label", "Yeni ihlal: " + o.baslik + (kamera ? ", " + kamera : ""));
    function bekle(uzerinde) {
      t.uzerinde = uzerinde;
      if (!uzerinde && t.olay.onem !== "critical") tespitZamanla(t, kimlik, 4000);
    }
    kart.addEventListener("mouseenter", () => bekle(true));
    kart.addEventListener("mouseleave", () => bekle(kart.contains(document.activeElement)));
    kart.addEventListener("focusin", () => bekle(true));
    kart.addEventListener("focusout", function (olay) {
      if (!kart.contains(olay.relatedTarget)) bekle(kart.matches(":hover"));
    });

    const kare = el("figure", "tespit-kare");
    if (o.foto) {
      const resim = el("img");
      resim.alt = "Kanıt fotoğrafı";
      resim.width = 88;
      resim.height = 88;
      resim.addEventListener("error", function () {
        resim.replaceWith(simge("i-foto"));
      });
      resim.src = DEMO ? DEMO.fotoAdresi(o.id) : "/api/foto?olay=" + o.id;
      kare.appendChild(resim);
    } else {
      kare.appendChild(simge("i-foto"));
    }
    if (o.suruyor) kare.appendChild(el("span", "canli"));

    const govde = el("div", "tespit-govde");
    const siddet = el("p", "siddet", [o.onem_adi || "Yeni ihlal", kamera].filter(Boolean).join(" · ").toLocaleUpperCase("tr-TR"));
    siddet.dataset.ton = ton;
    const bilgi = el("p", "tespit-bilgi");
    bilgi.appendChild(el("span", "", saatMetni(o.zaman)));
    if (o.suruyor) bilgi.appendChild(el("span", "", "Sürüyor"));
    else if (o.sure) bilgi.appendChild(el("span", "", o.sure));
    const bolum = (o.yer || "").split(" · ")[1];
    if (bolum) bilgi.appendChild(el("span", "", bolum));
    const hata = el("p", "hata incele-hatasi");
    hata.setAttribute("role", "alert");
    govde.append(siddet, el("b", "", o.baslik), bilgi, hata);

    const kapat = el("button", "ikon-dugme tespit-kapat");
    kapat.type = "button";
    kapat.setAttribute("aria-label", "Kartı kapat");
    kapat.appendChild(simge("i-kapat"));
    kapat.addEventListener("click", () => tespitElleKapat([kimlik]));

    const eylem = el("div", "tespit-eylem");
    if (inceleGosterilsin(o)) {
      const yanlis = el("button", "dugme noktali");
      yanlis.type = "button";
      yanlis.appendChild(el("span", "", "Yanlış alarm"));
      yanlis.addEventListener("click", function () {
        if (ciftDokunus(yanlis, "Emin misiniz?", kart)) inceleGonder(t.olay, "false_alarm", yanlis);
      });
      eylem.appendChild(yanlis);
    } else {
      eylem.classList.add("tek");
    }
    const incele = el("button", "dugme koyu");
    incele.type = "button";
    incele.appendChild(el("span", "", "İncele"));
    incele.addEventListener("click", function () {
      // Pencere kapanınca odak gizlenen karta değil hapa dönsün
      $("tespit-hapi-ac").focus({ preventScroll: true });
      tespitAcikAyarla(false);
      fotoAc(t.olay);
    });
    eylem.appendChild(incele);

    kart.append(kare, govde, kapat, eylem);
    if (window.panoKit) window.panoKit.flas(kare);
    return kart;
  }

  // ---------------------------------------------------------------- yönetim

  function yonetimDinliyor() {
    return aktifGorunum === "yonetim" && Date.now() - sonEtkilesim < DINLEME_SURESI_MS;
  }

  /* Açık (bitmemiş) bir ağır komut (yeniden başlatma / güncelleme) var mı. */
  function acikAgirKomut(veri) {
    const komutlar = (veri.mudahale && veri.mudahale.komutlar) || [];
    return (
      komutlar.find(
        (k) =>
          AGIR_TURLERI.includes(k.tur) &&
          (k.durum === "bekliyor" || k.durum === "iletildi" || k.durum === "suruyor")
      ) || null
    );
  }

  /* Yönetim hali: yönetim açık mı, fabrika dinliyor mu, açık ağır komut var mı
     (docs/19 §3.8, O10). Ağır iş sürerken "haber yok" yerine "sürüyor" der. */
  function yonetimHali(veri) {
    const rapor = veri.rapor;
    const y = rapor && rapor.yonetim;
    const durum = baglantiDurumu(veri);
    const agir = acikAgirKomut(veri);
    if (durum !== "canli") {
      let sebep = durum === "kapandi" && rapor ? rapor.kapanis_sebebi : "";
      // Bilgisayar yeniden başlarken kapanış raporu gelmez: bant açık komuttan kurulur
      if (agir && agir.tur === "bilgisayari_yeniden_baslat") sebep = "bilgisayar";
      if (!sebep && agir) sebep = agir.tur === "guncelle" ? "guncelleme" : "yeniden_baslatma";
      if (sebep === "bilgisayar") {
        return {
          acik: false,
          agir: true,
          sinif: "uyari",
          kisa: "Bilgisayar yeniden başlatılıyor",
          alt: "Program birkaç dakika kapalı kalabilir; bilgisayar açılınca kendiliğinden başlar.",
        };
      }
      if (sebep === "guncelleme" || sebep === "yeniden_baslatma") {
        const ad = sebep === "guncelleme" ? "Güncelleme" : "Yeniden başlatma";
        const sinir = sebep === "guncelleme" ? 600 : 300;
        const gecikme = gecikmeSn(veri);
        if (durum === "kapandi" && gecikme !== null && gecikme > sinir) {
          return {
            acik: false,
            sinif: "tehlike",
            kisa: "Program açılmadı",
            alt: ad + "den sonra program kendiliğinden açılmadı; fabrikadaki bilgisayara bakılmalı.",
          };
        }
        return {
          acik: false,
          agir: true,
          sinif: "uyari",
          kisa: sebep === "guncelleme" ? "Güncelleme sürüyor" : "Yeniden başlatılıyor",
          alt: "Program birkaç dakika kapalı kalabilir.",
        };
      }
      return {
        acik: false,
        sinif: "tehlike",
        kisa: "Bağlantı yok",
        alt: "Kapalı bir program siteden açılamaz; fabrikada bilgisayarı ve Kontrol Paneli'ni kontrol edin.",
      };
    }
    if (!y || !y.acik) {
      return {
        acik: false,
        sinif: "",
        kisa: "Yönetim kapalı",
        alt:
          "Fabrikadaki bilgisayarda Ayarlar → Uzak izleme panosu → Uzaktan yönetim'i " +
          '"Açık" yapıp sistemi yeniden başlatın.',
      };
    }
    if (agir) {
      return {
        acik: true,
        agir: true,
        sinif: "uyari",
        kisa:
          agir.tur === "guncelle"
            ? "Güncelleme sürüyor"
            : agir.tur === "bilgisayari_yeniden_baslat"
              ? "Bilgisayar yeniden başlatılıyor"
              : "Yeniden başlatılıyor",
        alt: "",
      };
    }
    if (!yonetimDinliyor()) {
      return {
        acik: true,
        bekliyor: true,
        sinif: "",
        kisa: "Dinleme beklemede",
        alt: "Ekrana 10 dakikadır dokunulmadı. Fabrikanın komutları sık sorması için sürdürün.",
      };
    }
    const yas = veri.mudahale ? veri.mudahale.yoklama_yasi_sn : null;
    if (yas !== null && yas !== undefined && yas <= DINLIYOR_SN) {
      return { acik: true, sinif: "basari", kisa: "Fabrika dinliyor", alt: "" };
    }
    return {
      acik: true,
      sinif: "uyari",
      kisa: "Birazdan dinler",
      alt:
        "Bu ekran açıkken fabrika bir sonraki raporunda sık sormaya başlar. İşlemi şimdi " +
        "gönderebilirsiniz; sırada bekler.",
    };
  }

  const KURULUM_ADLARI = { paket: "Paket (Windows)", git: "Kaynak (git)", diger: "Diğer" };

  /* Kurulum adı Bilgisayar kartıyla aynı: programın gönderdiği kurulum_turu;
     eski program göndermezse yonetim.kurulum'un adı (paket/git/diger). Adı
     program yazınca git kaynak kurulumu söylenmiyordu: "git" adın parantezine
     (yoksa sonuna) eklenir (sahibinin onayı 19.11.2026, G46). */
  function kurulumAdi(y, b) {
    const ad = b.kurulum_turu || KURULUM_ADLARI[y.kurulum] || y.kurulum;
    if (y.kurulum !== "git" || !b.kurulum_turu || /\bgit\b/i.test(ad)) return ad;
    return ad.endsWith(")") ? ad.slice(0, -1) + ", git)" : ad + " (git)";
  }

  function yonetimProgramCiz(rapor) {
    const p = (rapor && rapor.program) || {};
    const yapi = p.yapi || {};
    const y = rapor && rapor.yonetim;
    const b = (rapor && rapor.bilgisayar) || {};
    $("program-adi").textContent = rapor ? (p.ad || "Program") + (p.surum ? " " + p.surum : "") : "Program";
    const meta = [];
    if (yapi.commit) meta.push("Yapı " + yapi.commit.slice(0, 7));
    if (yapi.tarih) meta.push(gunMetni(yapi.tarih));
    if (y && y.kurulum) meta.push(kurulumAdi(y, b));
    $("yonetim-program").textContent = rapor
      ? meta.join(" · ") || "Yapı bilgisi gönderilmiyor"
      : "Fabrikadan henüz rapor gelmedi";
  }

  function yonetimSebep(acik, y, tur, kapi) {
    if (!acik || !y) return "";
    if (!(y.isler || []).includes(tur)) return "Fabrika programı bu işi bilmiyor; programı güncelleyin.";
    if (kapi && !kapi.mumkun) return kapi.sebep || "Şu an yapılamıyor.";
    return "";
  }

  function otomatikGuncellemeMetni(acik, y) {
    const metin = acik && y && typeof y.otomatik_guncelleme === "string" ? y.otomatik_guncelleme : "";
    return metin ? "Otomatik güncelleme: " + metin : "";
  }

  function sebepGoster(kimlik, metin) {
    $(kimlik).textContent = metin;
    $(kimlik).hidden = !metin;
  }

  function yonetimKomutlariCiz(veri) {
    const komutlar = birlesikKomutlar(veri, YONETIM_TURLERI);
    const liste = $("yonetim-komutlar");
    odagiKoru(liste, function () {
      temizle(liste);
      if (!komutlar.length) {
        liste.appendChild(el("li", "bos-satir", "Henüz işlem yok; teşhis, yeniden başlatma ve güncelleme burada görünür"));
      }
      for (const k of komutlar) liste.appendChild(komutSatiri(k, true));
    });
  }

  function yonetimiCiz(veri) {
    const hal = yonetimHali(veri);
    hapCiz("yonetim-hapi", "yonetim-hap-metni", hal.sinif, hal.kisa);
    $("yonetim-alt").textContent = hal.alt;
    $("yonetim-durumu").hidden = !hal.alt;
    $("yonetim-surdur").hidden = !hal.bekliyor;
    yonetimProgramCiz(veri.rapor);
    const y = veri.rapor && veri.rapor.yonetim;
    const acik = !!(hal.acik && y && y.acik);
    const teshisVar = acik && (y.isler || []).includes("teshis");
    const yrb = y && y.yeniden_baslatma;
    const gnc = y && y.guncelleme;
    const bil = y && y.bilgisayar_yeniden_baslatma;
    const yenidenVar = acik && !hal.agir && (y.isler || []).includes("yeniden_baslat") && yrb && yrb.mumkun;
    const guncelleVar = acik && !hal.agir && (y.isler || []).includes("guncelle") && gnc && gnc.mumkun;
    // Bilgisayarı yeniden başlatma yalnız yetkisi olana (Yönetici) görünür
    const bilgisayarYetkili = yetkili("komut.bilgisayari_yeniden_baslat");
    const bilgisayarVar =
      bilgisayarYetkili && acik && !hal.agir && (y.isler || []).includes("bilgisayari_yeniden_baslat") && bil && bil.mumkun;
    $("teshis-dugmesi").disabled = !teshisVar;
    $("yeniden-dugmesi").disabled = !yenidenVar;
    $("guncelle-dugmesi").disabled = !guncelleVar;
    $("bilgisayar-karti").hidden = !bilgisayarYetkili;
    $("bilgisayar-dugmesi").disabled = !bilgisayarVar;
    // Yedek al (G70): yalnız yetkisi olana (Yönetici) görünür; ağır iş değildir ama
    // ağır iş sürerken kapalıdır (program da reddeder). Eski program işi bilmez:
    // düğme kapalı, sebebi kartta.
    const yedekYetkili = yetkili("komut.yedek_al");
    const yedekVar = yedekYetkili && acik && !hal.agir && (y.isler || []).includes("yedek_al");
    $("yedek-karti").hidden = !yedekYetkili;
    $("yedek-dugmesi").disabled = !yedekVar;
    sebepGoster("yedek-sebep", hal.agir ? "" : yonetimSebep(acik, y, "yedek_al", null));
    sebepGoster("yeniden-sebep", hal.agir ? "" : yonetimSebep(acik, y, "yeniden_baslat", yrb));
    sebepGoster("guncelle-sebep", hal.agir ? "" : yonetimSebep(acik, y, "guncelle", gnc));
    sebepGoster("bilgisayar-sebep", hal.agir ? "" : yonetimSebep(acik, y, "bilgisayari_yeniden_baslat", bil));
    // Otomatik güncellemenin ayarı ve son sonucu (19.11.2026, G46): programın
    // gönderdiği metin, sitede süzülmüş; eski program göndermez, satır çıkmaz
    sebepGoster("guncelle-otomatik", otomatikGuncellemeMetni(acik, y));
    // GitHub indirme anahtarının süresi dolmak üzere (30.11.2026, G75): programın
    // metni, sarı satır; uyarı yokken alan gelmez, satır çıkmaz. Teknik bakım işi:
    // yalnız kurucuya (kurulumu yapan) görünür, fabrikanın kullanıcısına değil.
    sebepGoster("guncelle-anahtar", oturum && oturum.kurucu ? anahtarUyarisiMetni(acik, y) : "");
    $("islem-notu").hidden = !hal.agir;
    surumListesiniCiz(acik, y, guncelleVar);
    if (!yenidenVar) yenidenOnayiniKapat();
    if (!guncelleVar) guncelleOnayiniKapat();
    if (!bilgisayarVar) bilgisayarOnayiniKapat();
    if (!yedekVar) yedekOnayiniKapat();
    // Uzak masaüstü (30.11.2026, G77): yalnız yetkisi olana (Yönetici) görünür; ağır iş
    // değildir. Açma şifreli onayla, kapatma (yalnız açıkken) çift dokunuşla gider.
    // Eski program iki işi bilmez: düğme kapalı, sebebi kartta.
    const umAcYetkili = yetkili("komut.uzak_masaustu_ac");
    const umKapatYetkili = yetkili("komut.uzak_masaustu_kapat");
    const um = uzakMasaustuHali(acik, y, umAcYetkili, umKapatYetkili);
    $("uzak-masaustu-karti").hidden = !umAcYetkili && !umKapatYetkili;
    sebepGoster("uzak-masaustu-durumu", um.metin);
    if (!um.ac) uzakMasaustuOnayiniKapat();
    $("uzak-masaustu-dugmesi").hidden = !umAcYetkili || um.oturum || !$("uzak-masaustu-onayi").hidden;
    $("uzak-masaustu-dugmesi").disabled = !um.ac;
    $("uzak-masaustu-kapat-kutusu").hidden = !um.kapat;
    uzakBilgiCiz(veri);
    yonetimKomutlariCiz(veri);
  }

  function anahtarUyarisiMetni(acik, y) {
    return acik && y && typeof y.anahtar_uyarisi === "string" ? y.anahtar_uyarisi : "";
  }

  /* Bitiş anı (epoch saniye) ekranda "SS:DD", panonun öteki saatleri gibi fabrikanın
     saatiyle; 0 ya da yoksa boş. */
  function epochSaati(sn) {
    return typeof sn === "number" && sn > 0 ? saatMetni(new Date(sn * 1000).toISOString()) : "";
  }

  /* Uzak masaüstü kartının hali (G77, docs/19 §4.12): durum satırı ("Kapalı" /
     "Açık: ad, en geç SS:DD" / yapılamama sebebi / eski programın sebebi), açma
     düğmesi açık mı, kapatma düğmesi görünür mü, oturum açık mı. Raporun
     yonetim.uzak_masaustu'su şifre ve RustDesk kimliği taşımaz. */
  function uzakMasaustuHali(acik, y, acYetkili, kapatYetkili) {
    const kapali = { metin: "", ac: false, kapat: false, oturum: false };
    if (!acik || !y) return kapali;
    const isler = y.isler || [];
    const um = y.uzak_masaustu || {};
    if (!isler.includes("uzak_masaustu_ac") || !isler.includes("uzak_masaustu_kapat")) {
      return { ...kapali, metin: "Fabrika programı bu işi bilmiyor; programı güncelleyin." };
    }
    if (um.acik) {
      const saat = epochSaati(um.bitis);
      return {
        metin: "Açık" + (um.kim ? ": " + um.kim : "") + (saat ? ", en geç " + saat : ""),
        ac: false,
        kapat: !!kapatYetkili,
        oturum: true,
      };
    }
    if (!um.mumkun) return { ...kapali, metin: um.sebep || "Şu an açılamıyor." };
    return { ...kapali, metin: "Kapalı", ac: !!acYetkili };
  }

  function uzakMasaustuOnayiniKapat() {
    // Açık değilken dokunulmaz: oturum açıkken gizli duran Aç düğmesi geri gelmesin
    if ($("uzak-masaustu-onayi").hidden) return;
    const icinde = $("uzak-masaustu-onayi").contains(document.activeElement);
    $("uzak-masaustu-onayi").hidden = true;
    $("uzak-masaustu-dugmesi").hidden = false;
    if (icinde) $("uzak-masaustu-dugmesi").focus();
    $("uzak-masaustu-sifre").value = "";
    $("uzak-masaustu-sifre").removeAttribute("aria-invalid");
  }

  /* /api/durum?yonetim=1'in uzak_masaustu_bilgi'si: şifre (yalnız bir kez gelir)
     bellekteki değişkene alınır ve cevaptan silinir, sonVeri'de durmaz. Yönetim
     sorgusunun cevabında bu oturumun bilgisi yoksa oturum kapanmış ya da yenisi
     açılmıştır: eski şifre geçersizdir, kutu kapanır. */
  function uzakBilgiyiAyir(veri, yonetimSorgusu) {
    const b = veri.uzak_masaustu_bilgi;
    if (b && typeof b.sifre === "string" && b.sifre) {
      uzakBilgi = { komut_id: b.komut_id, kimlik: b.kimlik, sifre: b.sifre, bitis: b.bitis };
      delete b.sifre;
    } else if (yonetimSorgusu && uzakBilgi && (!b || b.komut_id !== uzakBilgi.komut_id)) {
      uzakBilgiyiKapat();
    }
  }

  /* Bilgi kutusu: şifre bellekteyse RustDesk kimliği ve şifre (yalnız textContent),
     Kopyala düğmeleri ve bitiş. Şifre daha önce gösterildiyse (sayfa yenilendi ya
     da kutu kapatıldı) yalnız kimlik satırı. */
  function uzakBilgiCiz(veri) {
    if (uzakBilgi && !(uzakBilgi.bitis * 1000 > simdiMs())) uzakBilgiyiKapat();
    const yeni = !!uzakBilgi && $("uzak-bilgi").hidden;
    if (uzakBilgi) {
      yaz($("uzak-bilgi-kimlik"), uzakBilgi.kimlik);
      yaz($("uzak-bilgi-sifre"), uzakBilgi.sifre);
      yaz($("uzak-bilgi-bitis"), "En geç " + epochSaati(uzakBilgi.bitis) + " kapanır.");
    }
    $("uzak-bilgi").hidden = !uzakBilgi;
    if (yeni) duyur("Uzak masaüstü açıldı; RustDesk kimliği ve şifresi Yönetim'deki kartta.");
    const b = veri.uzak_masaustu_bilgi;
    const kimlik =
      !uzakBilgi && b && b.kimlik
        ? "RustDesk kimliği: " + b.kimlik + ". Şifre bir kez gösterildi; gerekirse kapatıp yeniden açın."
        : "";
    sebepGoster("uzak-masaustu-kimligi", kimlik);
  }

  function uzakBilgiyiKapat() {
    uzakBilgi = null;
    for (const kimlik of ["uzak-bilgi-kimlik", "uzak-bilgi-sifre", "uzak-bilgi-bitis"]) {
      $(kimlik).textContent = "";
    }
    kopyaDugmesiniSifirla($("uzak-bilgi-kimlik-kopyala"));
    kopyaDugmesiniSifirla($("uzak-bilgi-sifre-kopyala"));
    const icinde = $("uzak-bilgi").contains(document.activeElement);
    $("uzak-bilgi").hidden = true;
    if (icinde) $("uzak-masaustu-baslik").focus();
  }

  function yenidenOnayiniKapat() {
    const icinde = $("yeniden-onayi").contains(document.activeElement);
    $("yeniden-onayi").hidden = true;
    $("yeniden-dugmesi").hidden = false;
    if (icinde) $("yeniden-dugmesi").focus(); // gizlenen kutudaki odak <body>'ye düşmesin
    $("yeniden-sifre").value = "";
    $("yeniden-sifre").removeAttribute("aria-invalid");
  }
  function guncelleOnayiniKapat() {
    const icinde = $("guncelle-onayi").contains(document.activeElement);
    $("guncelle-onayi").hidden = true;
    $("guncelle-dugmesi").hidden = false;
    if (icinde) $("guncelle-dugmesi").focus();
    $("guncelle-sifre").value = "";
    $("guncelle-sifre").removeAttribute("aria-invalid");
    surumSeciminiSifirla();
  }

  /* Sürüm seçerek kurma (02.12.2026, G79; DALSAN docs/19 §5.3a). Liste programın
     raporundan gelir (yonetim.surumler, yeniden eskiye); yalnız sürüm seçmeyi bilen
     programda (yonetim.surum_secimi) görünür: bilmeyen program seçimi okumaz, en
     yenisini kurardı. "Bu sürümü kur" Güncelle'nin onay formunu seçilen sürümle açar;
     komut aynı yoldan (onay şifresi, tek ağır iş, saatte 3 ağır iş) gider. */
  let secilenSurum = null; // {secim, calistirma, ...} ya da null: en son sürüm

  function surumEtiketi(s) {
    return "Sürüm " + s.calistirma;
  }

  function surumSeciminiSifirla() {
    secilenSurum = null;
    $("guncelle-secim-notu").hidden = true;
    $("guncelle-secim-notu").textContent = "";
    $("guncelle-gonder").textContent = "Evet, güncelle";
  }

  function surumListesiniCiz(acik, y, guncelleVar) {
    const liste = acik && y && y.surum_secimi === true && Array.isArray(y.surumler) ? y.surumler : [];
    $("surum-listesi").hidden = liste.length === 0;
    const ul = $("surum-satirlari");
    const imza = JSON.stringify([liste, guncelleVar]);
    if (ul.dataset.imza === imza) return; // her tazelemede yeniden kurulmaz (odak kalır)
    ul.dataset.imza = imza;
    const odaktaki = ul.contains(document.activeElement) ? document.activeElement.dataset.secim : "";
    let odaklanacak = null;
    temizle(ul);
    liste.forEach(function (s, sira) {
      const li = el("li", "surum-satiri");
      const bilgi = el("div", "surum-bilgi");
      bilgi.appendChild(el("b", "", surumEtiketi(s)));
      const alt = [s.tarih ? tarihSaatMetni(s.tarih) : "", s.secim.slice(0, 7)].filter(Boolean);
      bilgi.appendChild(el("span", "", alt.join(" · ")));
      li.appendChild(bilgi);
      const rozetler = el("span", "rozetler");
      if (sira === 0) rozetler.appendChild(rozet("En yeni", "bilgi"));
      if (s.kurulu) rozetler.appendChild(rozet("Kurulu", "basari"));
      if (s.bozuk) rozetler.appendChild(rozet("Daha önce açılmadı", "tehlike"));
      else if (!s.secilebilir && !s.kurulu) rozetler.appendChild(rozet("Seçilemez", ""));
      if (rozetler.firstChild) bilgi.appendChild(rozetler);
      if (!s.kurulu && !s.bozuk && s.secilebilir) {
        const dugme = el("button", "dugme ikincil kucuk", "Bu sürümü kur");
        dugme.type = "button";
        dugme.dataset.secim = s.secim;
        dugme.disabled = !guncelleVar;
        dugme.setAttribute("aria-label", surumEtiketi(s) + " sürümünü kur");
        dugme.addEventListener("click", function () {
          surumOnayiniAc(s);
        });
        li.appendChild(dugme);
        if (odaktaki === s.secim) odaklanacak = dugme;
      }
      ul.appendChild(li);
    });
    if (odaklanacak) odaklanacak.focus();
  }

  function surumOnayiniAc(s) {
    $("guncelle-dugmesi").click(); // aynı onay formu; öteki formlar kapanır, seçim sıfırlanır
    secilenSurum = s;
    const y = sonVeri && sonVeri.rapor && sonVeri.rapor.yonetim;
    const kurulu = ((y && y.surumler) || []).find((x) => x.kurulu);
    const eski = !!kurulu && s.calistirma < kurulu.calistirma;
    $("guncelle-secim-notu").textContent =
      surumEtiketi(s) +
      " (" +
      s.secim.slice(0, 7) +
      ") kurulacak." +
      (eski
        ? " Bu, kurulu sürümden eski: veritabanı korunur. Fabrikada gece otomatik güncelleme açıksa o gece en yeni sürüme çıkılır."
        : "");
    $("guncelle-secim-notu").hidden = false;
    $("guncelle-gonder").textContent = "Evet, bu sürümü kur";
  }
  function bilgisayarOnayiniKapat() {
    const icinde = $("bilgisayar-onayi").contains(document.activeElement);
    $("bilgisayar-onayi").hidden = true;
    $("bilgisayar-dugmesi").hidden = false;
    if (icinde) $("bilgisayar-dugmesi").focus();
    $("bilgisayar-sifre").value = "";
    $("bilgisayar-sifre").removeAttribute("aria-invalid");
  }
  function yedekOnayiniKapat() {
    const icinde = $("yedek-onayi").contains(document.activeElement);
    $("yedek-onayi").hidden = true;
    $("yedek-dugmesi").hidden = false;
    if (icinde) $("yedek-dugmesi").focus();
    $("yedek-sifre").value = "";
    $("yedek-sifre").removeAttribute("aria-invalid");
  }

  $("yonetim-surdur").addEventListener("click", function () {
    sonEtkilesim = Date.now();
    if (sonVeri) yonetimiCiz(sonVeri);
    yukle();
  });

  $("teshis-dugmesi").addEventListener("click", async function () {
    $("teshis-hatasi").textContent = "";
    this.disabled = true;
    try {
      await mudahaleGonder({ tur: "teshis" });
      setTimeout(yukle, 1500);
    } catch (hata) {
      $("teshis-hatasi").textContent = hata.message;
    } finally {
      this.disabled = false;
    }
  });

  /* Şifreli Yönetim işleri (ağır işler ve yedek): düğme kartın içinde onay
     formunu açar, formda şifre istenir (docs/19 §3.9). Form açıkken düğme gizlenir. */
  function agirOnay(ac, kapat, sifreKimlik, hataKimlik, tur, secenek) {
    // secenek (isteğe bağlı): {ek: () => ek alanlar, sifirla: () => void} (G79: seçilen sürüm)
    const ek = (secenek && secenek.ek) || (() => ({}));
    const sifirla = (secenek && secenek.sifirla) || (() => {});
    ac.addEventListener("click", function () {
      guncelleOnayiniKapat();
      yenidenOnayiniKapat();
      bilgisayarOnayiniKapat();
      yedekOnayiniKapat();
      uzakMasaustuOnayiniKapat();
      $(hataKimlik).textContent = "";
      kapat.onayi.hidden = false;
      ac.hidden = true;
      $(sifreKimlik).focus();
    });
    kapat.vazgec.addEventListener("click", function () {
      kapat.onayi.hidden = true;
      ac.hidden = false;
      $(sifreKimlik).value = "";
      sifirla();
      ac.focus();
    });
    async function gonder() {
      $(hataKimlik).textContent = "";
      const sifre = $(sifreKimlik).value;
      if (!sifre) $(sifreKimlik).setAttribute("aria-invalid", "true");
      else $(sifreKimlik).removeAttribute("aria-invalid");
      if (!sifre) {
        $(hataKimlik).textContent = "Onaylamak için şifrenizi yazın.";
        $(sifreKimlik).focus();
        return;
      }
      kapat.gonder.disabled = true;
      try {
        await mudahaleGonder(Object.assign({ tur: tur, sifre: sifre }, ek()));
        kapat.onayi.hidden = true;
        ac.hidden = false;
        $(sifreKimlik).value = "";
        sifirla();
        setTimeout(yukle, 1500);
      } catch (hata) {
        $(hataKimlik).textContent = hata.message;
      } finally {
        kapat.gonder.disabled = false;
      }
    }
    kapat.gonder.addEventListener("click", gonder);
    $(sifreKimlik).addEventListener("keydown", function (olay) {
      if (olay.key === "Enter") {
        olay.preventDefault();
        gonder();
      }
    });
  }
  agirOnay(
    $("yeniden-dugmesi"),
    { onayi: $("yeniden-onayi"), vazgec: $("yeniden-vazgec"), gonder: $("yeniden-gonder") },
    "yeniden-sifre",
    "yeniden-hatasi",
    "yeniden_baslat"
  );
  agirOnay(
    $("bilgisayar-dugmesi"),
    { onayi: $("bilgisayar-onayi"), vazgec: $("bilgisayar-vazgec"), gonder: $("bilgisayar-gonder") },
    "bilgisayar-sifre",
    "bilgisayar-hatasi",
    "bilgisayari_yeniden_baslat"
  );
  agirOnay(
    $("guncelle-dugmesi"),
    { onayi: $("guncelle-onayi"), vazgec: $("guncelle-vazgec"), gonder: $("guncelle-gonder") },
    "guncelle-sifre",
    "guncelle-hatasi",
    "guncelle",
    {
      ek: () => (secilenSurum ? { surum_secimi: secilenSurum.secim } : {}),
      sifirla: surumSeciminiSifirla,
    }
  );
  agirOnay(
    $("yedek-dugmesi"),
    { onayi: $("yedek-onayi"), vazgec: $("yedek-vazgec"), gonder: $("yedek-gonder") },
    "yedek-sifre",
    "yedek-hatasi",
    "yedek_al"
  );
  // Uzak masaüstünü aç (G77): onay şifresiyle; sonuç birkaç saniye ile 2 dakika
  // arasında gelir, kimlik ve şifre Yönetim ekranının tazelemesiyle (?yonetim=1) gelir
  agirOnay(
    $("uzak-masaustu-dugmesi"),
    { onayi: $("uzak-masaustu-onayi"), vazgec: $("uzak-masaustu-vazgec"), gonder: $("uzak-masaustu-gonder") },
    "uzak-masaustu-sifre",
    "uzak-masaustu-hatasi",
    "uzak_masaustu_ac"
  );

  /* Uzak masaüstünü kapat (G77): şifresiz (güvenli yön), çift dokunuşla: ilki sorar,
     ikincisi gönderir. Kapanınca şifre fabrikada geçersizdir. */
  $("uzak-masaustu-kapat").addEventListener("click", async function () {
    const dugme = this;
    $("uzak-masaustu-kapat-hatasi").textContent = "";
    if (!ciftDokunus(dugme, "Kapatılsın mı?", $("uzak-masaustu-kapat-kutusu"))) return;
    dugme.disabled = true;
    try {
      await mudahaleGonder({ tur: "uzak_masaustu_kapat" });
      setTimeout(yukle, 1500);
    } catch (hata) {
      $("uzak-masaustu-kapat-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
    }
  });

  $("uzak-bilgi-kimlik-kopyala").addEventListener("click", function () {
    metniKopyala("uzak-bilgi-kimlik", this);
  });
  $("uzak-bilgi-sifre-kopyala").addEventListener("click", function () {
    metniKopyala("uzak-bilgi-sifre", this);
  });
  // Kutu kapatılınca şifre bellekten ve sayfadan silinir; kimlik satırı kalır
  $("uzak-bilgi-kapat").addEventListener("click", function () {
    uzakBilgiyiKapat();
    if (sonVeri) yonetimiCiz(sonVeri);
  });

  // -------------------------------------------------------------- kullanıcılar

  async function hesapIslem(govde) {
    const yanit = await fetch("/api/hesap", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(govde),
    });
    const veri = await yanit.json().catch(() => ({}));
    if (yanit.status === 401) {
      oturumuKapat();
      throw new Error("Oturumun süresi doldu; yeniden giriş yapın.");
    }
    if (!yanit.ok) {
      const hata = new Error(veri.mesaj || "İşlem yapılamadı (HTTP " + yanit.status + ").");
      hata.hata = veri.hata || "";
      throw hata;
    }
    return veri;
  }

  function iskeletSatirlari(liste, adet) {
    temizle(liste);
    for (let i = 0; i < adet; i++) {
      const satir = el("li", "iskelet-satiri");
      satir.setAttribute("aria-hidden", "true");
      satir.appendChild(el("span", "iskelet-yuvarlak"));
      const govde = el("div");
      govde.append(el("span", "iskelet genis"), el("span", "iskelet dar"));
      satir.appendChild(govde);
      liste.appendChild(satir);
    }
  }

  async function hesaplariYukle() {
    if (hesapIstekSuruyor) return;
    hesapIstekSuruyor = true;
    if (!hesapVerisi) {
      iskeletSatirlari($("kullanici-listesi"), 4);
      iskeletSatirlari($("kayit-tablosu"), 4);
    }
    try {
      const yanit = await fetch("/api/hesap", { credentials: "same-origin", cache: "no-store" });
      const veri = await yanit.json().catch(() => ({}));
      if (yanit.status === 401) {
        oturumuKapat();
        return;
      }
      if (!yanit.ok) {
        $("kullanicilar-hatasi").textContent = veri.mesaj || "Yüklenemedi (HTTP " + yanit.status + ").";
        return;
      }
      hesapVerisi = veri;
      $("kullanicilar-hatasi").textContent = "";
      kullanicilariCiz(veri);
    } catch (hata) {
      $("kullanicilar-hatasi").textContent = "Siteye ulaşılamıyor.";
    } finally {
      hesapIstekSuruyor = false;
    }
  }

  function yonetilebilir(k) {
    return !k.kurucu && yetkili("hesap.yonet") && oturum && k.ad !== oturum.ad;
  }

  function kullaniciSonucu(metin) {
    $("kullanici-sonuc-metni").textContent = metin;
    $("kullanici-sonucu").hidden = !metin;
    if (metin) duyur(metin);
  }

  /* Satırın "⋯" paneli: iş düğmeleri; dokunulan iş panelin altında kendi küçük
     formunu açar (rol seçimi, yeni şifre ...). Her işte kendi şifreniz sorulur. */
  function kullaniciIslemleri(k) {
    const panel = el("div", "islem-paneli");
    const dugmeler = el("div", "dugmeler");
    const isler = [
      ["rol", "Rolü değiştir"],
      ["sifre", "Yeni şifre ver"],
      ["durum", k.acik ? "Girişi kapat" : "Girişi aç"],
    ];
    // İki adımı sıfırla: telefonunu kaybeden yalnız şifresiyle girer (yalnız açıkken)
    if (k.iki_adim) isler.push(["iki_adim", "2 adımı sıfırla"]);
    isler.push(["sil", "Hesabı sil"]);
    for (const [is, ad] of isler) {
      const dugme = el("button", "dugme " + (is === "sil" ? "tehlike" : "ikincil") + (acikIslem === is ? " secili" : ""), ad);
      dugme.type = "button";
      dugme.setAttribute("aria-pressed", String(acikIslem === is));
      dugme.addEventListener("click", function () {
        acikIslem = acikIslem === is ? null : is;
        kullanicilariCiz(hesapVerisi);
        const ilk = document.querySelector("#kullanici-listesi .islem-formu select, #kullanici-listesi .islem-formu input");
        if (ilk) ilk.focus();
      });
      dugmeler.appendChild(dugme);
    }
    panel.appendChild(dugmeler);
    if (acikIslem) panel.appendChild(islemFormu(acikIslem));
    return panel;

    // Seçilen işin küçük formu: gerekirse rol ya da yeni şifre, her zaman kendi şifreniz
    function islemFormu(is) {
      const form = el("form", "islem-formu");
      form.noValidate = true;
      const hata = el("p", "hata tam-satir");
      hata.setAttribute("role", "alert");
      const alanlar = [];

      function alan(etiket, girdi) {
        const kap = el("div", "alan");
        const kimlik = "islem-" + is + "-" + alanlar.length;
        girdi.id = kimlik;
        const lbl = el("label", "", etiket);
        lbl.htmlFor = kimlik;
        kap.append(lbl, girdi);
        alanlar.push(girdi);
        form.appendChild(kap);
        return girdi;
      }

      let rolSecici = null;
      let yeniSifre = null;
      if (is === "rol") {
        rolSecici = el("select", "secici");
        for (const deger of Object.keys(ROL_ADLARI)) {
          const o = el("option", "", ROL_ADLARI[deger]);
          o.value = deger;
          if (deger === k.rol) o.selected = true;
          rolSecici.appendChild(o);
        }
        alan("Yeni rol", rolSecici);
      }
      if (is === "sifre") {
        yeniSifre = el("input");
        yeniSifre.type = "text";
        yeniSifre.placeholder = "En az 10 karakter";
        yeniSifre.maxLength = 200;
        yeniSifre.autocapitalize = "none";
        yeniSifre.spellcheck = false;
        alan("Yeni şifre", yeniSifre);
      }
      const onaySifre = el("input");
      onaySifre.type = "password";
      onaySifre.autocomplete = "current-password";
      onaySifre.maxLength = 200;
      alan("Kendi şifreniz", onaySifre);

      const GONDER = {
        rol: ["Kaydet", "birincil"],
        sifre: ["Yeni şifreyi ver", "birincil"],
        durum: [k.acik ? "Girişi kapat" : "Girişi aç", "birincil"],
        iki_adim: ["Sıfırla", "birincil"],
        sil: ["Evet, sil", "tehlike"],
      };
      const gonder = el("button", "dugme " + GONDER[is][1], GONDER[is][0]);
      gonder.type = "submit";
      form.appendChild(gonder);
      form.appendChild(hata);
      if (is === "sil") form.appendChild(el("p", "not", k.ad + " hesabı kalıcı olarak silinir."));
      if (is === "iki_adim") form.appendChild(el("p", "not", k.ad + " bundan sonra yalnız şifresiyle girer."));

      form.addEventListener("submit", function (olay) {
        olay.preventDefault();
        hata.textContent = "";
        if (!onaySifre.value) {
          hata.textContent = "Onaylamak için kendi şifrenizi yazın.";
          onaySifre.setAttribute("aria-invalid", "true");
          onaySifre.focus();
          return;
        }
        let govde;
        let sonuc;
        if (is === "rol") {
          govde = { eylem: "rol", ad: k.ad, rol: rolSecici.value, sifre: onaySifre.value };
          sonuc = k.ad + " artık " + ROL_ADLARI[rolSecici.value] + ".";
        } else if (is === "sifre") {
          govde = { eylem: "sifre_sifirla", ad: k.ad, yeni_sifre: yeniSifre.value, sifre: onaySifre.value };
          sonuc = k.ad + " için yeni şifre verildi. Şifreyi kişiye kendiniz iletin.";
        } else if (is === "durum") {
          govde = { eylem: k.acik ? "kapat" : "ac", ad: k.ad, sifre: onaySifre.value };
          sonuc = k.ad + (k.acik ? " için giriş kapatıldı." : " için giriş açıldı.");
        } else if (is === "iki_adim") {
          govde = { eylem: "iki_adim_sifirla", ad: k.ad, sifre: onaySifre.value };
          sonuc = k.ad + " için iki adımlı doğrulama sıfırlandı.";
        } else {
          govde = { eylem: "sil", ad: k.ad, sifre: onaySifre.value };
          sonuc = k.ad + " silindi.";
        }
        gonder.disabled = true;
        hesapIslem(govde)
          .then(function () {
            acikHesap = null;
            acikIslem = null;
            kullaniciSonucu(sonuc);
            return hesaplariYukle();
          })
          .catch(function (e) {
            gonder.disabled = false;
            hata.textContent = e.message;
          });
      });
      return form;
    }
  }

  function kullaniciSatiri(k) {
    const satir = el("li", "alt-alta");
    const ust = el("div", "satir-ust");
    const bas = el("span", "bas orta" + (BAS_RENKLERI[k.ad.length % 5] ? " " + BAS_RENKLERI[k.ad.length % 5] : ""), basHarfler(k.ad));
    bas.setAttribute("aria-hidden", "true");
    ust.appendChild(bas);
    const govde = el("div", "satir-govde");
    govde.appendChild(el("b", "", k.ad));
    let alt = "";
    if (k.kurucu) alt = "Ortak şifreyle açılır";
    else if (k.son_giris) {
      const gun = gunEtiketi(k.son_giris);
      alt = "Son giriş " + (gun && gun !== "dün" ? gun : tarihSaatMetni(k.son_giris));
    }
    else alt = "Hiç giriş yapmadı";
    govde.appendChild(el("span", "kucuk", alt));
    ust.appendChild(govde);
    const rozetler = el("div", "rozetler hesap-rozetleri");
    if (k.kurucu) rozetler.appendChild(rozet("Kurucu", "mor"));
    rozetler.appendChild(rozet(k.rol_adi || ROL_ADLARI[k.rol] || "", k.rol === "yonetici" ? "bilgi" : ""));
    if (!k.acik && !k.kurucu) rozetler.appendChild(rozet("Girişi kapalı", "tehlike"));
    if (k.sifre_degismeli) rozetler.appendChild(rozet("Şifre bekliyor", "uyari"));
    if (k.iki_adim) rozetler.appendChild(rozet("2 adım", "basari"));
    // Bu hesap bir bildirim e-postası alıyor (adres gösterilmez)
    if (k.bildirim) rozetler.appendChild(rozet("Bildirim açık", "bilgi"));
    ust.appendChild(rozetler);
    const acik = acikHesap === k.ad;
    if (yonetilebilir(k)) {
      const dugme = el("button", "ikon-dugme");
      dugme.type = "button";
      dugme.setAttribute("aria-label", k.ad + ": işlemler");
      dugme.setAttribute("aria-expanded", String(acik));
      dugme.dataset.odak = "hesap:" + k.ad;
      dugme.appendChild(simge("i-daha"));
      dugme.addEventListener("click", function () {
        acikHesap = acik ? null : k.ad;
        acikIslem = null;
        kullanicilariCiz(hesapVerisi);
      });
      ust.appendChild(dugme);
    }
    satir.appendChild(ust);
    if (acik && yonetilebilir(k)) satir.appendChild(kullaniciIslemleri(k));
    return satir;
  }

  function kayitTablosu(kayit) {
    const liste = $("kayit-tablosu");
    temizle(liste);
    if (!kayit.length) {
      liste.appendChild(el("li", "bos-satir", "Henüz işlem kaydı yok"));
      return;
    }
    for (const r of kayit) {
      const satir = el("li");
      satir.appendChild(el("span", "kayit-zamani", tarihSaatMetni(r.zaman) || "-"));
      const govde = el("div", "satir-govde");
      govde.appendChild(el("b", "ince", IS_ADLARI[r.is] || r.is || "-"));
      const kim = (r.kim || "-") + (r.rol_adi ? " (" + r.rol_adi + ")" : "");
      govde.appendChild(el("span", "kucuk", r.ozet ? kim + " · " + r.ozet : kim));
      satir.appendChild(govde);
      const [sad, ssinif] = SONUC_ROZETI[r.sonuc] || ["", ""];
      if (sad) satir.appendChild(rozet(sad, ssinif));
      liste.appendChild(satir);
    }
  }

  function kullanicilariCiz(veri) {
    if (!veri) return;
    const kullanicilar = veri.kullanicilar || [];
    if (acikHesap && !kullanicilar.some((k) => k.ad === acikHesap)) {
      acikHesap = null;
      acikIslem = null;
    }
    const liste = $("kullanici-listesi");
    odagiKoru(liste, function () {
      temizle(liste);
      if (!kullanicilar.length) liste.appendChild(el("li", "bos-satir", "Henüz hesap yok"));
      for (const k of kullanicilar) liste.appendChild(kullaniciSatiri(k));
    });
    $("hesaplar-bolumu").setAttribute("aria-label", "Hesaplar: " + kullanicilar.length + " hesap (kurucu dahil)");
    kayitTablosu(veri.kayit || []);
    yetkileriCiz(veri.yetki);
  }

  /* Roller ve yetkiler (docs/19 §1): rol × yetki kutucukları. Yalnız kurucu
     değiştirir; ötekine salt okunur görünür. Kilitli yetkiler (Kullanıcılar
     ekranı, hesap yönetimi) her zaman yöneticide ve kapalıdır: site kendini
     kilitleyemesin. Sunucu aynı kuralı yeniden uygular (yetki_kumesi_duzelt). */
  let yetkiTaslagi = null;
  let yetkiTanimi = null;

  function yetkileriCiz(tanim) {
    if (!tanim || !Array.isArray(tanim.roller)) return;
    yetkiTanimi = tanim;
    if (!yetkiTaslagi) yetkiTaslagi = taslaktanKur(tanim);
    // Demoda kurucu hesabı yok: demo.js'in kabul ettiği gibi yönetici değiştirir
    const kurucu = !!(oturum && oturum.kurucu) || (!!DEMO && yetkili("hesap.yonet"));
    $("yetkiler-notu").textContent = kurucu
      ? "Kilitli satırlar değişmez: hesap yönetimi ve Kullanıcılar ekranı yalnız yöneticide kalır. " +
        "Bilgisayarı yeniden başlatma yalnız yöneticiye verilebilir."
      : "Rol yetkilerini yalnız kurucu hesabı değiştirebilir; burası salt okunur.";
    $("yetki-formu").hidden = !kurucu;
    const izgara = $("yetki-izgarasi");
    temizle(izgara);
    const kilitli = new Set(tanim.kilitli || []);
    // Yalnız yöneticiye verilebilen yetki (bilgisayarı yeniden başlatma): öteki
    // rollerde kutu kapalı; sunucu da başka role yazmaz.
    const yalnizYonetici = new Set(tanim.yalniz_yonetici || []);

    const bas = el("div", "yetki-satiri yetki-basligi");
    bas.appendChild(el("span", "yetki-ad", "Yetki"));
    for (const r of tanim.roller) bas.appendChild(el("span", "yetki-rol", r.ad));
    izgara.appendChild(bas);

    for (const grup of tanim.gruplar || []) {
      izgara.appendChild(el("div", "yetki-grup", grup.ad));
      for (const y of grup.yetkiler) {
        const satir = el("div", "yetki-satiri");
        satir.appendChild(el("span", "yetki-ad", y.ad));
        for (const r of tanim.roller) {
          const hucre = el("label", "yetki-hucre");
          const kutu = el("input");
          kutu.type = "checkbox";
          kutu.checked = yetkiTaslagi[r.id].has(y.id);
          kutu.disabled = !kurucu || kilitli.has(y.id) || (r.id !== "yonetici" && yalnizYonetici.has(y.id));
          kutu.setAttribute("aria-label", r.ad + ": " + y.ad);
          kutu.addEventListener("change", function () {
            if (this.checked) yetkiTaslagi[r.id].add(y.id);
            else yetkiTaslagi[r.id].delete(y.id);
            $("yetki-hatasi").textContent = "";
            yetkiFarkiniCiz();
          });
          hucre.appendChild(kutu);
          satir.appendChild(hucre);
        }
        izgara.appendChild(satir);
      }
    }
    yetkiFarkiniCiz();
  }

  /* Kutular kaydedilmiş hâlden farklıysa Kaydet'in yanında "Kaydedilmemiş
     değişiklik" yazar (role="status": ekran okuyucu da duyar). */
  function yetkiFarkiniCiz() {
    let fark = 0;
    for (const r of yetkiTanimi.roller) {
      const kayitli = new Set(r.yetkiler);
      const taslak = yetkiTaslagi[r.id];
      for (const y of taslak) if (!kayitli.has(y)) fark++;
      for (const y of kayitli) if (!taslak.has(y)) fark++;
    }
    const metin = fark ? "Kaydedilmemiş değişiklik: " + sayiMetni(fark) + " kutu" : "";
    if ($("yetki-kaydedilmedi").textContent !== metin) $("yetki-kaydedilmedi").textContent = metin;
  }

  function taslaktanKur(tanim) {
    const taslak = {};
    for (const r of tanim.roller) taslak[r.id] = new Set(r.yetkiler);
    return taslak;
  }

  function yetkiGovdesi() {
    const yetkiler = {};
    for (const r of yetkiTanimi.roller) yetkiler[r.id] = [...yetkiTaslagi[r.id]];
    return yetkiler;
  }

  $("yetki-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    if (!yetkiTanimi) return;
    const sifre = $("yetki-onay-sifresi").value;
    if (!sifre) {
      $("yetki-hatasi").textContent = "Kendi şifrenizi yazın.";
      return;
    }
    $("yetki-hatasi").textContent = "";
    const dugme = $("yetki-kaydet");
    dugme.disabled = true;
    dugme.setAttribute("aria-busy", "true");
    try {
      const sonuc = await hesapIslem({
        eylem: "rol_yetkileri",
        yetkiler: yetkiGovdesi(),
        sifre: sifre,
      });
      $("yetki-onay-sifresi").value = "";
      yetkiTaslagi = null; // sunucunun düzelttiği hâl yeniden okunur (kilitli yetkiler)
      kullaniciSonucu(sonuc.degisti ? "Rol yetkileri kaydedildi." : "Değişiklik yoktu.");
      await hesaplariYukle();
      yukle(); // kendi menün de değişmiş olabilir: oturumun yetkileri tazelenir
    } catch (hata) {
      $("yetki-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
      dugme.removeAttribute("aria-busy");
    }
  });

  $("yetki-geri-al").addEventListener("click", function () {
    if (!yetkiTanimi) return;
    for (const r of yetkiTanimi.roller) yetkiTaslagi[r.id] = new Set(r.varsayilan);
    yetkileriCiz(yetkiTanimi);
  });

  for (const dugme of document.querySelectorAll("#kullanici-segmenti button")) {
    dugme.addEventListener("click", function () {
      kullaniciBolumu = this.dataset.bolum;
      for (const d of document.querySelectorAll("#kullanici-segmenti button")) secimiIsaretle(d, d === this);
      $("hesaplar-bolumu").hidden = kullaniciBolumu !== "hesaplar";
      $("kayit-bolumu").hidden = kullaniciBolumu !== "kayit";
      $("yetkiler-bolumu").hidden = kullaniciBolumu !== "yetkiler";
      $("ekle-ac").hidden = kullaniciBolumu !== "hesaplar" || !$("ekle-karti").hidden;
    });
  }

  $("ekle-ac").addEventListener("click", function () {
    kullaniciSonucu("");
    $("ekle-karti").hidden = false;
    this.hidden = true;
    $("yeni-ad").focus();
  });

  function ekleKartiniKapat() {
    $("ekle-karti").hidden = true;
    $("ekle-ac").hidden = false;
    for (const kimlik of ["yeni-ad", "yeni-ilk-sifre", "yeni-onay-sifresi"]) {
      $(kimlik).value = "";
      $(kimlik).removeAttribute("aria-invalid");
    }
    for (const kimlik of ["yeni-ad-hatasi", "yeni-ilk-hatasi", "yeni-onay-hatasi", "kullanici-ekle-hatasi"]) {
      $(kimlik).textContent = "";
    }
  }
  $("ekle-kapat").addEventListener("click", function () {
    ekleKartiniKapat();
    $("ekle-ac").focus();
  });

  function yeniRolAciklama() {
    $("yeni-rol-aciklama").textContent = ROL_ACIKLAMALARI[$("yeni-rol").value] || "";
  }
  $("yeni-rol").addEventListener("change", yeniRolAciklama);

  // Alanın hatası yazınca silinir
  for (const [girdi, hata] of [
    ["yeni-ad", "yeni-ad-hatasi"],
    ["yeni-ilk-sifre", "yeni-ilk-hatasi"],
    ["yeni-onay-sifresi", "yeni-onay-hatasi"],
  ]) {
    $(girdi).addEventListener("input", function () {
      $(hata).textContent = "";
      this.removeAttribute("aria-invalid");
    });
  }

  $("kullanici-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    $("kullanici-ekle-hatasi").textContent = "";
    const ad = $("yeni-ad").value.trim();
    const ilk = $("yeni-ilk-sifre").value;
    const onay = $("yeni-onay-sifresi").value;
    const hatalar = [
      ["yeni-ad", "yeni-ad-hatasi", !ad ? "Kullanıcı adı gerekir." : /\s/.test(ad) ? "Boşluk olmaz; nokta ya da alt çizgi kullanın." : ""],
      ["yeni-ilk-sifre", "yeni-ilk-hatasi", ilk.length < 10 ? "En az 10 karakter." : ""],
      ["yeni-onay-sifresi", "yeni-onay-hatasi", !onay ? "Kendi şifrenizi yazın." : ""],
    ];
    let ilkHatali = null;
    for (const [girdi, kutu, metin] of hatalar) {
      $(kutu).textContent = metin;
      if (metin) $(girdi).setAttribute("aria-invalid", "true");
      else $(girdi).removeAttribute("aria-invalid");
      if (metin && !ilkHatali) ilkHatali = girdi;
    }
    if (ilkHatali) {
      $(ilkHatali).focus();
      return;
    }
    const dugme = $("kullanici-ekle-dugmesi");
    dugme.disabled = true;
    dugme.setAttribute("aria-busy", "true");
    $("kullanici-ekle-metni").textContent = "Açılıyor…";
    try {
      await hesapIslem({ eylem: "ekle", ad: ad, rol: $("yeni-rol").value, ilk_sifre: ilk, sifre: onay });
      ekleKartiniKapat();
      kullaniciSonucu(ad + " eklendi. İlk şifreyi kişiye kendiniz iletin.");
      await hesaplariYukle();
    } catch (hata) {
      $("kullanici-ekle-hatasi").textContent = hata.message;
    } finally {
      dugme.disabled = false;
      dugme.removeAttribute("aria-busy");
      $("kullanici-ekle-metni").textContent = "Hesabı aç";
    }
  });

  // -------------------------------------------------------------- tesisler

  /* Tesisler ekranı açık mı: filo verisi (/api/durum?filo=1) yalnız o zaman
     istenir (docs/20 §4). */
  function tesislerAcik() {
    return aktifGorunum === "tesisler" && gorunumYetkili("tesisler");
  }

  const TESIS_ROZETI = {
    canli: ["Canlı", "basari"],
    yok: ["Haber yok", "tehlike"],
    kapandi: ["Kapandı", ""],
    hic: ["Rapor gelmedi", ""],
  };

  function tesisIskeleti() {
    const kap = $("tesis-listesi");
    if (kap.childNodes.length) return;
    for (let i = 0; i < 2; i++) {
      const kart = el("section", "kart tesis-karti");
      kart.setAttribute("aria-hidden", "true");
      kart.append(el("span", "iskelet genis"), el("span", "iskelet dar"), el("span", "iskelet dar"));
      kap.appendChild(kart);
    }
  }

  /* Tesis kartı: ad, kimlik, bağlantı, bugünkü ihlal, son rapor. Aynı kimlik
     iki bilgisayardan geliyorsa (kopyalanan .env) uyarı yalnız bu kartta. */
  function tesisSatiri(t) {
    const kart = el("section", "kart tesis-karti");
    kart.setAttribute("aria-label", t.ad || t.id || "Fabrika");
    const ust = el("div", "tesis-ust");
    const adlar = el("div");
    adlar.appendChild(el("h2", "", t.ad || t.id || "Fabrika"));
    if (t.id) adlar.appendChild(el("code", "", t.id));
    ust.appendChild(adlar);
    const [ad, sinif] = TESIS_ROZETI[t.baglanti] || ["Bilinmiyor", ""];
    const hap = el("span", "hap kucuk" + (sinif ? " " + sinif : ""));
    hap.appendChild(el("span", "nokta"));
    hap.appendChild(el("span", "", ad));
    ust.appendChild(hap);
    kart.appendChild(ust);
    const sayilar = el("dl", "tesis-sayilari");
    const ihlal = el("div");
    ihlal.append(el("dt", "", "Bugün ihlal"), el("dd", "", sayiMetni(t.bugun_ihlal)));
    const son = el("div");
    son.append(
      el("dt", "", "Son rapor"),
      el("dd", "kucuk", t.son_rapor ? kisaSure(t.gecikme_sn || 0) + " önce" : "henüz yok")
    );
    sayilar.append(ihlal, son);
    kart.appendChild(sayilar);
    if (t.cakisma) {
      const kutu = el("p", "cakisma-kutusu");
      kutu.appendChild(simge("i-uyari"));
      // Adlar "kurulum · bilgisayar" biçimindedir; ayırt eden bilgisayar adıdır
      const bilgisayarlar = (t.cakisma.adlar || []).filter(Boolean).map((a) => a.split(" · ").pop());
      kutu.appendChild(
        el(
          "span",
          "",
          "Aynı kimlik iki bilgisayardan geliyor" +
            (bilgisayarlar.length ? ": " + bilgisayarlar.join(" ve ") : "") +
            ". Birine farklı UZAK_PANO_TESIS_ID yazın."
        )
      );
      kart.appendChild(kutu);
    }
    kart.appendChild(t.ana ? rozet("Ana tesis · komut alır", "bilgi") : rozet("Yalnız izleme", ""));
    return kart;
  }

  function tesisleriCiz(filo) {
    const tesisler = filo.tesisler || [];
    // Sunucunun uyarıları (kimliksiz program canlı, ANA_TESIS geçersiz): düz metin.
    // Kimlik çakışması ilgili tesisin kartında yazdığı için burada tekrarlanmaz.
    const uyarilar = (filo.uyarilar || []).filter((m) => !m.startsWith("Aynı tesis kimliği"));
    $("tesis-uyarisi").textContent = uyarilar.join(" ");
    $("tesis-uyarisi").hidden = !uyarilar.length;
    if (!tesisler.some((t) => t.ana) && filo.ana_tesis) {
      uyarilar.push("Ana tesis (" + filo.ana_tesis + ") henüz rapor göndermedi.");
      $("tesis-uyarisi").textContent = uyarilar.join(" ");
      $("tesis-uyarisi").hidden = false;
    }
    const kap = $("tesis-listesi");
    temizle(kap);
    if (!tesisler.length) {
      const bos = el("div", "bos-kutu");
      bos.appendChild(simge("i-tesis"));
      bos.appendChild(el("b", "", "Henüz tesis yok"));
      bos.appendChild(el("span", "", "Fabrikadan ilk rapor gelince görünür."));
      kap.appendChild(bos);
    }
    for (const t of tesisler) kap.appendChild(tesisSatiri(t));
  }

  // ---------------------------------------------------------------- sistem

  /* Bu ayın çalışma oranı (raporun isteğe bağlı calisma alanı): tek satır,
     Türkçe ondalık virgül; ör. "Bu ay çalışma: %99,6 (kameralar %98,9; ...)". */
  function calismaMetni(c) {
    const yuzde = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return (
      "Bu ay çalışma: %" +
      yuzde.format(c.sistem_yuzde) +
      " (kameralar %" +
      yuzde.format(c.kamera_yuzde) +
      "; " +
      new Intl.NumberFormat("tr-TR").format(c.olculen_saat) +
      " saat ölçüldü)"
    );
  }

  function sistemiCiz(veri) {
    const r = veri.rapor;
    const yuzde = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const satirlar = [["Son rapor", veri.son_rapor ? tarihSaatMetni(veri.son_rapor) : "-", ""]];
    if (r) {
      satirlar.push(["Rapor aralığı", r.aralik_sn + " sn", ""]);
      // Bu ayın çalışma oranı yalnız program gönderiyorsa; ayrıntısı üstüne gelince
      if (r.calisma) satirlar.push(["Bu ay çalışma", "%" + yuzde.format(r.calisma.sistem_yuzde), calismaMetni(r.calisma)]);
      satirlar.push(["Boş disk", r.sistem.bos_disk_gb === null ? "-" : Math.round(r.sistem.bos_disk_gb) + " GB", ""]);
    }
    const liste = $("sistem-bilgisi");
    temizle(liste);
    for (const [ad, deger, ayrinti] of satirlar) {
      const satir = el("div");
      if (ayrinti) satir.title = ayrinti;
      satir.appendChild(el("dt", "", ad));
      satir.appendChild(el("dd", "", deger));
      liste.appendChild(satir);
    }

    const adres = fabrikaAdresi(veri);
    const bag = $("fabrika-dugmesi");
    bag.hidden = !adres;
    if (adres) bag.href = adres;
  }

  // ------------------------------------------------------------ hepsi

  function panoyuCiz(veri) {
    rolUygula();
    bantlariCiz();
    hesabimCiz();
    gorunumuUygula();
    const rapor = veri.rapor;
    for (const kutu of document.querySelectorAll(".veri")) kutu.hidden = !rapor;
    // Haber yokken / program kapalıyken sayılar ve grafik son raporun: solgun çizilir
    const bayat = veri.baglanti === "yok" || veri.baglanti === "kapandi";
    for (const kutu of document.querySelectorAll(".kahraman, #grafik-karti")) kutu.classList.toggle("bayat", bayat);
    bilgisayariCiz(rapor);
    if (rapor) {
      sayilariCiz(rapor);
      kahramanCiz(veri);
      grafigiCiz(rapor);
      genelKameralariCiz(rapor);
      encokCiz(rapor);
      olaylariCiz(rapor);
    } else {
      temizle($("olay-gruplari"));
      $("olay-bos").hidden = false;
      $("olay-bos-baslik").textContent = "Henüz rapor yok";
      $("olay-bos-metni").textContent = "Fabrikadan ilk rapor gelince görünür.";
    }
    kareleriCiz(veri);
    sistemiCiz(veri);
    mudahaleyiCiz(veri);
    if (yetkili("ekran.yonetim")) yonetimiCiz(veri);
    if (veri.filo) tesisleriCiz(veri.filo);
    tespitleriCiz(rapor);
    bildirimleriCiz();
  }

  // ----------------------------------------------------------- sunucu

  /* Site her cevapta kendi sürümünü söyler (Vercel'deki commit). Bu sayfanın ilk
     gördüğü sürüm değiştiyse site güncellenmiştir: açık kalmış sekme eski
     betikle yeni sunucuya konuşmasın diye sayfa yenilenir. Yazı yazılırken ya da
     bir pencere açıkken yenilenmez (sonraki okumada yeniden bakılır). Sürüm boşsa
     (yerel sunucu, /demo) hiçbir şey yapılmaz. Döner: sayfa yenileniyor mu. */
  function surumuDenetle(surum) {
    if (typeof surum !== "string" || !surum) return false;
    if (siteSurumu === null) {
      siteSurumu = surum;
      return false;
    }
    // Tek seferlik uzak masaüstü şifresi bellekteyse yenileme onu silerdi (G77)
    if (surum === siteSurumu || uzakBilgi || !yenilemeGuvenli()) return false;
    try {
      const son = Number(sessionStorage.getItem(SURUM_YENILEME_ISARETI)) || 0;
      if (Date.now() - son < SURUM_YENILEME_ARASI_MS) return false;
      sessionStorage.setItem(SURUM_YENILEME_ISARETI, String(Date.now()));
    } catch (hata) {
      return false; // depo kapalıysa (gizli sekme) döngü riski alınmaz
    }
    location.reload();
    return true;
  }

  function yenilemeGuvenli() {
    if (document.querySelector("dialog[open]")) return false;
    const odak = document.activeElement;
    return !(odak && /^(INPUT|TEXTAREA|SELECT)$/.test(odak.tagName));
  }

  async function yukle() {
    if (istekSuruyor) return;
    istekSuruyor = true;
    const yenile = $("yenile");
    yenile.classList.add("donuyor");
    $("ray-yenile").classList.add("donuyor");
    try {
      const kareSorgusu = kareIzleniyor() ? gorunenKameraSorgusu() : null;
      const adres = dinleniyor()
        ? "/api/durum?mudahale=1"
        : yonetimDinliyor()
          ? "/api/durum?yonetim=1"
          : kareSorgusu !== null
            ? "/api/durum?kare=1" + kareSorgusu
            : tesislerAcik()
              ? "/api/durum?filo=1"
              : "/api/durum";
      const iptal = new AbortController();
      const zamanlayici = setTimeout(function () {
        iptal.abort();
      }, ISTEK_ZAMAN_ASIMI_MS);
      let yanit, veri;
      try {
        yanit = await fetch(adres, { credentials: "same-origin", cache: "no-store", signal: iptal.signal });
        veri = await yanit.json().catch(() => ({}));
      } finally {
        clearTimeout(zamanlayici);
      }
      if (yanit.status === 401) {
        oturumuKapat();
        $("ad").focus();
        return;
      }
      if (yanit.status === 503 && veri.hata === "kurulum_eksik") {
        kurulumGoster();
        return;
      }
      if (!yanit.ok) {
        hataGoster(veri.mesaj || "Site hata verdi (HTTP " + yanit.status + ").");
        return;
      }
      // 200 ama panonun cevabı değil (otel ağının giriş sayfası, araya giren vekil):
      // eskiden boş veri gibi okunup pano "Henüz rapor yok"a dönüyordu
      if (typeof veri.sunucu_zamani !== "string") {
        hataGoster("Siteden beklenmeyen bir cevap geldi; ağ bir giriş sayfası göstermiş olabilir. Pano son bilinen durumu gösteriyor.");
        return;
      }
      // Uzak masaüstünün şifresi sonVeri'ye girmez: yalnız uzakBilgi'de durur (G77).
      // Sürüm yenilemesinden ÖNCE alınır: site şifreyi bu cevapta bir kez verir.
      uzakBilgiyiAyir(veri, adres === "/api/durum?yonetim=1");
      if (surumuDenetle(veri.surum)) return;
      saatFarkiMs = Date.parse(veri.sunucu_zamani) - Date.now();
      sonVeri = veri;
      oturum = veri.oturum || null;
      onizleme = !!veri.onizleme;
      oturumDustu = false;
      siteUyarisi("");
      panoyuCiz(veri);
      panoyuGoster();
      derinBagiUygula(); // e-postadaki bağlantının yeri (bir kez)
      // Bu okuma kutucuklar çizilmeden gitti (liste boştu) ve kutucuklar şimdi
      // var: görünenleri hemen bildir, fabrika ilk rapor cevabında listeyi alsın
      if (kareSorgusu === "&kameralar=" && kareIzleniyor() && gorunenKameraSorgusu() !== "&kameralar=") {
        setTimeout(yukle, KARE_ILK_LISTE_MS);
      }
      // Kullanıcılar ekranı açık ve henüz yüklenmediyse hesapları getir
      if (aktifGorunum === "kullanicilar" && gorunumYetkili("kullanicilar") && !hesapVerisi) {
        hesaplariYukle();
      }
    } catch (hata) {
      // Ağ hatası ya da çizimdeki bir hata: ikincisi geliştirici konsolunda görünsün
      if (!(hata instanceof TypeError && /fetch/i.test(hata.message)) && hata.name !== "AbortError") {
        console.error(hata);
      }
      hataGoster(
        "Siteye ulaşılamıyor. İnternet bağlantınızı kontrol edin; pano son bilinen durumu gösteriyor."
      );
    } finally {
      istekSuruyor = false;
      // Dönüş en az bir tur sürsün (hızlı cevapta da yenilendiği görülsün) ve tur
      // sonunda dursun: yarıda kaldırınca simge 0 dereceye sıçrıyordu. Tur sonu
      // animationiteration ile yakalanır; olay gelmezse (düğme o an gizlendi)
      // yedek zamanlayıcı kaldırır. Gizli düğmede ya da azaltılmış harekette
      // animasyon yoktur, sınıf hemen kalkar.
      for (const d of [yenile, $("ray-yenile")]) {
        const simge = d.querySelector(".simge");
        const a = simge.getAnimations().find((x) => x.animationName === "donus");
        let yedek = 0;
        const bitir = function () {
          simge.removeEventListener("animationiteration", bitir);
          clearTimeout(yedek);
          if (!istekSuruyor) d.classList.remove("donuyor");
        };
        if (!a) {
          bitir();
          continue;
        }
        simge.addEventListener("animationiteration", bitir);
        yedek = setTimeout(bitir, 700 - ((a.currentTime || 0) % 700) + 150);
      }
    }
  }

  /* Hata durumu: veri varsa bırakılır (bayat veri, üstte uyarı); yoksa
     yükleme ekranı hatayı söyler ve tazeleme denemeye devam eder. */
  function hataGoster(metin) {
    if (sonVeri) {
      siteUyarisi(metin);
      durumBandiniCiz(sonVeri);
    } else {
      // Henüz veri yok: "son bilinen durum" da yoktur; başlık zaten "Siteye
      // ulaşılamıyor" der, açıklama onu tekrarlamaz.
      const yalin = metin
        .replace(/^Siteye ulaşılamıyor\.\s*/, "")
        .replace(/[;.]\s*[Pp]ano son bilinen durumu gösteriyor\.$/, ".");
      $("yukleniyor-baslik").textContent = "Siteye ulaşılamıyor";
      $("yukleniyor-metni").textContent = yalin + " Bağlantı gelince pano kendiliğinden açılır.";
      yuklemeDurumu(false);
      tekEkranGoster("yukleniyor");
    }
  }

  // ---------------------------------------------------------------- giriş

  // Hata iletisi ve kutuların kırmızı kenarı birlikte yazılır, birlikte silinir.
  // `alanlar`: kırmızı kenarlı kutular (varsayılan ad ve şifre; kod hatasında kod).
  function girisHatasi(metin, alanlar) {
    const hatali = metin ? alanlar || ["ad", "sifre"] : [];
    $("giris-hatasi").textContent = metin;
    $("giris-hata-kutusu").hidden = !metin;
    for (const kimlik of ["ad", "sifre", "giris-kod"]) {
      if (hatali.includes(kimlik)) $(kimlik).setAttribute("aria-invalid", "true");
      else $(kimlik).removeAttribute("aria-invalid");
    }
    $("kod-haneleri").classList.toggle("hatali", hatali.includes("giris-kod"));
  }
  for (const kimlik of ["ad", "sifre", "giris-kod"]) {
    $(kimlik).addEventListener("input", function () {
      if ($(kimlik).hasAttribute("aria-invalid")) girisHatasi("");
    });
  }

  $("sifre-goster").addEventListener("click", function () {
    const goster = $("sifre").type === "password";
    $("sifre").type = goster ? "text" : "password";
    this.setAttribute("aria-pressed", String(goster));
    this.setAttribute("aria-label", goster ? "Şifreyi gizle" : "Şifreyi göster");
    this.querySelector("use").setAttribute("href", goster ? "#i-goz-kapali" : "#i-goz");
  });

  /* Altı kutu: girilen haneler kutulara yazılır, sıradaki kutu yanıp söner.
     Asıl girdi kutuların üstünde görünmez durur (telefonda kod klavyenin
     üstünde önerilir: autocomplete="one-time-code"). */
  function kodKutulariniCiz() {
    const girdi = $("giris-kod");
    const haneler = girdi.value.split("");
    const odakta = document.activeElement === girdi;
    // Etkin kutu imlecin yeridir: ok tuşlarıyla geri gidilip bir hane düzeltilebilir
    const imlec = Math.min(girdi.selectionStart === null ? haneler.length : girdi.selectionStart, 5);
    const kutular = $("kod-haneleri").children;
    for (let i = 0; i < kutular.length; i++) {
      kutular[i].textContent = haneler[i] || "";
      kutular[i].classList.toggle("dolu", !!haneler[i]);
      kutular[i].classList.toggle("etkin", odakta && i === imlec);
    }
  }
  function kodImleci(girdi, yer) {
    girdi.setSelectionRange(yer, yer);
    kodKutulariniCiz();
  }
  $("giris-kod").addEventListener("input", function () {
    const temiz = this.value.replace(/\D/g, "").slice(0, 6);
    if (temiz !== this.value) {
      // İmleç, önündeki rakam sayısı kadar ilerde kalır: atılan harf imleci kaydırmaz
      const once = this.selectionStart === null ? this.value : this.value.slice(0, this.selectionStart);
      const yer = Math.min(once.replace(/\D/g, "").length, temiz.length);
      this.value = temiz;
      this.setSelectionRange(yer, yer);
    }
    kodKutulariniCiz();
  });
  /* Ok tuşları, Home ve End kutular arasında gezer; dolu bir kutudayken yazılan
     rakam o haneyi değiştirir (araya eklenmez, sonrakiler kaymaz). */
  $("giris-kod").addEventListener("keydown", function (olay) {
    if (olay.altKey || olay.ctrlKey || olay.metaKey || olay.shiftKey) return;
    const uzunluk = this.value.length;
    const yer = this.selectionStart === null ? uzunluk : this.selectionStart;
    const yeni = { ArrowLeft: Math.max(0, yer - 1), ArrowRight: Math.min(uzunluk, yer + 1), Home: 0, End: uzunluk }[olay.key];
    if (yeni !== undefined) {
      olay.preventDefault();
      kodImleci(this, yeni);
    } else if (/^[0-9]$/.test(olay.key) && yer < uzunluk && this.selectionEnd === yer) {
      this.setSelectionRange(yer, yer + 1);
    }
  });
  // Bir kutuya dokunmak imleci oraya götürür (girdi kutuların üstünde görünmez durur)
  $("giris-kod").addEventListener("click", function (olay) {
    const kutu = this.getBoundingClientRect();
    const sira = Math.floor(((olay.clientX - kutu.left) / kutu.width) * 6);
    kodImleci(this, Math.max(0, Math.min(sira, this.value.length)));
  });
  $("giris-kod").addEventListener("focus", kodKutulariniCiz);
  $("giris-kod").addEventListener("blur", kodKutulariniCiz);

  function girisDugmesi(metin, bekliyor) {
    const dugme = $("giris-dugmesi");
    dugme.disabled = !!bekliyor;
    if (bekliyor) dugme.setAttribute("aria-busy", "true");
    else dugme.removeAttribute("aria-busy");
    $("giris-dugme-metni").textContent = metin;
  }

  function kodAdimi() {
    return !$("giris-kod-alani").hidden;
  }

  /* İki adımlı doğrulama açık hesapta sunucu "iki_adim_gerekli" der: kod adımı
     açılır, aynı ad ve şifre kodla yeniden gönderilir. */
  function kodAlaniGoster(goster) {
    $("giris-kod-alani").hidden = !goster;
    $("giris-sifre-adimi").hidden = goster;
    $("giris-notu").hidden = goster;
    $("kod-notu").hidden = !goster;
    // Uzun ad noktadan bölünür (kart dar ekranda taşmasın)
    adYaz($("kod-hesap"), $("ad").value.trim());
    girisDugmesi(goster ? "Doğrula ve gir" : "Giriş yap", false);
    if (!goster) $("giris-kod").value = "";
    kodKutulariniCiz();
  }

  function girisAdiminaDon() {
    kodAlaniGoster(false);
    girisHatasi("");
  }

  $("kod-geri").addEventListener("click", function () {
    girisAdiminaDon();
    $("sifre").focus();
  });

  $("giris-formu").addEventListener("submit", async function (olay) {
    olay.preventDefault();
    const ad = $("ad").value.trim();
    const sifre = $("sifre").value;
    if (!ad || !sifre) {
      girisHatasi("Kullanıcı adı ve şifre gerekir.", [!ad ? "ad" : null, !sifre ? "sifre" : null].filter(Boolean));
      if (kodAdimi()) kodAlaniGoster(false);
      $(!ad ? "ad" : "sifre").focus();
      return;
    }
    const kodAcik = kodAdimi();
    const kod = kodAcik ? $("giris-kod").value.replace(/\s+/g, "") : "";
    if (kodAcik && kod.length !== 6) {
      girisHatasi("Kodun 6 hanesini de yazın.", ["giris-kod"]);
      $("giris-kod").focus();
      return;
    }
    girisHatasi("");
    girisDugmesi(kodAcik ? "Doğrulanıyor…" : "Giriş yapılıyor…", true);
    try {
      const govde = { ad: ad, sifre: sifre };
      if (kod) govde.kod = kod;
      const yanit = await fetch("/api/giris", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(govde),
      });
      const veri = await yanit.json().catch(() => ({}));
      if (!yanit.ok) {
        if (veri.hata === "iki_adim_gerekli") {
          // Şifre doğru; kod isteniyor (hata değil): kod adımı açılır
          kodAlaniGoster(true);
          $("giris-kod").focus();
          return;
        }
        if (veri.hata === "kod_yanlis") {
          $("giris-kod").value = "";
          girisDugmesi("Doğrula ve gir", false);
          girisHatasi(veri.mesaj || "Doğrulama kodu yanlış ya da süresi geçti.", ["giris-kod"]);
          $("giris-kod").focus();
          return;
        }
        kodAlaniGoster(false);
        $("sifre").value = "";
        girisHatasi(
          veri.mesaj ||
            "Giriş yapılamadı. Birazdan yeniden deneyin; sürerse yöneticinize haber verin. (Kod " +
              yanit.status +
              ")"
        );
        $("sifre").focus();
        return;
      }
      $("sifre").value = "";
      kodAlaniGoster(false);
      $("oturum-bandi").hidden = true;
      $("yukleniyor-baslik").textContent = "Pano açılıyor…";
      $("yukleniyor-metni").textContent = "Fabrikadan gelen son durum okunuyor.";
      yuklemeDurumu(true);
      tekEkranGoster("yukleniyor");
      await yukle();
      // Giriş formu gizlendi: odak <body>'ye düşmesin, panonun başlığına gelsin
      if (!$("kabuk").hidden) $("gorunum-basligi").focus({ preventScroll: true });
    } catch (hata) {
      girisDugmesi(kodAcik ? "Doğrula ve gir" : "Giriş yap", false);
      girisHatasi("Siteye ulaşılamıyor. İnternet bağlantınızı kontrol edin.");
    }
  });

  for (const dugme of document.querySelectorAll("[data-cikis]")) {
    dugme.addEventListener("click", async function () {
      try {
        await fetch("/api/cikis", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
      } finally {
        // Bellekte ve gizli sayfada hiçbir şey kalmasın: sayfa baştan yüklenir
        location.reload();
      }
    });
  }

  // ---------------------------------------------------------------- görünüm

  /* Sistem > Görünüm: Sistem / Açık / Koyu (tema.js, window.panoTema). Seçim
     bu cihazda saklanır, Sistem cihazın ayarını izler. tema.js yüklenmediyse
     satır gizlenir (sayfa açık temada kalır). */
  function temaSeciminiCiz() {
    const tema = window.panoTema;
    $("gorunum-satiri").hidden = !tema;
    if (!tema) return;
    const secili = tema.secim();
    for (const d of document.querySelectorAll("#tema-secimi button")) {
      secimiIsaretle(d, d.dataset.secim === secili);
    }
  }
  for (const d of document.querySelectorAll("#tema-secimi button")) {
    d.addEventListener("click", function () {
      if (window.panoTema) window.panoTema.sec(this.dataset.secim);
      temaSeciminiCiz();
    });
  }
  // Başka sekmede seçilirse düğmeler de güncellenir
  window.addEventListener("storage", temaSeciminiCiz);
  temaSeciminiCiz();

  // Üst çubuktaki (telefon) ve raydaki (masaüstü) Yenile aynı işi yapar
  for (const kimlik of ["yenile", "ray-yenile"]) {
    $(kimlik).addEventListener("click", function () {
      yukle();
      if (aktifGorunum === "kullanicilar" && gorunumYetkili("kullanicilar")) hesaplariYukle();
    });
  }

  // Görünmeyen sekme sunucuyu yormaz; sekmeye dönünce hemen tazelenir.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && $("giris").hidden) yukle();
  });
  // Giriş ekranında tazelenmez (yazılan şifre silinmesin); öbür her durumda
  // (pano, kurulum, ilk yüklemede ulaşılamayan site) tazelenir. Müdahale
  // ekranı dinlerken daha sık: komutun sonucu birkaç saniyede görünsün.
  // Kameralar ekranında da: yeni kare birkaç saniyede görünsün.
  let sonTazeleme = 0;
  setInterval(function () {
    if (document.visibilityState !== "visible" || !$("giris").hidden) return;
    // Biten ya da yapılamayan bildirim hızlı tazelemeyi açık tutmaz; süren bildirim
    // de 10 dakika dokunulmayan ekranda tutmaz (eskiden sonsuza dek 5 sn'de bir)
    const surenBildirim =
      bildirimler.some((b) => !b.bitti) && Date.now() - sonEtkilesim < DINLEME_SURESI_MS;
    const aralik =
      dinleniyor() || yonetimDinliyor() || kareIzleniyor() || surenBildirim ? HIZLI_TAZELEME_MS : TAZELEME_MS;
    if (Date.now() - sonTazeleme >= aralik - 250) {
      sonTazeleme = Date.now();
      yukle();
    }
  }, HIZLI_TAZELEME_MS);
  // "12 saniye önce", bağlantı durumu ve bildirimlerin kapanışı istek arasında da ilerler
  setInterval(function () {
    if (sonVeri && !$("kabuk").hidden) {
      durumBandiniCiz(sonVeri);
      if (bildirimler.length) bildirimleriCiz();
    }
  }, GORECELI_MS);
  // Telefon ile masaüstü arasında geçince grafik etiketleri ve bildirim sayısı yeniden çizilir
  window.matchMedia(UST_ARAC_EKRANI).addEventListener("change", aracSatiriniYerlestir);
  window.matchMedia(DAR_EKRAN).addEventListener("change", function () {
    if (sonVeri && sonVeri.rapor) grafigiCiz(sonVeri.rapor);
    bildirimleriCiz();
  });

  yeniRolAciklama();
  gorunumuUygula();
  yukle();
}

/* demo.js (örnek veri, ~57 KB) yalnız /demo'da yüklenir ve panodan ÖNCE çalışır:
   panonun /api isteklerini o karşılar. Eskiden pano.html onu her açılışta
   indiriyordu, /pano'da hiçbir iş yapmadığı halde (denetim 08.11.2026). */
(function () {
  if (location.pathname.replace(/\/+$/, "") !== "/demo") {
    panoyuBaslat();
    return;
  }
  const betik = document.createElement("script");
  betik.src = "/demo.js";
  betik.onload = betik.onerror = panoyuBaslat;
  document.head.appendChild(betik);
})();
