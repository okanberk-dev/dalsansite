# Üçüncü parti dosyalar

Sitedeki yazı tipleri ve simgeler başka projelerden gelir ve siteyle birlikte
durur (CDN yok, derleme adımı yok). Sürümler sabittir; güncellerken bu tabloyu
da güncelleyin.

| Dosya | Kaynak | Lisans |
|---|---|---|
| `fonts/Geist-*.woff2`, `fonts/GeistMono-*.woff2` | [Geist ve Geist Mono](https://vercel.com/font) (Vercel, basement.studio ile) | SIL Open Font License 1.1 (`fonts/OFL-Geist.txt`) |
| `fonts/doto-latin-*.woff2`, `fonts/doto-latin-ext-*.woff2` | [Doto](https://github.com/oliverlalan/Doto) (fontsource altkümeleri, 600 ve 800) | SIL Open Font License 1.1 (`fonts/OFL-Doto.txt`) |
| `fonts/instrument-serif-*-400-italic.woff2` | [Instrument Serif](https://github.com/Instrument/instrument-serif) (fontsource altkümeleri, italik) | SIL Open Font License 1.1 (`fonts/OFL-InstrumentSerif.txt`) |
| Sayfalara gömülü simgeler (`index.html`, `pano.html`, `404.html`; `<symbol id="i-...">`) | [Phosphor Icons](https://phosphoricons.com) 2.1.1 (`@phosphor-icons/core`), dolu ve kalın ağırlık | MIT (`LISANS-Phosphor.txt`) |

Doto ve Instrument Serif iki altküme olarak durur (latin ve latin-ext,
`unicode-range` ile); latin-ext yalnız Türkçe ş, ğ, İ gibi harfler gerekince
iner. Geist dosyaları iki altkümeyi birlikte taşır.

Hepsi ticari kullanıma, değiştirmeye ve yeniden dağıtıma izin verir; koşul
telif bildiriminin ve lisans metninin korunmasıdır. Lisans metinleri yukarıdaki
dosyalardadır; bu dosya o bildirimdir.

Görsel dil (renkler, köşeler, bileşenler, yerleşim) sahibinin Atrium Design
Kit'inden uyarlandı (DALSAN deposu: `docs/tasarim-planlari/atrium-uyarlama.md`).

Logo (`logo.svg`, 32 px ve üstü; `logo-kucuk.svg`, 24 px ve altı ile sekme
simgesi) NextGen Detector'ın kendi logosudur: DALSAN'ın "Eşik" logosunun ince
ayarlı sürümü (DALSAN deposu: `backend/app/web/static/`). Panodaki forklift
simgesi (`i-forklift`) bu proje için Phosphor ızgarasında çizildi; üçüncü
parti değildir.
