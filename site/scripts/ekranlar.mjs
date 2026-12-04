// Tanıtım sitesindeki pano ekran görüntülerini örnek panodan (/demo) yeniden çeker:
// src/assets/dalsan/*.webp (masaüstü 1440 × 900, telefon 390 × 844; ikisi de 2 kat piksel) ve düğmelerin
// yerini (src/assets/dalsan/ekranlar.json; CSS pikseli [x, y, en, boy]; tur noktaları src/data/tour.ts bunu okur).
//
//   python3 yerel_sunucu.py                    (depo kökünde, http://127.0.0.1:3000)
//   node scripts/ekranlar.mjs                  (site/ içinde; PANO_ADRESI ile başka adres)
//
// Playwright gerekir; sitenin bağımlılığı değildir (bir kez: npm i -g playwright && npx playwright install chromium,
// sonra NODE_PATH="$(npm root -g)" ile çalıştırın). Saat bugünün 14.12'sine sabitlenir (Türkiye): örnek olaylar
// gündüze düşer, "son rapor" sayacı çekim boyunca kıpırdamaz. Açık tema, dar kenar menüsü, Yönetici rolü. Yeni ihlal
// kartları (tespit kartı) kapatılır: tur noktalarının üstüne binmesin. Örnek panonun üst şeridi (Demo, Rol, Bağlantı)
// gizlenir: tanıtımda örnek pano anılmaz (verinin örnek olduğunu bölüm metni söyler). Görüntüler WebP'ye sharp ile çevrilir.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hedef = join(site, 'src', 'assets', 'dalsan');
const ADRES = process.env.PANO_ADRESI || 'http://127.0.0.1:3000';

// Bugün 14.12, Türkiye saati (UTC+3, yaz saati yok)
const gun = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const SAAT = new Date(`${gun}T14:12:00+03:00`);

const MASAUSTU = { width: 1440, height: 900 };
const TELEFON = { width: 390, height: 844 };
const MENU = ['genel', 'kameralar', 'olaylar', 'mudahale', 'yonetim', 'kullanicilar', 'tesisler'].map((g) => [
  `nav:${g}`,
  `.menu-ogesi[data-gorunum="${g}"]`,
]);
const SEKMELER = ['genel', 'kameralar', 'olaylar', 'mudahale', 'sistem'].map((g) => [`tab:${g}`, `.sekme[data-gorunum="${g}"]`]);

const CEKIMLER = [
  { ad: 'pano-genel', ekran: 'genel', boyut: MASAUSTU, kutular: [...MENU, ['kameralari-gor', '#durum-eylemi']] },
  { ad: 'pano-kameralar', ekran: 'kameralar', boyut: MASAUSTU, kutular: [...MENU, ['kare-1', '#kare-izgarasi .kare']] },
  {
    ad: 'pano-kamera',
    ekran: 'kameralar',
    boyut: MASAUSTU,
    once: async (s) => {
      await s.locator('#kare-izgarasi .kare').first().click();
      await s.waitForTimeout(900);
    },
    kutular: [...MENU, ['foto-kapat', '#foto-kapat'], ['yeniden-bagla', '#foto-eylem button']],
  },
  { ad: 'pano-olaylar', ekran: 'olaylar', boyut: MASAUSTU, kutular: [...MENU, ['inceleme-ac', '#inceleme-ac']] },
  {
    ad: 'pano-inceleme',
    ekran: 'olaylar',
    boyut: MASAUSTU,
    once: async (s) => {
      await s.locator('#inceleme-ac').click();
      await s.waitForTimeout(900);
    },
    kutular: [
      ...MENU,
      ['inceleme-ac', '#inceleme-ac'],
      ['foto-kapat', '#foto-kapat'],
      ['inceleme-sonraki', '#inceleme-sonraki'],
      ['incelendi', '#foto-penceresi button[data-karar="reviewed"]'],
      ['yanlis-alarm', '#foto-penceresi button[data-karar="false_alarm"]'],
    ],
  },
  { ad: 'pano-mudahale', ekran: 'mudahale', boyut: MASAUSTU, kutular: MENU },
  { ad: 'pano-tesisler', ekran: 'tesisler', boyut: MASAUSTU, kutular: MENU },
  { ad: 'tel-genel', ekran: 'genel', boyut: TELEFON, kutular: [...SEKMELER, ['kameralari-gor', '#durum-eylemi']] },
  { ad: 'tel-kameralar', ekran: 'kameralar', boyut: TELEFON, kutular: [...SEKMELER, ['kare-1', '#kare-izgarasi .kare']] },
  { ad: 'tel-olaylar', ekran: 'olaylar', boyut: TELEFON, kutular: [...SEKMELER, ['inceleme-ac', '#inceleme-ac']] },
  { ad: 'tel-mudahale', ekran: 'mudahale', boyut: TELEFON, kutular: SEKMELER },
];

const tarayici = await chromium.launch();
const gecici = mkdtempSync(join(tmpdir(), 'ekranlar-'));
const meta = {};
try {
  for (const c of CEKIMLER) {
    const baglam = await tarayici.newContext({ viewport: c.boyut, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    await baglam.addInitScript(() => {
      try {
        localStorage.setItem('tema', 'acik');
        localStorage.setItem('kenar', 'dar');
      } catch {
        /* depolama kapalı */
      }
    });
    const s = await baglam.newPage();
    await s.clock.setFixedTime(SAAT);
    const hatalar = [];
    s.on('pageerror', (e) => hatalar.push(e.message));
    await s.goto(`${ADRES}/demo#${c.ekran}`, { waitUntil: 'networkidle' });
    await s.waitForTimeout(1200);
    // Örnek pano şeridi görüntüye girmez (CSSOM; CSP satır içi stil etiketine izin vermez)
    await s.evaluate(() => document.querySelectorAll('.demo-bandi').forEach((e) => e.style.setProperty('display', 'none', 'important')));
    await s.waitForTimeout(100);
    // Kapatılan kartın yerine sıradaki gelir: liste boşalana dek ilk kart kapatılır
    for (let i = 0; i < 10 && (await s.locator('#tespit-listesi .tespit').count()); i++) {
      await s.locator('#tespit-listesi .tespit-kapat').first().click();
      await s.waitForTimeout(150);
    }
    if (c.once) await c.once(s);
    const kutular = {};
    for (const [anahtar, secici] of c.kutular) {
      const oge = s.locator(secici).first();
      if (!(await oge.count()) || !(await oge.isVisible())) throw new Error(`${c.ad}: ${anahtar} (${secici}) görünmüyor`);
      const k = await oge.boundingBox();
      kutular[anahtar] = [k.x, k.y, k.width, k.height].map(Math.round);
    }
    if (hatalar.length) throw new Error(`${c.ad}: sayfa hatası: ${hatalar.join(' | ')}`);
    const png = join(gecici, `${c.ad}.png`);
    await s.screenshot({ path: png });
    await sharp(readFileSync(png)).webp({ quality: 82, effort: 6 }).toFile(join(hedef, `${c.ad}.webp`));
    meta[c.ad] = { w: c.boyut.width, h: c.boyut.height, boxes: kutular };
    console.log(`ekranlar: ${c.ad}`);
    await baglam.close();
  }
} finally {
  await tarayici.close();
  rmSync(gecici, { recursive: true, force: true });
}
writeFileSync(join(hedef, 'ekranlar.json'), JSON.stringify(meta, null, 1) + '\n');
console.log(`ekranlar: ${CEKIMLER.length} görüntü ve ekranlar.json → ${hedef}`);
