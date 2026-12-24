import { describe, expect, it } from "vitest";
import { checkReady, dependsOn, filesInScope } from "../../src/core/ready.ts";
import { body } from "../fixtures/world.ts";

const ok = { body: body("src/**"), size: "s" as const, authorAssociation: "OWNER" };
const without = (section: string) => ok.body.replace(new RegExp(`## ${section}\\n[^#]*`), "");
const emptied = (section: string, left = "") => ok.body.replace(new RegExp(`(## ${section}\\n)[^#]*`), `$1${left}\n`);

describe("Ready rules", () => {
  it("accepts a complete task", () => expect(checkReady(ok)).toEqual([]));
  it.each(["Goal", "Files in scope", "Done when", "Verify with"])("refuses when %s is missing or empty", (section) => {
    expect(checkReady({ ...ok, body: without(section) })).toEqual([{ code: "ready.missing_section", params: { section } }]);
    for (const left of ["", "- [ ] ", "-", "<!-- hint -->"]) expect(checkReady({ ...ok, body: emptied(section, left) })).toEqual([{ code: "ready.empty_section", params: { section } }]);
  });
  it("refuses size L and no size", () => {
    expect(checkReady({ ...ok, size: "l" })).toEqual([{ code: "ready.too_large" }]);
    expect(checkReady({ ...ok, size: null })).toEqual([{ code: "ready.no_size" }]);
  });
  it.each(["CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR", "NONE", "MANNEQUIN"])("refuses an issue by %s", (authorAssociation) => {
    expect(checkReady({ ...ok, authorAssociation })).toEqual([{ code: "ready.untrusted_author" }]);
  });
  it.each(["OWNER", "MEMBER", "COLLABORATOR"])("accepts an issue by %s", (authorAssociation) => expect(checkReady({ ...ok, authorAssociation })).toEqual([]));
  it("names every problem at once", () => expect(checkReady({ body: "", size: null, authorAssociation: "NONE" })).toHaveLength(6));
  it("does not take a heading inside a code block for a section", () => {
    expect(checkReady({ ...ok, body: `${without("Goal")}\n\`\`\`md\n## Goal\nnot real\n\`\`\`` })).toEqual([{ code: "ready.missing_section", params: { section: "Goal" } }]);
  });
});

describe("reading a task", () => {
  it("lists paths in scope, with or without backticks", () => {
    expect(filesInScope("## Files in scope\n- lib/a/**\n- `lib/b.dart` (new)\n* `x`, `y`\n\n## Out of scope\n- z")).toEqual(["lib/a/**", "lib/b.dart", "x", "y"]);
  });
  it.each([
    ["lib/cart/** (not `lib/cart/legacy`)", ["lib/cart/** (not `lib/cart/legacy`)"]],
    ["lib/a,lib/b", ["lib/a", "lib/b"]],
    ["src/{a,b}/**", ["src/{a,b}/**"]],
    ["[ ] `lib/a`", ["lib/a"]],
  ])("never narrows the scope %s", (line, expected) => expect(filesInScope(`## Files in scope\n- ${line}`)).toEqual(expected));
  it("knows project ids, and keeps a line it cannot read", () => {
    const text = "## Depends on\n- orders-api#20\n- blog#3\n- GH-14\n- the login task\n- Không có";
    expect(dependsOn(text, "acme/shop", [{ id: "orders-api", repo: "acme/orders" }])).toEqual(["acme/orders#20", "blog#3", "GH-14", "the login task"]);
  });
  it("lists dependencies in every form", () => {
    const text = "## Depends on\n- #12\n- acme/api#7\n- https://github.com/acme/web/issues/3\n- #12\n- none";
    expect(dependsOn(text, "acme/shop", [])).toEqual(["acme/shop#12", "acme/api#7", "acme/web#3"]);
  });
});
