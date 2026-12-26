import { useSyncExternalStore } from 'react';
import source from './messages.tsv?raw';

export type Language = 'uz' | 'uz_cyrl' | 'ru';
export const LANGUAGES: readonly { code: Language; label: string; short: string }[] = [
  { code: 'uz', label: "O‘zbekcha", short: 'UZ' },
  { code: 'uz_cyrl', label: 'Ўзбекча', short: 'ЎЗ' },
  { code: 'ru', label: 'Русский', short: 'RU' },
];
const KEY = 'yuk_web_language';
const listeners = new Set<() => void>();
export function isLanguage(value: unknown): value is Language {
  return value === 'uz' || value === 'uz_cyrl' || value === 'ru';
}
function readLanguage(): Language {
  try {
    const value = localStorage.getItem(KEY);
    if (isLanguage(value)) return value;
  } catch { /* storage can be unavailable in a WebView */ }
  return window.Telegram?.WebApp.initDataUnsafe.user?.language_code === 'ru' ? 'ru' : 'uz';
}
let language = readLanguage();
const languageTags: Record<Language, string> = { uz: 'uz-Latn', uz_cyrl: 'uz-Cyrl', ru: 'ru' };
document.documentElement.lang = languageTags[language];
export function getLanguage(): Language { return language; }
export function setLanguage(next: Language): void {
  if (!isLanguage(next)) return;
  try { localStorage.setItem(KEY, next); } catch { /* still update the active UI */ }
  if (next === language) return;
  language = next;
  document.documentElement.lang = languageTags[next];
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useLocale(): Language { return useSyncExternalStore(subscribe, getLanguage, getLanguage); }
export function dateLocale(): string { return language === 'ru' ? 'ru-RU' : language === 'uz_cyrl' ? 'uz-Cyrl-UZ' : 'uz-Latn-UZ'; }

// UI strings are curated, not DOM-translated. Never pass chat text, names,
// addresses, announcements or other user-provided content to this function.
const normalize = (text: string) => text.replace(/[‘’ʻʼ`]/g, "'").replace(/\s+/g, ' ').trim();
const russian = new Map<string, string>(source.trim().split('\n').filter(Boolean).map(line => {
  const [uz, ru] = line.split('\t');
  return [normalize(uz), ru] as const;
}));
const CYRILLIC: Record<string, string> = {
  "o'": 'ў', "g'": 'ғ', sh: 'ш', ch: 'ч', yo: 'ё', yu: 'ю', ya: 'я', ye: 'е', ng: 'нг',
  a: 'а', b: 'б', d: 'д', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к',
  l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т',
  u: 'у', v: 'в', x: 'х', y: 'й', z: 'з', c: 'ц', e: 'е', "'": 'ъ',
};
function toCyrillic(text: string): string {
  return text.replace(/\b(?:GPS|UZS|YUK|Telegram|Mini App|Start|UZ|API|SMS|ID|MB|JPEG|PNG|WEBP|PDF|km|kg|m³|m²)\b|[A-Za-z]+(?:['‘’ʻʼ][A-Za-z]+)*/g, word => {
    if (/^(?:GPS|UZS|YUK|Telegram|Mini App|Start|UZ|API|SMS|ID|MB|JPEG|PNG|WEBP|PDF|km|kg|m³|m²)$/.test(word)) return word;
    const normalized = normalize(word);
    return normalized.replace(/o'|g'|sh|ch|yo(?!')|yu|ya|ye|ng|[a-z']/gi, (token, offset: number) => {
      const lower = token.toLowerCase();
      const ch = lower === 'e' && offset === 0 ? 'э' : CYRILLIC[lower] ?? token;
      return token === token.toUpperCase() && token !== token.toLowerCase() ? ch.toUpperCase() :
        /^[A-Z]/.test(token) ? ch[0].toUpperCase() + ch.slice(1) : ch;
    });
  });
}
export function translate(text: string): string {
  if (language === 'uz') return text;
  const translated = russian.get(normalize(text));
  if (!translated) return text; // do not translate unrecognized or dynamic content
  return language === 'ru' ? translated : toCyrillic(text);
}

/** Keeps values such as dates, user names and message content unchanged. */
export function interpolate(template: string, ...values: (string | number)[]): string {
  return translate(template).replace(/\{(\d+)\}/g, (match, index: string) => String(values[Number(index)] ?? match));
}
