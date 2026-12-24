import { createContext, useContext } from "react";
import { duration, phrase, type Dictionary } from "../core/i18n.ts";
import type { Language, Message } from "../core/types.ts";
import en from "./locales/en.json";
import vi from "./locales/vi.json";

export interface Words {
  language: Language;
  t: ((code: string, params?: Message["params"]) => string) & { has: (code: string) => boolean };
  message: (message: Message) => string;
  /** How long ago, such as "3 phút". */
  since: (date: string) => string;
  /** The same, but counting seconds below a minute. */
  sinceExact: (date: string) => string;
  /** A clock time, with the day when it was not today. */
  clock: (date: string) => string;
}

export function wordsFor(language: Language): Words {
  const words: Dictionary = language === "vi" ? vi : en;
  return {
    language,
    t: Object.assign((code: string, params?: Message["params"]) => phrase(words, { code, params }), { has: (code: string) => code in words }),
    message: (m) => phrase(words, m),
    since: (date) => duration(words, Date.now() - Date.parse(date)),
    sinceExact: (date) => {
      const ms = Math.max(0, Date.now() - Date.parse(date));
      return ms < 60_000 ? phrase(words, { code: "ui.seconds", params: { count: Math.floor(ms / 1000) } }) : duration(words, ms);
    },
    clock: (date) => {
      const when = new Date(date);
      const today = when.toDateString() === new Date().toDateString();
      return when.toLocaleString(language === "vi" ? "vi-VN" : "en-GB", today ? { timeStyle: "short" } : { dateStyle: "short", timeStyle: "short" });
    },
  };
}

export const preferredLanguage = (): Language => (navigator.language.startsWith("vi") ? "vi" : "en");

const WordsContext = createContext<Words>(wordsFor("en"));
export const WordsProvider = WordsContext.Provider;
export const useWords = (): Words => useContext(WordsContext);
