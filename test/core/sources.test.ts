import { describe, expect, it } from "vitest";
import { parseSourceTasks } from "../../src/core/sources.ts";

const PROJECTS = [{ id: "shop-app" }, { id: "orders-api" }];
const read = (answer: unknown, project: string | null = null) => parseSourceTasks(answer, { id: "tracker", project }, PROJECTS);

describe("what a connector prints", () => {
  it("needs only an id and a title", () => {
    expect(read([{ id: 12, title: " Sửa tổng tiền " }])).toEqual({ tasks: [{ sourceId: "tracker", id: "12", title: "Sửa tổng tiền", body: "", status: null, url: null, projectId: null }], skipped: 0 });
  });
  it("accepts a list inside an object, and leaves out what is done", () => {
    expect(read({ tasks: [{ id: "A", title: "a" }, { id: "B", title: "b", done: true }] }).tasks.map((t) => t.id)).toEqual(["A"]);
  });
  it("uses the project of the task, then the one of the source, and never an unknown one", () => {
    const ids = (project: string | null) => read([{ id: 1, title: "a", project: "orders-api" }, { id: 2, title: "b" }, { id: 3, title: "c", project: "nope" }], project).tasks.map((t) => t.projectId);
    expect(ids(null)).toEqual(["orders-api", null, null]);
    expect(ids("shop-app")).toEqual(["orders-api", "shop-app", null]);
  });
  it("only keeps web links", () => {
    expect(read([{ id: 1, title: "a", url: "javascript:alert(1)" }, { id: 2, title: "b", url: "https://x.test/2" }]).tasks.map((t) => t.url)).toEqual([null, "https://x.test/2"]);
  });
  it("counts entries it cannot use, and the same id twice", () => {
    expect(read([{ id: 1 }, "x", { title: "t" }, { id: " ", title: "t" }, { id: 5, title: "ok" }, { id: "5", title: "again" }])).toMatchObject({ skipped: 5, tasks: [{ id: "5", title: "ok" }] });
  });
  it.each([null, "text", { items: [] }, 3])("refuses %j", (answer) => expect(() => read(answer)).toThrow());
  it("cuts a text that is far too long, and says so in the text", () => {
    const body = read([{ id: 1, title: "x".repeat(1000), body: "y".repeat(60_000) }]).tasks[0];
    expect(body?.title).toHaveLength(301);
    expect(body?.body.endsWith("…")).toBe(true);
  });
});
