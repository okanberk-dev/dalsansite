# Üçüncü parti dosyalar

Sitedeki yazı tipleri ve simgeler başka projelerden gelir ve siteyle birlikte
durur (CDN yok, derleme adımı yok). Sürümler sabittir; güncellerken bu tabloyu
da güncelleyin.

| Dosya | Kaynak | Lisans |
|---|---|---|
| `fonts/SpaceGrotesk-Variable.woff2` | [Space Grotesk](https://github.com/floriankarsten/space-grotesk) (Florian Karsten), Google Fonts'un değişken TTF'inden latin + latin-ext alt kümeli tek woff2 (300-700); asilpos.com'un yazısı | SIL Open Font License 1.1 (`fonts/OFL-SpaceGrotesk.txt`) |
| `fonts/Inter-latin-opsz.woff2`, `fonts/Inter-latin-ext-opsz.woff2` | [Inter](https://rsms.me/inter/) (Rasmus Andersson), `@fontsource-variable/inter` 5.3.0'ın değişken (100-900, opsz) latin ve latin-ext dosyaları; AsilPOS uygulamasının yazısı, panoda (`pano.css`) | SIL Open Font License 1.1 (`fonts/OFL-Inter.txt`) |
| Tanıtım ve 404 sayfasına gömülü simgeler (`index.html`, `404.html`; `<symbol id="i-...">`) | [Phosphor Icons](https://phosphoricons.com) 2.1.1 (`@phosphor-icons/core`), dolu ve kalın ağırlık | MIT (`LISANS-Phosphor.txt`) |
| Panoya gömülü simgeler (`pano.html`; `<symbol id="i-...">`) | [Lucide](https://lucide.dev) 1.61.0 (`lucide-react`'ın simge verisi), çizgi, kalınlık 1,75; AsilPOS uygulamasının simgeleri | ISC (`LISANS-Lucide.txt`) |

Space Grotesk dosyası Türkçe harfleri (ş, ğ, İ, ı) tek dosyada taşır; Inter'de
Türkçe harfler latin-ext dosyasındadır, tarayıcı yalnız gerekeni indirir. Eş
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
simgesi (`i-forklift`) Lucide'nin `forklift` simgesidir.
