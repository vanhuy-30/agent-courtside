import { describe, expect, it } from "vitest";
import { patternsOverlap, scopesOverlap } from "../../src/core/globs.ts";

describe("path overlap", () => {
  it.each([
    ["lib/cart/**", "lib/cart/total.dart"],
    ["lib/**", "lib/cart/**"],
    ["lib/cart", "lib/cart/total.dart"],
    ["lib/cart/", "lib/cart"],
    ["**/*.md", "docs/readme.md"],
    ["lib/*/view.dart", "lib/cart/*.dart"],
    ["./lib/a.dart", "lib/A.dart"],
    ["src/{a,b}/x.ts", "src/b/x.ts"],
    ["src/[ab].ts", "src/a.ts"],
    ["**", "anything/at/all"],
  ])("%s meets %s", (a, b) => {
    expect(patternsOverlap(a, b)).toBe(true);
    expect(patternsOverlap(b, a)).toBe(true);
  });
  it.each([
    ["lib/cart/**", "lib/profile/**"],
    ["lib/cart.dart", "lib/cart_test.dart"],
    ["src/*.ts", "docs/*.ts"],
    ["src/*.ts", "src/*.css"],
    ["src/{a,b}/x.ts", "docs/x.ts"],
  ])("%s does not meet %s", (a, b) => {
    expect(patternsOverlap(a, b)).toBe(false);
    expect(patternsOverlap(b, a)).toBe(false);
  });
  it.each(["the whole cart screen", "!lib/a.dart", "../other", "."])("treats unclear text (%s) as an overlap", (a) => expect(patternsOverlap(a, "docs/x.md")).toBe(true));
  it("treats an empty scope as an overlap", () => expect(scopesOverlap([], ["docs/x.md"])).toBe(true));
});
