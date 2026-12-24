import { duration, translate, type Dictionary } from "../core/i18n.ts";
import type { Language, Message } from "../core/types.ts";
import en from "../ui/locales/en.json" with { type: "json" };
import vi from "../ui/locales/vi.json" with { type: "json" };

const DICTIONARIES: Record<Language, Dictionary> = { vi, en };
let language: Language = "en";

export const setLanguage = (value: Language): void => void (language = value);
export const dictionary = (): Dictionary => DICTIONARIES[language];

export function say(code: string, params: Message["params"] = {}): string {
  const words = dictionary();
  // A parameter may itself be a phrase, such as a memory level.
  const resolved = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === "string" && /^(memory|status|review)\.\w+$/.test(v) ? translate(words, v) : v]));
  return translate(words, code, resolved);
}

export const sayMessage = (message: Message): string => say(message.code, message.params);
export const sayDuration = (ms: number): string => duration(dictionary(), ms);

export const print = (line = ""): void => void process.stdout.write(`${line}\n`);
export const printError = (line: string): void => void process.stderr.write(`${line}\n`);
export const printJson = (value: unknown): void => print(JSON.stringify(value, null, 2));

/** Issue text can hold terminal escape codes; show it without them. */
// eslint-disable-next-line no-control-regex
export const plain = (text: string): string => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
