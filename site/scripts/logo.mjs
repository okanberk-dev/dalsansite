// NextGen Detector logo dosyalarını üretir (node scripts/logo.mjs, site/ içinden): public/logo.svg (panodaki karo, 404),
// public/logo-kucuk.svg (sekme simgesi), public/isaret.svg (panonun giriş sahnesindeki zeminsiz büyük işaret) ve
// uygulama simgeleri (public/simge-180, -192, -512, -maskable-512 PNG).
// İşaret NextGen'in "Odak" N'sidir (nextgenmedya deposu: public/brand/nextgen-mark.svg, src/app/icon.svg; geometri
// docs/brand/README.md): iki ayak, aradaki mercek, ortada göz bebeği. Bu sürüm sadedir: mürekkep karo, beyaz işaret ve tek
// renk olarak turuncu göz bebeği; gradyan, cam ve parıltı yok. Geometri src/data/mark.ts'teki MARK_BODY ve MARK_HOLE ile
// aynıdır; birini değiştirirseniz öbürünü de değiştirin. PNG'ler sharp ile (librsvg) çizilir.
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = resolve(site, '..', 'public');

const INK = '#070707';
const WHITE = '#ffffff';
const ORANGE = '#f96116';
const BODY = 'M1 40V0H7.6A44.658 44.658 0 0 1 32.4 40V0H39V40H32.4A44.658 44.658 0 0 1 7.6 0V40Z';
const HOLE = 'M16.7 20A3.3 3.3 0 1 0 23.3 20A3.3 3.3 0 1 0 16.7 20Z';
// Küçük boy: turuncu göz bebeği deliği doldurur. Büyük boy (96 px ve üstü): delik açık, ortasında daha küçük turuncu
// nokta durur; aradaki halka küçük boyda kaybolur, bu yüzden yalnız büyükte çizilir.
const filled = `<path fill="${WHITE}" d="${BODY}"/><circle cx="20" cy="20" r="3.3" fill="${ORANGE}"/>`;
const ringed = `<path fill="${WHITE}" fill-rule="evenodd" d="${BODY}${HOLE}"/><circle cx="20" cy="20" r="2" fill="${ORANGE}"/>`;

// 1. logo.svg: panodaki karo (28-56 px). İşaret karonun yüzde 56'sı (NextGen ikonunun oranı). Sunucunun CSP'si SVG'nin
//    içindeki stili engellerse öznitelikler küçük boy sürümünü bırakır.
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="NextGen Detector">
  <title>NextGen Detector</title>
  <!-- NextGen'in Odak N işareti: iki ayak, aradaki mercek, ortada turuncu göz bebeği. Mürekkep karo, beyaz işaret.
       96 px ve üstünde göz bebeği deliğin içinde halka olarak durur. Üreten: site/scripts/logo.mjs -->
  <style>@media (min-width:96px){.d{display:none}.k{display:inline}}</style>
  <rect width="64" height="64" rx="14" fill="${INK}"/>
  <rect x=".5" y=".5" width="63" height="63" rx="13.5" fill="none" stroke="${WHITE}" stroke-opacity=".1"/>
  <g transform="translate(14.08 14.08) scale(.896)">
    <g class="d">${filled}</g>
    <g class="k" display="none">${ringed}</g>
  </g>
