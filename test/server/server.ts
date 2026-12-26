import { request, type IncomingHttpHeaders } from "node:http";
import { afterEach } from "vitest";
import type { ApiFailure, BoardState } from "../../src/core/api.ts";
import { start, until } from "../cli/program.ts";
import { createWorld, type World, type WorldOptions } from "../fixtures/world.ts";

/** The real program with the fake `gh`. The token comes from the page, as in a browser. */
export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
}
export interface Server {
  world: World;
  port: number;
  send: (method: string, path: string, headers?: Record<string, string>, body?: unknown) => Promise<Answer>;
  state: () => Promise<BoardState>;
}
/** Programs to stop after the test. */
export const running: (() => void)[] = [];
afterEach(() => running.splice(0).forEach((stop) => stop()));

export async function open(options: WorldOptions = {}): Promise<Server> {
  const world = createWorld(options);
  const { child, done } = start(world, ["ui", "--no-open", "--port", "0"]);
  running.push(() => child.kill("SIGTERM"));
  const port = await new Promise<number>((resolve, reject) => {
    child.stdout?.on("data", (d: Buffer) => {
      const found = /127\.0\.0\.1:(\d+)/.exec(d.toString());
      if (found) resolve(Number(found[1]));
    });
    void done.then((r) => reject(new Error(r.err)));
  });
  const send: Server["send"] = (method, path, headers = {}, body) =>
    new Promise((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, method, path, headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers } }, (res) => {
        let text = "";
        res.on("data", (d: Buffer) => (text += d.toString()));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  const state = async () => JSON.parse((await send("GET", "/api/state")).text) as BoardState;
  return { world, port, send, state };
}
export const codeOf = (answer: Answer): string => (JSON.parse(answer.text) as ApiFailure).error.detail.code;
export const loaded = (server: Server) => until(async () => {
    const state = await server.state();
    return state.updatedAt !== null && !state.refreshing;
  }, "the board");
export const token = async (server: Server): Promise<string> => /content="([\w-]{40,})"/.exec((await server.send("GET", "/")).text)?.[1] ?? "";
export const allowed = async (server: Server): Promise<Record<string, string>> => ({ Origin: `http://127.0.0.1:${server.port}`, "x-courtside-token": await token(server) });
