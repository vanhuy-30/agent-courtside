/** Builds a temporary Courtside home plus the data behind the fake `gh`. Project names are invented. */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

export const ago = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();
export const HOUR = 60;
export const DAY = 24 * HOUR;

export interface FakeContext {
  name?: string;
  workflow?: string;
  conclusion?: string | null;
  context?: string;
  state?: string;
  at?: string;
}
export interface FakePr {
  number: number;
  title?: string;
  state?: "OPEN" | "MERGED" | "CLOSED";
  isDraft?: boolean;
  base?: string;
  head?: string;
  createdAt: string;
  readyAt?: string;
  commits?: { oid: string; at: string; contexts?: FakeContext[] }[];
  reviews?: { state: string; author?: string; association?: string; commit: string; at: string }[];
  comments?: { body: string }[];
}
export interface FakeIssue {
  number: number;
  title: string;
  body?: string;
  labels: string[];
  state?: "OPEN" | "CLOSED";
  stateReason?: string;
  authorAssociation?: string;
  createdAt: string;
  updatedAt?: string;
  closedAt?: string;
  closedBy?: { number: number; base?: string };
  /** Shown when read, but already removed. */
  staleLabels?: string[];
  events?: { type: "added" | "removed"; label: string; at: string }[];
  comments?: { body: string; association?: string; at?: string }[];
  prs?: FakePr[];
}
export interface FakeState {
  repos: Record<string, { labels?: string[]; defaultBranch?: string; issues: Record<string, FakeIssue> }>;
  failing?: Record<string, string>;
  offline?: boolean;
  loggedOut?: boolean;
  readOnly?: boolean;
  /** Makes every call this slow, to try what happens in between. */
  delayMs?: number;
  remaining?: number;
  log?: string;
}

export const sha = (seed: string | number): string => Buffer.from(String(seed)).toString("hex").padEnd(40, "0").slice(0, 40);

export const body = (scope: string, options: { depends?: string; goal?: string } = {}): string => `## Goal
${options.goal ?? "Người dùng thấy kết quả đúng."}

## Files in scope
- ${scope}

## Done when
- [ ] Chạy đúng như mô tả

## Verify with
- \`npm test\`
${options.depends ? `\n## Depends on\n- ${options.depends}\n` : ""}`;

/** An issue with its status label set `minutes` ago. */
export function issue(number: number, title: string, status: string, minutes: number, extra: Partial<FakeIssue> & { size?: string; priority?: string } = {}): FakeIssue {
  const { size = "s", priority = "p2", ...rest } = extra;
  return {
    number,
    title,
    body: body(`src/part-${number}/**`),
    labels: [`cs:${status}`, `cs:${size}`, `cs:${priority}`],
    createdAt: ago(minutes + 60),
    updatedAt: ago(minutes),
    events: [{ type: "added", label: `cs:${status}`, at: ago(minutes) }],
    ...rest,
  };
}

const byNumber = (issues: FakeIssue[]): Record<string, FakeIssue> => Object.fromEntries(issues.map((i) => [i.number, i]));
const done = (number: number, title: string, minutes: number): FakeIssue =>
  issue(number, title, "doing", minutes + 200, { state: "CLOSED", stateReason: "COMPLETED", closedAt: ago(minutes), updatedAt: ago(minutes), closedBy: { number: number + 100 } });

const pass: FakeContext = { name: "test", conclusion: "SUCCESS" };
const failed: FakeContext = { name: "ios-build", conclusion: "FAILURE" };

