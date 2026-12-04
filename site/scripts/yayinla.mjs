// Astro çıktısını sitenin public/ klasörüne taşır (node scripts/yayinla.mjs, `astro build`dan sonra).
// Site sıkı CSP ile sunulur (vercel.json: style-src 'self', script-src 'self'): satır içi betik ve style="..."
// özniteliği tarayıcıda engellenir. Bu betik:
//   1. index.html ve 404.html'deki her style="..." özniteliğini kaldırır; aynı bildirimi taşıyan bir sınıf ekler
//      (y + içerik özeti) ve bildirimleri karma adlı tek bir dış CSS dosyasına yazar. Seçici sınıfı dört kez
//      tekrarlar (özgüllük 0,4,0): satır içi stilin bileşen stillerini ezmesi böylece korunur; betiğin çalışırken
//      verdiği stil (el.style) yine her seçiciden üstündür.
//   2. Satır içi betik, olay özniteliği (onclick=...) ya da style kalmadığını denetler; kalırsa durur.
//   3. Sayfaları, _astro/ klasörünü ve js-var.js'i ../public'e kopyalar; eski _astro/ klasörünü önce siler.
// Çıktı klasörü ASTRO_OUT (yoksa ./dist), hedef ../public.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, '..');
const out = resolve(site, process.env.ASTRO_OUT || 'dist');
const target = resolve(site, '..', 'public');
const PAGES = ['index.html', '404.html'];

const hash = (text, n = 8) => createHash('sha256').update(text).digest('hex').slice(0, n);
// Öznitelik değerindeki HTML kodlaması çözülür. Sayısal biçimler de (&#34;, &#x22;): Astro 5 tırnağı &#34; yazıyordu,
// çözülmeyince taşınan bildirim geçersiz CSS olup tarayıcıda sessizce düşüyordu. &amp; en son: çift çözme olmasın.
const decode = (value) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const rules = new Map();
const classFor = (style) => {
  const css = decode(style).trim().replace(/;\s*$/, '');
  if (/<\/?style|[{}]/i.test(css)) throw new Error(`style özniteliği beklenmeyen karakter taşıyor: ${css.slice(0, 80)}`);
  if (/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/i.test(css)) throw new Error(`style özniteliğinde çözülmemiş HTML kodlaması: ${css.slice(0, 80)}`);
  const name = `y${hash(css, 7)}`;
  rules.set(name, css);
  return name;
};

const pages = new Map();
for (const page of PAGES) {
  const file = join(out, page);
  if (!existsSync(file)) throw new Error(`${file} yok: önce astro build`);
  let html = readFileSync(file, 'utf8');
  // Etiket başına: style özniteliğini sınıfa çevir. Astro öznitelik değerlerinde < ve > kaçırılır.
  html = html.replace(/<[a-zA-Z][^<>]*\sstyle="[^"]*"[^<>]*>/g, (tag) => {
    const style = tag.match(/\sstyle="([^"]*)"/)[1];
    let next = tag.replace(/\sstyle="[^"]*"/, '');
    if (!style.trim()) return next;
    const name = classFor(style);
    if (/\sclass="/.test(next)) next = next.replace(/\sclass="([^"]*)"/, (_, list) => ` class="${list ? `${list} ` : ''}${name}"`);
    else next = next.replace(/^(<[a-zA-Z][\w:-]*)/, `$1 class="${name}"`);
    return next;
  });
  pages.set(page, html);
}

const css = [...rules].map(([name, body]) => `.${name}.${name}.${name}.${name}{${body}}`).join('\n') + '\n';
const cssName = `yerel.${hash(css)}.css`;
writeFileSync(join(out, '_astro', cssName), css);

for (const [page, source] of pages) {
  const html = source.replace('</head>', `<link rel="stylesheet" href="/_astro/${cssName}"></head>`);
  const problems = [];
  if (/\sstyle="/.test(html)) problems.push('style özniteliği');
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) problems.push('satır içi betik');
  if (/<[a-zA-Z][^<>]*\son[a-z]+="/.test(html)) problems.push('olay özniteliği');
  if (/<style[\s>]/i.test(html)) problems.push('<style> etiketi');
  if (problems.length) throw new Error(`${page}: CSP'ye aykırı ${problems.join(', ')}`);
  writeFileSync(join(out, page), html);
}

rmSync(join(target, '_astro'), { recursive: true, force: true });
cpSync(join(out, '_astro'), join(target, '_astro'), { recursive: true });
for (const file of [...PAGES, 'js-var.js']) cpSync(join(out, file), join(target, file));
console.log(`yayinla: ${PAGES.join(', ')} + _astro/ → ${target} (${rules.size} stil sınıfı, ${cssName})`);