</svg>
`;

// 2. logo-kucuk.svg: NextGen'in elle çizilmiş piksel ızgaraları (16, 32, 48; nextgenmedya src/app/icon.svg) ve vektör,
//    çizim boyuna göre. Göz bebeği pikselleri turuncu, kısmi pikseller beyazın opaklığıyla.
const G16 = {
  full: 'M3 3H5V4H3ZM3 4H7V5H3ZM6 5H8V6H6ZM6 6H9V7H6ZM6 7H7V9H6ZM9 7H10V9H9ZM7 9H10V10H7ZM11 3H13V11H11ZM8 10H10V11H8ZM9 11H13V12H9ZM3 5H5V13H3ZM11 12H13V13H11Z',
  p75: 'M5 3h1v1h-1zM5 5h1v1h-1zM10 10h1v1h-1zM10 12h1v1h-1z',
  p50: 'M8 5h1v1h-1zM5 6h1v1h-1zM9 6h1v1h-1zM6 9h1v1h-1zM10 9h1v1h-1zM7 10h1v1h-1z',
  p25: 'M6 3h1v1h-1zM7 4h1v1h-1zM8 11h1v1h-1zM9 12h1v1h-1z',
  eye: 'M7 7h2v2h-2z',
};
const G32 = {
  full: 'M7 7H10V8H7ZM7 8H12V9H7ZM11 9H13V10H11ZM11 10H15V11H11ZM11 11H16V12H11ZM11 12H17V13H11ZM12 13H17V14H12ZM12 14H18V15H12ZM13 15H15V17H13ZM17 15H19V17H17ZM14 17H20V18H14ZM15 18H20V19H15ZM15 19H21V20H15ZM16 20H21V21H16ZM17 21H21V22H17ZM22 7H25V23H22ZM19 22H21V23H19ZM20 23H25V24H20ZM7 9H10V25H7ZM22 24H25V25H22Z',
  p75: 'M10 7h1v1h-1zM10 9h1v1h-1zM13 9h1v1h-1zM11 13h1v1h-1zM17 13h1v1h-1zM12 15h1v1h-1zM19 16h1v1h-1zM14 18h1v1h-1zM20 18h1v1h-1zM18 22h1v1h-1zM21 22h1v1h-1zM21 24h1v1h-1z',
  p50: 'M12 8h1v1h-1zM10 10h1v1h-1zM18 14h1v1h-1zM13 17h1v1h-1zM21 21h1v1h-1zM19 23h1v1h-1z',
  p25: 'M11 7h1v1h-1zM14 9h1v1h-1zM15 10h1v1h-1zM10 11h1v1h-1zM16 11h1v1h-1zM17 12h1v1h-1zM11 14h1v1h-1zM19 15h1v1h-1zM12 16h1v1h-1zM20 17h1v1h-1zM14 19h1v1h-1zM15 20h1v1h-1zM21 20h1v1h-1zM16 21h1v1h-1zM17 22h1v1h-1zM20 24h1v1h-1z',
  eye: 'M15 15h2v2h-2z',
};
// 48 ızgarasında delik 4 x 4'tür; köşe pikselleri (yarısı mercek) yarı beyaz yarı turuncu olur.
const G48 = {
  full: 'M10 10H15V11H10ZM10 11H17V12H10ZM16 12H19V13H16ZM16 13H20V14H16ZM16 14H21V15H16ZM16 15H22V16H16ZM16 16H24V18H16ZM17 18H25V19H17ZM17 19H26V20H17ZM17 20H27V21H17ZM18 21H28V22H18ZM18 22H22V23H18ZM26 22H28V23H26ZM19 23H22V25H19ZM26 23H29V25H26ZM20 25H22V26H20ZM26 25H30V26H26ZM20 26H30V27H20ZM21 27H31V28H21ZM22 28H31V29H22ZM23 29H31V30H23ZM24 30H32V32H24ZM26 32H32V33H26ZM27 33H32V34H27ZM28 34H32V35H28ZM33 10H38V36H33ZM29 35H32V36H29ZM31 36H38V37H31ZM10 12H15V38H10ZM33 37H38V38H33Z',
  p75: 'M15 10h1v1h-1zM17 11h1v1h-1zM15 12h1v1h-1zM15 13h1v1h-1zM21 14h1v1h-1zM22 15h1v1h-1zM24 17h1v1h-1zM16 18h1v1h-1zM25 18h1v1h-1zM18 23h1v1h-1zM29 24h1v1h-1zM22 29h1v1h-1zM31 29h1v1h-1zM23 30h1v1h-1zM25 32h1v1h-1zM26 33h1v1h-1zM32 34h1v1h-1zM32 35h1v1h-1zM30 36h1v1h-1zM32 37h1v1h-1z',
  p50: 'M20 13h1v1h-1zM15 14h1v1h-1zM15 15h1v1h-1zM26 19h1v1h-1zM17 21h1v1h-1zM22 22h1v1h-1zM25 22h1v1h-1zM28 22h1v1h-1zM19 25h1v1h-1zM22 25h1v1h-1zM25 25h1v1h-1zM30 26h1v1h-1zM21 28h1v1h-1zM32 32h1v1h-1zM32 33h1v1h-1zM27 34h1v1h-1z',
  p25: 'M16 10h1v1h-1zM19 12h1v1h-1zM23 15h1v1h-1zM15 16h1v1h-1zM16 19h1v1h-1zM27 20h1v1h-1zM17 22h1v1h-1zM29 23h1v1h-1zM18 24h1v1h-1zM30 25h1v1h-1zM20 27h1v1h-1zM31 28h1v1h-1zM32 31h1v1h-1zM24 32h1v1h-1zM28 35h1v1h-1zM31 37h1v1h-1z',
  eye: 'M23 22h2v1h-2zM22 23h4v2h-4zM23 25h2v1h-2z',
  eyeEdge: 'M22 22h1v1h-1zM25 22h1v1h-1zM22 25h1v1h-1zM25 25h1v1h-1z',
};
const grid = (cls, g, transform) =>
  `<g class="${cls}"${cls === 'g16' ? '' : ' display="none"'}${transform ? ` transform="${transform}"` : ''}>` +
  `<path class="n" d="${g.full}"/><path class="n p75" d="${g.p75}"/><path class="n p50" d="${g.p50}"/><path class="n p25" d="${g.p25}"/>` +
  (g.eyeEdge ? `<path class="o p50" d="${g.eyeEdge}"/>` : '') +
  `<path class="o" d="${g.eye}"/></g>`;
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
  <title>NextGen Detector</title>
  <!-- Sekme simgesi: logo.svg ile aynı işaret ve renkler. Çizim kutusuna göre: 24 px altı 16 ızgarası, 24-40 px 32
       ızgarası (2x ekranın sekme simgesi), 40-64 px 48 ızgarası, 64 px ve üstü vektör, 96 px ve üstü halkalı göz bebeği.
       Kısmi pikseller beyazın opaklığıyla (siyah üstünde doğrusal kapsamanın sRGB karşılığı). CSS işlemezse yalnız 16
       ızgarası görünür. Üreten: site/scripts/logo.mjs -->
  <style>.n{fill:${WHITE}}.o{fill:${ORANGE}}.p75{fill-opacity:.882}.p50{fill-opacity:.737}.p25{fill-opacity:.537}.o.p50{fill-opacity:.5}@media (min-width:24px){.g16{display:none}.g32{display:inline}}@media (min-width:40px){.g32{display:none}.g48{display:inline}}@media (min-width:64px){.g48{display:none}.gv{display:inline}}@media (min-width:96px){.gv{display:none}.gk{display:inline}}</style>
  <rect width="16" height="16" rx="3.5" fill="${INK}" shape-rendering="geometricPrecision"/>
  ${grid('g16', G16)}
  ${grid('g32', G32, 'scale(.5)')}
  ${grid('g48', G48, 'scale(.333333)')}
  <g class="gv" display="none" transform="translate(3.52 3.52) scale(.224)" shape-rendering="geometricPrecision">${filled}</g>
  <g class="gk" display="none" transform="translate(3.52 3.52) scale(.224)" shape-rendering="geometricPrecision">${ringed}</g>
</svg>
`;

