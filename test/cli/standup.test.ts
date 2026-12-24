import { describe, expect, it } from "vitest";
import type { Standup } from "../../src/core/summary.ts";
import { ago, createWorld, DAY, issue } from "../fixtures/world.ts";
import { courtside, json } from "./program.ts";

describe("courtside standup", () => {
  it("lists needs in order, then running, done and idle projects", async () => {
    const standup = await json<Standup>(createWorld(), "standup");
    expect(standup.needs.map((n) => [n.kind, n.ref])).toEqual([
      ["blocked", "acme/orders-api#18"],
      ["merge", "acme/orders-api#16"],
      ["fouls", "acme/shop-app#57"],
      ["review", "acme/shop-app#31"],
    ]);
    expect(standup.running.map((t) => t.ref).sort()).toEqual(["acme/orders-api#19", "acme/shop-app#42"]);
    expect(standup.done).toHaveLength(3);
    expect(standup.idleProjects.map((p) => p.id)).toEqual(["blog-engine"]);
  });
  it("looks back as far as asked", async () => {
    const closed = (n: number, minutes: number) => issue(n, `Done ${n}`, "doing", minutes + 60, { state: "CLOSED", stateReason: "COMPLETED", closedAt: ago(minutes), updatedAt: ago(minutes) });
    const world = createWorld({ state: { repos: { "acme/shop-app": { issues: { 1: closed(1, 60), 2: closed(2, 3 * DAY), 3: closed(3, 20 * DAY) } } } } });
    const count = async (...args: string[]) => (await json<Standup>(world, "standup", ...args)).done.length;
    expect([await count(), await count("--since", "4d"), await count("--since", "30d")]).toEqual([1, 2, 3]);
    expect((await courtside(world, "standup", "--since", "soon")).code).toBe(2);
  });
  it("does not call an unreadable project idle", async () => {
    const world = createWorld();
    world.write((s) => (s.failing = { "acme/blog-engine": "gh: Not Found (HTTP 404)" }));
    const result = await courtside(world, "standup", "--json");
    expect(result.code).toBe(1);
    expect(JSON.parse(result.out)).toMatchObject({ idleProjects: [], errors: [{ repo: "acme/blog-engine" }] });
  });
  it("prints readable text", async () => {
    const { out } = await courtside(createWorld(), "standup");
    expect(out).toContain("Cần bạn:");
    expect(out).toContain("Blocked · acme/orders-api#18 · Ai chịu phí");
  });
});
