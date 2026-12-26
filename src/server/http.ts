/** The local server. It listens on 127.0.0.1 only and accepts writes only from its own page. */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";
import { MOVABLE, PROMPT_LIMIT, TOKEN_HEADER, type ApiFailure, type LaunchRequest, type Movable, type SessionNews } from "../core/api.ts";
import type { WorkSource } from "../core/draft.ts";
import { EFFORTS, KINDS, MODELS } from "../core/history.ts";
import type { Priority } from "../core/types.ts";
import { CourtsideError, EXIT, toMessage } from "../adapters/errors.ts";
import { moveTask, resolveRef, setPriority } from "../adapters/service.ts";
import { Store } from "./store.ts";

const MAX_BODY = 64 * 1024;
/** Room for the longest text in any script, with its escapes. */
const MAX_LAUNCH = 8 * PROMPT_LIMIT;
const PAGES = new Set(["/", "/board", "/projects"]);
const TYPES: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const HEADERS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

export interface RunningServer {
  url: string;
  close: () => Promise<void>;
}

/** Turns away a request before it reaches any code that acts. */
class Refused extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function loadUi(folder: string): { index: string | null; files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  if (!existsSync(join(folder, "index.html"))) return { index: null, files };
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name === "index.html") continue;
    const path = join(entry.parentPath, entry.name);
    files.set(path.slice(folder.length).replaceAll("\\", "/"), readFileSync(path));
  }
  return { index: readFileSync(join(folder, "index.html"), "utf8"), files };
}

export async function startServer(options: { port: number; uiFolder: string; setupCommand: string }): Promise<RunningServer> {
  const token = randomBytes(32).toString("base64url");
  const store = new Store(options.setupCommand);
  const ui = loadUi(options.uiFolder);
  let hosts = new Set<string>();

  const checkWrite = (request: IncomingMessage): void => {
    const origin = request.headers.origin;
    if (!origin || ![...hosts].some((h) => origin === `http://${h}`)) throw new Refused(403, "error.origin");
    const given = Buffer.from(String(request.headers[TOKEN_HEADER] ?? ""));
    const wanted = Buffer.from(token);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw new Refused(403, "error.token");
  };

  const writeTask = async (request: IncomingMessage, ref: string, field: string): Promise<void> => {
    const input = await readJson(request);
    const config = store.requireConfig();
    const { project } = resolveRef(config, ref);
    if (field === "priority") {
      const priority = input["priority"];
      if (priority !== "p0" && priority !== "p1" && priority !== "p2") throw new Refused(400, "error.bad_request");
      await store.write(project.id, () => setPriority(config, ref, priority satisfies Priority));
      return;
    }
    const { status, reason } = input;
    if (!MOVABLE.includes(status as Movable) || (reason !== undefined && typeof reason !== "string")) throw new Refused(400, "error.bad_request");
    await store.write(project.id, () => moveTask(config, ref, status as Movable, { reason }));
  };

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    // A page on another site can point its own name at 127.0.0.1. Its Host header gives it away.
    if (!hosts.has(request.headers.host ?? "")) throw new Refused(403, "error.host");
    const { pathname } = new URL(request.url ?? "/", "http://localhost");

    if (request.method === "POST") {
      checkWrite(request);
      const target = /^\/api\/tasks\/([\w.-]+)\/([\w.-]+)\/(\d+)\/(status|priority)$/.exec(pathname);
      const session = /^\/api\/sessions\/([0-9a-f-]{36})\/dismiss$/i.exec(pathname)?.[1];
      if (session) store.dismissSession(session);
      else if (target) await writeTask(request, `${target[1]}/${target[2]}#${Number(target[3])}`, target[4] as string);
      else if (pathname === "/api/launch") await store.launch(store.requireConfig(), launchRequest(await readJson(request, MAX_LAUNCH)));
      else if (pathname === "/api/refresh") {
        store.requireConfig();
        await store.refreshAll();
      } else throw new Refused(404, "error.no_page");
      return sendJson(response, 200, await store.state());
    }
    if (request.method !== "GET" && request.method !== "HEAD") throw new Refused(405, "error.bad_request");
    if (pathname === "/api/state") return sendJson(response, 200, await store.state());
    if (pathname === "/api/sessions") return sendJson(response, 200, { sessions: await store.sessionNews() } satisfies SessionNews);
    if (PAGES.has(pathname)) {
      if (ui.index === null) throw new Refused(500, "error.no_ui");
      return send(response, 200, "text/html; charset=utf-8", ui.index.replace("__COURTSIDE_TOKEN__", token));
    }
    const file = ui.files.get(pathname);
    if (!file) throw new Refused(404, "error.no_page");
    send(response, 200, TYPES[extname(pathname)] ?? "application/octet-stream", file);
  };

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (response.headersSent) return response.destroy();
      const { status, body } = failure(error);
      sendJson(response, status, body);
    });
  });
  await listen(server, options.port);
  const { port } = server.address() as AddressInfo;
  hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  return {
    url: `http://127.0.0.1:${port}`,
    close: () => {
      store.close();
      server.closeAllConnections();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => reject(error.code === "EADDRINUSE" ? new CourtsideError("error.port_used", { port }) : error));
    server.listen(port, "127.0.0.1", resolve);
  });
}

