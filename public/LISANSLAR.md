# Üçüncü parti dosyalar

Sitedeki yazı tipleri ve simgeler başka projelerden gelir ve siteyle birlikte
durur (CDN yok, derleme adımı yok). Sürümler sabittir; güncellerken bu tabloyu
da güncelleyin.

| Dosya | Kaynak | Lisans |
|---|---|---|
| `fonts/SpaceGrotesk-Variable.woff2` | [Space Grotesk](https://github.com/floriankarsten/space-grotesk) (Florian Karsten), Google Fonts'un değişken TTF'inden latin + latin-ext alt kümeli tek woff2 (300-700); yalnız eski `stil.css`'te, hiçbir sayfa bağlamaz | SIL Open Font License 1.1 (`fonts/OFL-SpaceGrotesk.txt`) |
| `fonts/MarkaDisplay-*.woff2` (14 stil) | Marka Display: Creato Display (Anugrah Pasau, Lafontype) Türkçe harfli (Ğ ğ Ş ş İ) sürümü, AI Sound marka paketinden; panoda (`pano.css`), tanıtım ve 404 sayfasında. Tablo rakamı (tnum) eklendi. Değişiklikler `fonts/FONTLOG-MarkaDisplay.txt` | SIL Open Font License 1.1 (`fonts/OFL-MarkaDisplay.txt`); "Creato Display" adı saklıdır, değiştirilmiş aile bu yüzden Marka Display adını taşır |
| Panoya gömülü simgeler (`pano.html`; `<symbol id="i-...">`) ve tanıtım ile 404 sayfasındaki satır içi simgeler (`index.html`, `404.html`; `site/` Astro kaynağından `@phosphor-icons/core` ile derlenir) | [Phosphor Icons](https://phosphoricons.com) 2.1.1 (`@phosphor-icons/core`); panoda regular ve fill katmanı (birkaçında bold), tanıtımda regular. Forklift simgesi (`i-forklift`) Phosphor'da yok: aynı çizgi kalınlığında bu proje için çizildi | MIT (`LISANS-Phosphor.txt`) |

Marka Display'in her stili tek dosyadır, tarayıcı yalnız kullanılan stilleri indirir.
Marka Display'de ₺ ve ok işaretleri yoktur, yedek yazıdan gelir. Eş aralıklı
yazı sistemin kendisinindir (dosya yok).

Hepsi ticari kullanıma, değiştirmeye ve yeniden dağıtıma izin verir; koşul
telif bildiriminin ve lisans metninin korunmasıdır. Lisans metinleri yukarıdaki
dosyalardadır; bu dosya o bildirimdir.

Panonun görsel dili (04.12.2026): biçim Yumuşak Kit'ten (Behance "Design System |
Style Guide", Forecast; Pingo Agency / Fluxio Design; yalnız biçim ilkeleri: köşe,
gölge, boşluk, düğme ölçüleri, bileşen davranışı), renk ve yazı AI Sound marka
paketinden (Behance "Technology & SaaS | Modern Software & AI Brand Identity",
BRANDIQ, 18.11.2026: siyah #070707, turuncu #F96116, platin #DDDDDD, beyaz).
Uyarı ve dedektör bileşenlerinde 2025-26 Dribbble işlerinden yalnız ilkeler alındı
(Dmitry Sergushkin, Jordan Hughes / Untitled UI, Dheivani Senjadipa, Filllo).
Hiçbir görsel, logo ya da dosya kopyalanmadı. Tanıtım sayfası yerleşimini korur
(Atrium Design Kit; DALSAN deposu: `docs/tasarim-planlari/atrium-uyarlama.md`);
yazısı ve renkleri panoyla aynıdır (Marka Display, AI Sound paleti).

Logo (`logo.svg`, 32 px ve üstü; `logo-kucuk.svg`, 24 px ve altı ile sekme
simgesi) NextGen Detector'ın kendi logosudur: DALSAN'ın "Eşik" logosunun ince
ayarlı sürümü (DALSAN deposu: `backend/app/web/static/`). Panodaki forklift
simgesi (`i-forklift`) Phosphor'un çizgi kalınlığında bu proje için çizildi.
