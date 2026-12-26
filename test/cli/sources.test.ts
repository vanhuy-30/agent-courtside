import { describe, expect, it } from "vitest";
import { createWorld } from "../fixtures/world.ts";
import { courtside, json } from "./program.ts";

describe("courtside sources", () => {
  it("shows what a connector delivers, so it can be tried out", async () => {
    const world = createWorld({ source: [{ id: "A-1", title: "Đổi\u001b[2J màu", status: "Đang làm", project: "shop-app" }, {}] });
    const { code, out } = await courtside(world, "sources");
    expect(code).toBe(0);
    expect(out).toContain("Tracker (1)");
    expect(out).toContain("A-1");
    expect(out).toContain("SHOP");
    expect(out).toContain("1 mục không đọc được");
    expect(out).not.toContain("\u001b");
    expect(await json(world, "sources")).toMatchObject({ sources: [{ id: "tracker", skipped: 1, problem: null, tasks: [{ id: "A-1" }] }] });
  });
  it("fails with the words of the connector, or when it prints no list", async () => {
    const world = createWorld({ source: null });
    const failed = await courtside(world, "sources");
    expect([failed.code, failed.err]).toEqual([1, expect.stringContaining("401 Unauthorized")]);
    world.source("<html>");
    expect((await courtside(world, "sources")).err).toContain("JSON");
  });
  it("points to the guide when there is none", async () => {
    const { code, out } = await courtside(createWorld(), "sources");
    expect(code).toBe(0);
    expect(out).toContain("connectors.md");
  });
});
