// 5 × 7 nokta yazı tipi: rakamlar, Türkçe büyük harfler ve sayaçlarda gereken işaretler. Sayaç ve harf
// ekranları bu tabloyu `density` katıyla büyüterek çizer (her yazı tipi noktası density × density LED).
// Türkçe harflerde işaret (çengel, yumuşatma, nokta) 7 satırın içine sığdırıldı.
import { FONT, SIZE } from './constants';
import { createBuffers, type Buffers, type Field } from './glyph';
import { docLang } from '@/i18n';

const ROWS: Record<string, string> = {
  A: '01110 10001 10001 11111 10001 10001 10001',
  B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110',
  Ç: '01110 10001 10000 10000 10001 01110 00100',
  D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111',
  F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111',
  Ğ: '01010 00100 01111 10000 10011 10001 01111',
  H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110',
  İ: '00100 00000 01110 00100 00100 00100 01110',
  J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001',
  L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001',
  N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110',
  Ö: '01010 00000 01110 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101',
  R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110',
  Ş: '01111 10000 01110 00001 00001 11110 00100',
  T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110',
  Ü: '01010 00000 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010',
  X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100',
  Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110',
  1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00010 00100 01000 11111',
  3: '11111 00010 00100 00010 00001 10001 01110',
  4: '00010 00110 01010 10010 11111 00010 00010',
  5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110',
  7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00010 01100',
  '+': '00000 00100 00100 11111 00100 00100 00000',
  '-': '00000 00000 00000 11111 00000 00000 00000',
  '×': '00000 10001 01010 00100 01010 10001 00000',
  '/': '00001 00010 00010 00100 01000 01000 10000',
  '%': '11001 11010 00010 00100 01000 01011 10011',
  '.': '00000 00000 00000 00000 00000 01100 01100',
  ',': '00000 00000 00000 00000 01100 00100 01000',
  ':': '00000 01100 01100 00000 01100 01100 00000',
  '!': '00100 00100 00100 00100 00100 00000 00100',
  '?': '01110 10001 00001 00010 00100 00000 00100',
  '=': '00000 00000 11111 00000 11111 00000 00000',
  '<': '00010 00100 01000 10000 01000 00100 00010',
  '>': '01000 00100 00010 00001 00010 00100 01000',
  '₺': '01000 01010 01100 11010 01100 11001 01110',
  ' ': '00000 00000 00000 00000 00000 00000 00000',
};

const letter = (ch: string): string[] => (ROWS[ch] ?? ROWS[' ']).split(' ');

/** Büyük harf kuralı sayfanın dilinden: Türkçede "i" → "İ", İngilizcede "i" → "I". */
export const upper = (text: string): string => text.toLocaleUpperCase(docLang() === 'en' ? 'en-US' : 'tr');

/** Metni sayfanın diline göre büyük harfe çevirip tek tek karakterlere böler. */
export const characters = (text: string): string[] => [...upper(text)];

/** Metnin ızgara ölçüsü: n harf → (6n - 1) × 7 nokta, `density` katıyla. */
export const textSize = (length: number, density = 1): { cols: number; rows: number } => ({
  cols: Math.max(1, (FONT.width + FONT.gap) * length - FONT.gap) * density,
  rows: FONT.height * density,
});

/** Metni nokta katmanına çizer. */
export function textBuffers(text: string, density = 1): Buffers {
  const chars = characters(text);
  const { cols, rows } = textSize(chars.length, density);
  const b = createBuffers(cols, rows);
  chars.forEach((ch, n) =>
    letter(ch).forEach((line, y) =>
      [...line].forEach((bit, x) => {
        if (bit !== '1') return;
        for (let dx = 0; dx < density; dx++)
          for (let dy = 0; dy < density; dy++)
            b.lit[(y * density + dy) * cols + ((FONT.width + FONT.gap) * n + x) * density + dx] = 1;
      }),
    ),
  );
  return b;
}

/** Tek harf ya da rakamı 48 × 48 glif alanına ortalayarak çizer (her yazı tipi noktası 6 × 6 LED). */
export function charField(ch: string): Field {
  const density = Math.floor(SIZE / FONT.height);
  const [first = ' '] = characters(ch);
  const left = Math.floor((SIZE - FONT.width * density) / 2);
  const top = Math.floor((SIZE - FONT.height * density) / 2);
  const out = new Float32Array(SIZE * SIZE);
  letter(first).forEach((line, y) =>
    [...line].forEach((bit, x) => {
      if (bit !== '1') return;
      for (let dx = 0; dx < density; dx++)
        for (let dy = 0; dy < density; dy++) out[(top + y * density + dy) * SIZE + left + x * density + dx] = 1;
    }),
  );
  return out;
}