/** The same situation as docs/mockup.html. */
export function mockupState(): FakeState {
  return {
    repos: {
      "acme/shop-app": {
        issues: byNumber([
          issue(42, "Sửa tổng tiền giỏ hàng", "doing", 70, { priority: "p1" }),
          issue(57, "Đăng nhập bằng Google", "doing", 300, {
            priority: "p1",
            prs: [{ number: 157, title: "Đăng nhập bằng Google", createdAt: ago(200), commits: [
              { oid: sha("57a"), at: ago(190), contexts: [{ ...failed, at: ago(185) }] },
              { oid: sha("57b"), at: ago(100), contexts: [{ ...failed, at: ago(90) }, { ...pass, at: ago(90) }] },
            ] }],
          }),
          issue(31, "Lưu bộ lọc sản phẩm", "doing", 300, { prs: [{ number: 131, createdAt: ago(90), commits: [{ oid: sha("31a"), at: ago(80), contexts: [{ ...pass, at: ago(40) }] }] }] }),
          issue(45, "Màn hình lịch sử đơn", "ready", 100, { size: "m", priority: "p0" }),
          issue(46, "Chế độ tối cho hồ sơ", "ready", 90),
          done(39, "Sửa lỗi mất ảnh khi xoay", 5),
        ]),
      },
      "acme/orders-api": {
        issues: byNumber([
          issue(19, "Thêm phân trang đơn hàng", "doing", 25, { priority: "p1" }),
          issue(16, "Gửi email xác nhận", "doing", 400, { prs: [{ number: 116, createdAt: ago(180), commits: [{ oid: sha("16a"), at: ago(170), contexts: [{ ...pass, at: ago(160) }, { context: "courtside/review", state: "SUCCESS", at: ago(60) }] }] }] }),
          issue(18, "Hoàn tiền một phần", "blocked", 120, { size: "m", priority: "p1", comments: [{ body: "<!-- courtside:blocked -->\n**Blocked:** Ai chịu phí giao dịch khi hoàn tiền một phần?" }] }),
          issue(20, "Giới hạn số lần đăng nhập", "ready", 200, { priority: "p1" }),
          done(14, "Ghi log lỗi thanh toán", 8),
        ]),
      },
      "acme/landing-web": {
        issues: byNumber([issue(27, "Trang bảng giá mới", "ready", 80, { size: "m", priority: "p1" }), { ...issue(30, "Đổi ảnh trang chủ", "backlog", 60), labels: ["cs:backlog", "cs:p2"] }, done(22, "Sửa menu trên di động", 9)]),
      },
      "acme/blog-engine": { issues: byNumber([issue(8, "Tìm kiếm bài viết", "backlog", 6 * DAY, { size: "l" })]) },
    },
  };
}

const PROJECTS = [
  { id: "shop-app", name: "Shop App", code: "SHOP", repo: "acme/shop-app", stack: "flutter", priority: 1 },
  { id: "orders-api", name: "Orders API", code: "API", repo: "acme/orders-api", stack: "backend", priority: 2 },
  { id: "landing-web", name: "Landing Web", code: "WEB", repo: "acme/landing-web", stack: "web", priority: 3 },
  { id: "blog-engine", name: "Blog Engine", code: "BLOG", repo: "acme/blog-engine", stack: "web", priority: 4 },
];

export interface FakeAgents {
  sessions?: unknown;
  reviews?: Record<string, unknown>;
  /** Printed as it is, to try broken answers. */
  raw?: string;
}

export interface World {
  root: string;
  home: string;
  env: NodeJS.ProcessEnv;
  read: () => FakeState;
  write: (edit: (state: FakeState) => void) => void;
  agents: (state: FakeAgents) => void;
  projectPath: (id: string) => string;
}

export interface WorldOptions {
  state?: FakeState;
  language?: "vi" | "en";
  limits?: Record<string, number | "auto">;
  aiPlan?: "small" | "medium" | "large";
  ao?: boolean;
  /** What the fake `ao` answers. Without it, the fake says that AO is not running. */
  agents?: FakeAgents;
  config?: string | null;
}

export function createWorld(options: WorldOptions = {}): World {
  const root = mkdtempSync(join(tmpdir(), "courtside-test-"));
  const home = join(root, "home");
  const statePath = join(root, "github.json");
  mkdirSync(home);
  const agentsPath = join(root, "ao.json");
  const agents = (value: FakeAgents): void => writeFileSync(agentsPath, JSON.stringify(value));
  if (options.agents) agents(options.agents);
  const state = options.state ?? mockupState();
  writeFileSync(statePath, JSON.stringify({ ...state, log: join(root, "gh.log") }));

  const projects = PROJECTS.filter((p) => state.repos[p.repo]);
  for (const p of projects) mkdirSync(join(root, "code", p.id), { recursive: true });
  const limits = { active_projects: 2, running_tasks: 3, review_queue: 3, heavy_jobs: 1, min_free_memory_percent: 0, fouls_before_stop: 2, stale_hours: 24, ...options.limits };
  const config = options.config === undefined ? JSON.stringify({ language: options.language ?? "vi", ...(options.aiPlan ? { ai_plan: options.aiPlan } : {}), limits, projects: projects.map((p) => ({ ...p, path: join(root, "code", p.id), active: true })), ao: { enabled: options.ao ?? false } }, null, 2) : options.config;
  if (config !== null) writeFileSync(join(home, "config.yaml"), config);

  return {
    root,
    home,
    env: { ...process.env, COURTSIDE_HOME: home, FAKE_GH_STATE: statePath, FAKE_AO_STATE: agentsPath, PATH: `${resolve("test/fixtures/bin")}${delimiter}${process.env["PATH"] ?? ""}` },
    read: () => JSON.parse(readFileSync(statePath, "utf8")) as FakeState,
    write: (edit) => {
      const current = JSON.parse(readFileSync(statePath, "utf8")) as FakeState;
      edit(current);
      writeFileSync(statePath, JSON.stringify(current));
    },
    agents,
    projectPath: (id) => join(root, "code", id),
  };
}