// 3. Uygulama simgeleri. 180: iOS köşeyi kendi yuvarlar, kare dolu zemin. 192 ve 512: yuvarlak karo, ince kenar.
//    Maskelenebilir 512: dolu zemin, işaret güvenli dairenin içinde (yüzde 42).
const icon = (size, ratio, round) => {
  const k = (size * ratio) / 40;
  const t = (size - 40 * k) / 2;
  const rx = round ? size * 0.21875 : 0;
  const edge = size / 64;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${rx}" fill="${INK}"/>` +
    (round ? `<rect x="${edge / 2}" y="${edge / 2}" width="${size - edge}" height="${size - edge}" rx="${rx - edge / 2}" fill="none" stroke="${WHITE}" stroke-opacity=".1" stroke-width="${edge}"/>` : '') +
    `<g transform="translate(${t} ${t}) scale(${k})">${ringed}</g></svg>`;
};
const ICONS = [
  ['simge-180.png', icon(180, 0.5, false)],
  ['simge-192.png', icon(192, 0.56, true)],
  ['simge-512.png', icon(512, 0.56, true)],
  ['simge-maskable-512.png', icon(512, 0.42, false)],
];

// 4. isaret.svg: zeminsiz büyük işaret; panonun giriş sahnesinde CSS arka planı (pano.css .sahne). Gece zemininde açık
//    işaret (sitenin koyu temasındaki başlık rengi), halkalı turuncu göz bebeği.
const bare = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <!-- NextGen'in Odak N işareti, zeminsiz (panonun giriş sahnesi). Üreten: site/scripts/logo.mjs -->
  <path fill="#eeeeee" fill-rule="evenodd" d="${BODY}${HOLE}"/><circle cx="20" cy="20" r="2" fill="${ORANGE}"/>
</svg>
`;

writeFileSync(join(pub, 'logo.svg'), logo);
writeFileSync(join(pub, 'isaret.svg'), bare);
writeFileSync(join(pub, 'logo-kucuk.svg'), favicon);
for (const [name, svg] of ICONS) await sharp(Buffer.from(svg)).png().toFile(join(pub, name));
console.log(`logo: logo.svg, logo-kucuk.svg, isaret.svg, ${ICONS.map(([name]) => name).join(', ')} → ${pub}`);