function failure(error: unknown): { status: number; body: ApiFailure } {
  if (error instanceof Refused) return { status: error.status, body: { error: { detail: { code: error.code }, reasons: [] } } };
  const reasons = error instanceof CourtsideError ? error.reasons : [];
  const body = { error: { detail: toMessage(error), reasons } };
  if (!(error instanceof CourtsideError)) return { status: 500, body };
  if (error.detail.code === "error.repo_not_in_config") return { status: 403, body };
  return { status: { [EXIT.usage]: 400, [EXIT.notEligible]: 409 }[error.exitCode] ?? 502, body };
}

const oneOf = <T extends string>(options: readonly T[], value: unknown): value is T => options.includes(value as T);
const isText = (value: unknown, limit: number): value is string => typeof value === "string" && value.trim() !== "" && value.length <= limit;
// eslint-disable-next-line no-control-regex
const isLine = (value: unknown, limit: number): value is string => isText(value, limit) && !/[\u0000-\u001f\u007f]/.test(value);

function workSource(value: unknown): WorkSource | null {
  const s = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (s["kind"] === "goal") return { kind: "goal" };
  if ((s["kind"] === "task" || s["kind"] === "pull") && isLine(s["ref"], 200)) return { kind: s["kind"], ref: s["ref"] };
  if (s["kind"] === "source" && isLine(s["sourceId"], 100) && isLine(s["id"], 100)) return { kind: "source", sourceId: s["sourceId"], id: s["id"] };
  return null;
}

function launchRequest(input: Record<string, unknown>): LaunchRequest {
  const { projectId, name, kind, size, risky, model, effort, prompt, force } = input;
  const source = workSource(input["source"]);
  if (source && isLine(projectId, 100) && isLine(name, 200) && oneOf(KINDS, kind) && oneOf(["s", "m"] as const, size) && typeof risky === "boolean" && oneOf(MODELS, model) && oneOf(EFFORTS, effort) && isText(prompt, PROMPT_LIMIT) && !prompt.includes("\0") && typeof force === "boolean")
    return { source, projectId, name, kind, size, risky, model, effort, prompt, force };
  throw new Refused(400, "error.bad_request");
}

async function readJson(request: IncomingMessage, limit = MAX_BODY): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(request.headers["content-type"] ?? "")) throw new Refused(415, "error.bad_request");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw new Refused(413, "error.bad_request");
    chunks.push(chunk);
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (value !== null && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    // Falls through to the same answer as any other bad input.
  }
  throw new Refused(400, "error.bad_request");
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer): void {
  response.writeHead(status, { ...HEADERS, "Content-Type": type });
  response.end(body);
}

const sendJson = (response: ServerResponse, status: number, value: unknown): void => send(response, status, "application/json; charset=utf-8", JSON.stringify(value));
