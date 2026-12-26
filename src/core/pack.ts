/** What a person needs to review a pull request: how carefully, and where to look first. Hints from names, not verdicts. */
import { inScope } from "./globs.ts";
import { doneWhen, filesInScope, verifyWith } from "./ready.ts";
import type { RawPr, ReviewPack, RiskGroup } from "./types.ts";

const LARGE_LINES = 400;
const SUMMARY_LIMIT = 5000;

const WORDS: Record<"auth" | "money" | "data" | "build", ReadonlySet<string>> = {
  auth: new Set(["auth", "authentication", "authorization", "login", "logout", "signin", "signup", "oauth", "password", "passwords", "token", "tokens", "permission", "permissions", "role", "roles", "security", "crypto"]),
  money: new Set(["payment", "payments", "billing", "invoice", "invoices", "refund", "refunds", "checkout", "price", "prices", "pricing", "wallet", "currency", "money", "tax"]),
  data: new Set(["migration", "migrations", "schema"]),
  build: new Set(["dockerfile", "makefile", "podfile", "fastlane", "deploy", "k8s", "helm"]),
};
const NAMES: Partial<Record<RiskGroup, RegExp>> = {
  secrets: /(^|\/)\.env(\.(?!example|sample|template)[^/]*)?$|\.(pem|key|p12|jks|keystore|mobileprovision)$|(^|\/)(google-services\.json|googleservice-info\.plist)$|(^|\/)(secrets?|credentials?)([./]|$)/i,
  permissions: /(^|\/)(androidmanifest\.xml|info\.plist|privacyinfo\.xcprivacy|(firestore|storage)\.rules)$|\.entitlements$/i,
  data: /\.sql$/i,
  build: /(^|\/)\.(github|circleci)\/|(^|\/)(\.gitlab-ci\.yml|docker-compose[^/]*)$|\.(gradle|gradle\.kts|tf)$/i,
  dependencies: /(^|\/)(package\.json|pubspec\.yaml|requirements[^/]*\.txt|pyproject\.toml|go\.mod|cargo\.toml|gemfile|composer\.json)$/i,
};
const LOCKFILE = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|pubspec\.lock|podfile\.lock|poetry\.lock|uv\.lock|go\.sum|cargo\.lock|gemfile\.lock|composer\.lock)$/i;
const GENERATED = /\.(g|freezed|gen|generated|pb)\.\w+$|\.min\.(js|css)$|\.snap$|(^|\/)(dist|build|generated|__generated__|node_modules|vendor)\//i;
const TEST = /(^|\/)(tests?|__tests__|specs?|e2e|integration_test)\/|[._-](test|spec)\.\w+$/i;
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|dart|py|go|rs|java|kt|kts|swift|m|mm|rb|php|cs|c|cc|cpp|h|vue|svelte|sql)$/i;
const GROUPS: readonly RiskGroup[] = ["secrets", "auth", "money", "data", "permissions", "build", "dependencies"];

/** "src/passwordReset.ts" has the words src, password, reset and ts. */
const wordsOf = (path: string): string[] => path.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);

/** What a title or a path says about risk. A path never needs the words of a person. */
const SPOKEN: Partial<Record<RiskGroup, RegExp>> = {
  auth: /đăng nhập|đăng ký|mật khẩu|phân quyền|bảo mật/i,
  money: /thanh toán|hoàn tiền|trừ tiền|hóa đơn|giá tiền|ví điện tử/i,
  data: /chuyển dữ liệu|xóa dữ liệu/i,
};
export function risksOf(title: string, files: readonly string[]): RiskGroup[] {
  const words = wordsOf(title);
  const named = GROUPS.filter((g) => SPOKEN[g]?.test(title.normalize("NFC")) || ((g === "auth" || g === "money" || g === "data") && words.some((w) => WORDS[g].has(w))));
  const touched = files.map(riskOf);
  return GROUPS.filter((g) => named.includes(g) || touched.includes(g));
}

function riskOf(path: string): RiskGroup | null {
  if (LOCKFILE.test(path)) return "dependencies";
  if (TEST.test(path) || GENERATED.test(path)) return null;
  const words = wordsOf(path);
  return GROUPS.find((g) => NAMES[g]?.test(path) || (g in WORDS && words.some((w) => WORDS[g as keyof typeof WORDS].has(w)))) ?? null;
}

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();

/** `issue` is the text of the task, or null for a pull request without one. */
export function packOf(pr: RawPr, issue: string | null): ReviewPack {
  const paths = pr.files.map((f) => f.path);
  const own = pr.files.filter((f) => !LOCKFILE.test(f.path) && !GENERATED.test(f.path));
  const tests = own.filter((f) => TEST.test(f.path));
  const removed = tests.filter((f) => f.change === "DELETED").map((f) => f.path);
  const changed = tests.length - removed.length;
  const risks = GROUPS.map((group) => ({ group, files: paths.filter((p) => riskOf(p) === group) })).filter((r) => r.files.length > 0);
  const scope = issue === null ? [] : filesInScope(issue);
  const known = scope.length > 0 && paths.every((p) => inScope(p, scope) !== null);
  const outOfScope = known ? paths.filter((p) => inScope(p, scope) === false && !LOCKFILE.test(p)) : null;
  const lines = own.reduce((n, f) => n + f.additions + f.deletions, 0);
  const unlisted = Math.max(0, pr.changedFiles - pr.files.length);
  const text = pr.body.replace(/<!--[\s\S]*?-->/g, "").trim();
  return {
    files: pr.changedFiles,
    additions: pr.additions,
    deletions: pr.deletions,
    lines,
    unlisted,
    risks,
    outOfScope,
    tests: { changed, removed, missing: changed === 0 && own.some((f) => CODE.test(f.path) && !TEST.test(f.path)) },
    commands: issue === null ? [] : verifyWith(issue).map((c) => ({ text: c, mentioned: flat(text).includes(flat(c)) })),
    doneWhen: issue === null ? [] : doneWhen(issue),
    summary: text.length > SUMMARY_LIMIT ? `${text.slice(0, SUMMARY_LIMIT)}…` : text,
    separateReview: lines > LARGE_LINES || unlisted > 0 || removed.length > 0 || (outOfScope ?? []).length > 0 || risks.some((r) => r.group !== "dependencies"),
  };
}
