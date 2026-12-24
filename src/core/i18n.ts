import type { Message } from "./types.ts";

export type Dictionary = Readonly<Record<string, string>>;

/** Fills `{name}` placeholders. A missing key shows itself, so tests can catch it. */
export function translate(dictionary: Dictionary, key: string, params: Message["params"] = {}): string {
  return (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole));
}

const MINUTE = 60_000;

/** "3 phút" / "1 giờ 10 phút" / "2 ngày", using `time.*` keys. */
export function duration(dictionary: Dictionary, ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / MINUTE));
  const part = (unit: string, count: number): string => translate(dictionary, count === 1 ? `time.${unit}_one` : `time.${unit}`, { count });
  if (minutes < 1) return translate(dictionary, "time.moment");
  if (minutes < 60) return part("minutes", minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours < 6 && minutes % 60 ? `${part("hours", hours)} ${part("minutes", minutes % 60)}` : part("hours", hours);
  return part("days", Math.floor(hours / 24));
}
