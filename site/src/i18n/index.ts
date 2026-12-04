// Dil altyapısı. Türkçe varsayılan dil (kökte), İngilizce /en altında. Bir bileşen dilini adresinden öğrenir:
//   const lang = langOf(Astro.url);
//   const T = pick(lang, { tr: { ... }, en: { ... } });
// İstemci betikleri dili <html lang> özniteliğinden okur: `docLang()`.
import { toEn, toTr } from './routes';

export type Lang = 'tr' | 'en';
export const LANGS: readonly Lang[] = ['tr', 'en'];
export const DEFAULT_LANG: Lang = 'tr';

/** BCP 47 dil etiketi (hreflang, JSON-LD inLanguage) ve Open Graph yerel ayarı. */
export const LOCALE: Record<Lang, string> = { tr: 'tr-TR', en: 'en-US' };
export const OG_LOCALE: Record<Lang, string> = { tr: 'tr_TR', en: 'en_US' };
/** Sayı ve tarih biçimi (Intl). */
export const INTL: Record<Lang, string> = { tr: 'tr-TR', en: 'en-US' };

export const isEnPath = (path: string) => path === '/en' || path.startsWith('/en/');
// Derlemede (build.format 'file') sayfa adresi /en.html ya da /en/index.html gelebilir: ekler atılır.
const clean = (p: string) => p.replace(/\.html$/, '').replace(/\/index$/, '') || '/';
export const langOf = (url: URL | string): Lang => isEnPath(clean(typeof url === 'string' ? url : url.pathname)) ? 'en' : 'tr';

/** İki dilli değerden sayfanın dilindekini seçer. */
export const pick = <T>(lang: Lang, v: { tr: T; en: T }): T => v[lang];

/** Türkçe adresi verilen dile çevirir; İngilizce karşılığı olmayan adres Türkçe kalır. */
export function localize(href: string, lang: Lang): string {
  if (lang === 'tr' || !href.startsWith('/') || href.startsWith('//') || isEnPath(href)) return href;
  return toEn(href) ?? href;
}

/** Bir sayfanın iki dildeki adresi (yoksa null). `path` sayfanın kendi adresidir (/ ya da /en/...). */
export function alternates(path: string): Record<Lang, string | null> {
  return isEnPath(path) ? { tr: toTr(path), en: path } : { tr: path, en: toEn(path) };
}

/** İstemcide sayfanın dili. */
export const docLang = (): Lang => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'tr');

export { toEn, toTr, enSlug, STATIC_EN, SLUGS_EN } from './routes';
