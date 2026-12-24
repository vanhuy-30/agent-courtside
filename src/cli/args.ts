import { parseArgs, type ParseArgsConfig } from "node:util";
import { CourtsideError, EXIT } from "../adapters/errors.ts";

type Options = NonNullable<ParseArgsConfig["options"]>;

export const usage = (detail: string): CourtsideError => new CourtsideError("error.usage", { detail }, EXIT.usage);

/** Parses options strictly and checks how many positional arguments there are. */
export function parse<T extends Options>(args: string[], options: T, positionals: { names: string[]; optional?: number }) {
  let parsed;
  try {
    parsed = parseArgs({ args, options, allowPositionals: true, strict: true });
  } catch (error) {
    throw usage((error as Error).message);
  }
  const { names, optional = 0 } = positionals;
  const missing = names.slice(0, names.length - optional)[parsed.positionals.length];
  if (missing) throw usage(`<${missing}>`);
  const extra = parsed.positionals[names.length];
  if (extra !== undefined) throw usage(extra);
  return parsed;
}

export function required(value: string | undefined, name: string): string {
  if (value === undefined || value.trim() === "") throw usage(name);
  return value;
}

export function choice<T extends string>(value: string | undefined, options: readonly T[], name: string): T {
  if (!options.includes(value as T)) throw usage(`${name} ${options.join("|")}`);
  return value as T;
}

export function wholeNumber(value: string, name: string, max = Number.MAX_SAFE_INTEGER): number {
  if (!/^\d+$/.test(value) || Number(value) > max) throw usage(name);
  return Number(value);
}

/** "24h", "3d" or "90m", in milliseconds. */
export function timeSpan(value: string, name: string): number {
  const m = /^(\d+)([mhd])$/.exec(value);
  if (!m) throw usage(`${name} 24h`);
  return Number(m[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as "m" | "h" | "d"];
}
