# Üçüncü parti dosyalar

Sitedeki yazı tipleri ve simgeler başka projelerden gelir ve siteyle birlikte
durur (CDN yok, derleme adımı yok). Sürümler sabittir; güncellerken bu tabloyu
da güncelleyin.

| Dosya | Kaynak | Lisans |
|---|---|---|
| `fonts/SpaceGrotesk-Variable.woff2` | [Space Grotesk](https://github.com/floriankarsten/space-grotesk) (Florian Karsten), Google Fonts'un değişken TTF'inden latin + latin-ext alt kümeli tek woff2 (300-700); asilpos.com'un yazısı | SIL Open Font License 1.1 (`fonts/OFL-SpaceGrotesk.txt`) |
| Sayfalara gömülü simgeler (`index.html`, `pano.html`, `404.html`; `<symbol id="i-...">`) | [Phosphor Icons](https://phosphoricons.com) 2.1.1 (`@phosphor-icons/core`), dolu ve kalın ağırlık | MIT (`LISANS-Phosphor.txt`) |

Space Grotesk dosyası Türkçe harfleri (ş, ğ, İ, ı) tek dosyada taşır. Eş
aralıklı yazı sistemin kendisinindir (dosya yok).

Hepsi ticari kullanıma, değiştirmeye ve yeniden dağıtıma izin verir; koşul
telif bildiriminin ve lisans metninin korunmasıdır. Lisans metinleri yukarıdaki
dosyalardadır; bu dosya o bildirimdir.

Görsel dil (köşeler, bileşenler, yerleşim) sahibinin Atrium Design Kit'inden
uyarlandı; renkler NextGen markasının (nextgencraft.com), koyu tema asilpos.com'un
koyu temasıdır (DALSAN deposu: `docs/tasarim-planlari/atrium-uyarlama.md`).

Logo (`logo.svg`, 32 px ve üstü; `logo-kucuk.svg`, 24 px ve altı ile sekme
simgesi) NextGen Detector'ın kendi logosudur: DALSAN'ın "Eşik" logosunun ince
ayarlı sürümü (DALSAN deposu: `backend/app/web/static/`). Panodaki forklift
simgesi (`i-forklift`) bu proje için Phosphor ızgarasında çizildi; üçüncü
parti değildir.
