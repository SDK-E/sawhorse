import type { Say } from "./samples.tsx";

/** Not a translation: words of about the same length in another script. */
const arabic =
  "في من على كل يوم عمل مال ورقة عميل رسالة جديدة موعد مدينة المشروع الفاتورة الاستقبال".split(" ");
const arabicFor = (word: string): string =>
  arabic.toSorted((a, b) => Math.abs(a.length - word.length) - Math.abs(b.length - word.length))[
    word.charCodeAt(0) % 3
  ] ?? word;

export const sayIn = (language: string): Say =>
  language === "ar" ? (text) => text.replace(/\p{L}+(['’]\p{L}+)?/gu, arabicFor) : (text) => text;
