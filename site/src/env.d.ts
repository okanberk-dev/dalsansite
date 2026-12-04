/// <reference types="astro/client" />
interface ImportMetaEnv {
  /** "true" ise önizleme derlemesi: noindex, nofollow ve robots.txt'de Disallow: / */
  readonly PUBLIC_NOINDEX?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
