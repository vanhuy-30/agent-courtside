/** Do two path patterns share any path? Answers "yes" whenever it is unsure. */

type Segments = string[];

function normalize(pattern: string): Segments | null {
  const p = pattern.trim().replace(/^\.?\//, "").replace(/\/+$/, "").toLowerCase();
  // Prose, negations and paths that climb out of the repo cannot be compared safely.
  if (p === "" || p === "." || /\s/.test(p) || p.startsWith("!") || p.split("/").includes("..")) return null;
  // Braces, classes and extglobs are widened to "*", which can only add overlap.
  if (/[{}()]/.test(p)) return [p.slice(0, p.search(/[^/]*[{}()]/)), "**"].join("").split("/").filter(Boolean);
  const segments = p.split("/").map((s) => s.replace(/\[[^\]]*\]?/g, "*"));
  // "lib/cart" names either a file or a folder, so it also covers what is inside.
  return segments.at(-1) === "**" ? segments : [...segments, "**"];
}

/** Can some text match both wildcard strings? `*` is any run, `?` any one character. */
function wildcardsMeet(a: string, b: string, i = 0, j = 0, memo = new Map<string, boolean>()): boolean {
  const key = `${i},${j}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  let result: boolean;
  if (i === a.length && j === b.length) result = true;
  else if (a[i] === "*") result = wildcardsMeet(a, b, i + 1, j, memo) || (j < b.length && wildcardsMeet(a, b, i, j + 1, memo));
  else if (b[j] === "*") result = wildcardsMeet(a, b, i, j + 1, memo) || (i < a.length && wildcardsMeet(a, b, i + 1, j, memo));
  else result = i < a.length && j < b.length && (a[i] === b[j] || a[i] === "?" || b[j] === "?") && wildcardsMeet(a, b, i + 1, j + 1, memo);
  memo.set(key, result);
  return result;
}

function segmentsMeet(a: Segments, b: Segments, i = 0, j = 0, memo = new Map<string, boolean>()): boolean {
  const key = `${i},${j}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  let result: boolean;
  if (i === a.length && j === b.length) result = true;
  else if (a[i] === "**") result = segmentsMeet(a, b, i + 1, j, memo) || (j < b.length && segmentsMeet(a, b, i, j + 1, memo));
  else if (b[j] === "**") result = segmentsMeet(a, b, i, j + 1, memo) || (i < a.length && segmentsMeet(a, b, i + 1, j, memo));
  else result = i < a.length && j < b.length && wildcardsMeet(a[i] as string, b[j] as string) && segmentsMeet(a, b, i + 1, j + 1, memo);
  memo.set(key, result);
  return result;
}

export function patternsOverlap(a: string, b: string): boolean {
  const x = normalize(a);
  const y = normalize(b);
  return x === null || y === null || segmentsMeet(x, y);
}

/** Is this file covered by the scope? Null when a pattern is prose that nobody can compare. */
export function inScope(path: string, scope: readonly string[]): boolean | null {
  const file = path.toLowerCase().split("/");
  const patterns = scope.map(normalize);
  if (patterns.some((p) => p !== null && segmentsMeet(p, file))) return true;
  return patterns.includes(null) ? null : false;
}

/** A task without a readable scope might touch anything. */
export function scopesOverlap(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  return a.some((x) => b.some((y) => patternsOverlap(x, y)));
}
