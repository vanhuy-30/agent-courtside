import { LABEL_DEFINITIONS, isTrusted, label, STATUS_LABELS } from "../core/labels.ts";
import type { DependencyState } from "../core/next.ts";
import { REVIEW_CONTEXT } from "../core/pr.ts";
import { sameRepo, type Ref } from "../core/refs.ts";
import type { LabelEvent, Priority, RawCommit, RawContext, RawIssue, RawPr, RawReview, Size, StatusLabel } from "../core/types.ts";
import { CourtsideError } from "./errors.ts";
import { graphql, rest } from "./gh.ts";

export const BLOCKED_MARK = "<!-- courtside:blocked -->";
const RATE = "rateLimit { remaining limit resetAt }";

// ---- Step 1: issues, label history and linked pull requests ----

const PR_FIELDS = `id number title url state isDraft baseRefName headRefName headRefOid createdAt updatedAt author { login }
  repository { nameWithOwner defaultBranchRef { name } }`;

const ISSUE_FIELDS = `number title body url state stateReason authorAssociation createdAt updatedAt closedAt
  repository { nameWithOwner }
  labels(first: 50) { nodes { name } }
  timelineItems(last: 60, itemTypes: [LABELED_EVENT, UNLABELED_EVENT, CLOSED_EVENT]) { nodes {
    __typename
    ... on LabeledEvent { createdAt label { name } }
    ... on UnlabeledEvent { createdAt label { name } }
    ... on ClosedEvent { closer { __typename ... on PullRequest { number merged baseRefName repository { defaultBranchRef { name } } } } }
  } }
  closedByPullRequestsReferences(first: 10) { nodes { ${PR_FIELDS} } }`;

const OPEN_ISSUES = `query OpenIssues($owner: String!, $name: String!, $labels: [String!], $after: String) {
  ${RATE}
  repository(owner: $owner, name: $name) {
    issues(first: 50, after: $after, states: OPEN, labels: $labels, orderBy: { field: CREATED_AT, direction: ASC }) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ISSUE_FIELDS} }
    }
  }
}`;

const CLOSED_ISSUES = `query ClosedIssues($owner: String!, $name: String!, $labels: [String!], $since: DateTime, $after: String) {
  ${RATE}
  repository(owner: $owner, name: $name) {
    issues(first: 50, after: $after, states: CLOSED, labels: $labels, filterBy: { since: $since }, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ISSUE_FIELDS} }
    }
  }
}`;

/** The newest are enough: the list is for reviewing, not for looking things up. */
const OPEN_PULLS = `query OpenPulls($owner: String!, $name: String!) {
  ${RATE}
  repository(owner: $owner, name: $name) { pullRequests(first: 20, states: OPEN, orderBy: { field: UPDATED_AT, direction: DESC }) { nodes { ${PR_FIELDS} } } }
}`;

const ONE_ISSUE = `query OneIssue($owner: String!, $name: String!, $number: Int!) {
  ${RATE}
  repository(owner: $owner, name: $name) { issue(number: $number) { ${ISSUE_FIELDS} } }
}`;

interface PrNode {
  id: string;
  number: number;
  title: string;
  url: string;
  state: RawPr["state"];
  isDraft: boolean;
  baseRefName: string;
  headRefName: string;
  headRefOid: string;
  createdAt: string;
  updatedAt: string;
  author: { login: string } | null;
  repository: { nameWithOwner: string; defaultBranchRef: { name: string } | null };
}

interface TimelineNode {
  __typename: string;
  createdAt?: string;
  label?: { name: string };
  closer?: { __typename: string; number?: number; merged?: boolean; baseRefName?: string; repository?: { defaultBranchRef: { name: string } | null } } | null;
}

interface Connection<T> {
  nodes: (T | null)[] | null;
}
interface Paged<T> extends Connection<T> {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

interface IssueNode {
  number: number;
  title: string;
  body: string;
  url: string;
  state: RawIssue["state"];
  stateReason: string | null;
  authorAssociation: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  repository: { nameWithOwner: string };
  labels: Connection<{ name: string }> | null;
  timelineItems: Connection<TimelineNode>;
  closedByPullRequestsReferences: Connection<PrNode> | null;
}

const nodes = <T>(connection: Connection<T> | null | undefined): T[] => (connection?.nodes ?? []).filter((n): n is T => n !== null);

function toPr(node: PrNode): RawPr {
  return {
    id: node.id,
    repo: node.repository.nameWithOwner,
    number: node.number,
    title: node.title,
    url: node.url,
    state: node.state,
    isDraft: node.isDraft,
    baseRef: node.baseRefName,
    headRef: node.headRefName,
    headOid: node.headRefOid,
    defaultBranch: node.repository.defaultBranchRef?.name ?? node.baseRefName,
    createdAt: node.createdAt,
    readyAt: null,
    updatedAt: node.updatedAt,
    author: node.author?.login ?? "",
    commits: [],
    reviews: [],
    body: "",
    additions: 0,
    deletions: 0,
    changedFiles: 0,
    files: [],
  };
}

function toIssue(node: IssueNode): RawIssue {
  const timeline = nodes(node.timelineItems);
  const closer = timeline.filter((e) => e.__typename === "ClosedEvent").at(-1)?.closer;
  return {
    repo: node.repository.nameWithOwner,
    number: node.number,
    title: node.title,
    body: node.body,
    url: node.url,
    state: node.state,
    stateReason: node.stateReason,
    authorAssociation: node.authorAssociation,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    closedAt: node.closedAt,
    labels: nodes(node.labels).map((l) => l.name),
    labelEvents: timeline.flatMap((e): LabelEvent[] =>
      e.label && e.createdAt ? [{ type: e.__typename === "LabeledEvent" ? "added" : "removed", label: e.label.name, at: e.createdAt }] : [],
    ),
    prs: nodes(node.closedByPullRequestsReferences).map(toPr),
    closedBy:
      closer?.__typename === "PullRequest" && closer.merged && closer.number && closer.baseRefName
        ? { number: closer.number, baseRef: closer.baseRefName, defaultBranch: closer.repository?.defaultBranchRef?.name ?? closer.baseRefName }
        : null,
    blockedReason: null,
  };
}

const split = (repo: string): { owner: string; name: string } => {
  const [owner = "", name = ""] = repo.split("/");
  return { owner, name };
};

async function allIssues(query: string, repo: string, variables: Record<string, unknown>): Promise<RawIssue[]> {
  const issues: RawIssue[] = [];
  let after: string | null = null;
  do {
    const data: { repository: { issues: Paged<IssueNode> } | null } = await graphql(query, { ...split(repo), labels: STATUS_LABELS.map(label), ...variables, after });
    if (!data.repository) throw new CourtsideError("error.not_found");
    const page = data.repository.issues;
    issues.push(...nodes(page).map(toIssue));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return issues;
}

// ---- Step 2: commits, checks and reviews of open pull requests, and reasons for blocked tasks ----

const CONTEXTS = `pageInfo { hasNextPage endCursor }
  nodes {
    __typename
    ... on CheckRun { name status conclusion startedAt completedAt checkSuite { app { slug } workflowRun { event workflow { name } } } }
    ... on StatusContext { context state createdAt }
  }`;

const PR_DETAILS = `query PrDetails($ids: [ID!]!) {
  ${RATE}
  nodes(ids: $ids) { ... on PullRequest {
    id body additions deletions changedFiles
    files(first: 100) { nodes { path additions deletions changeType } }
    timelineItems(last: 1, itemTypes: [READY_FOR_REVIEW_EVENT]) { nodes { ... on ReadyForReviewEvent { createdAt } } }
    reviews(last: 50) { nodes { state authorAssociation submittedAt author { login } commit { oid } } }
    commits(last: 20) { nodes { commit { id oid committedDate statusCheckRollup { contexts(first: 100) { ${CONTEXTS} } } } } }
  } }
}`;

const MORE_CONTEXTS = `query MoreContexts($id: ID!, $after: String) {
  ${RATE}
  node(id: $id) { ... on Commit { statusCheckRollup { contexts(first: 100, after: $after) { ${CONTEXTS} } } } }
}`;

const COMMENTS = `query BlockedComments($owner: String!, $name: String!, $number: Int!) {
  ${RATE}
  repository(owner: $owner, name: $name) { issue(number: $number) { comments(last: 50) { nodes { body authorAssociation createdAt } } } }
}`;

interface ContextNode {
  __typename: string;
  name?: string;
  status?: string;
  conclusion?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  checkSuite?: { app: { slug: string } | null; workflowRun: { event: string; workflow: { name: string } } | null } | null;
  context?: string;
  state?: string;
  createdAt?: string;
}

interface CommitNode {
  id: string;
  oid: string;
  committedDate: string;
  statusCheckRollup: { contexts: Paged<ContextNode> } | null;
}

interface PrDetailNode {
  id: string;
  body: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  files: Connection<{ path: string; additions: number; deletions: number; changeType: string }> | null;
  timelineItems: Connection<{ createdAt: string }>;
  reviews: Connection<{ state: string; authorAssociation: string; submittedAt: string | null; author: { login: string } | null; commit: { oid: string } | null }> | null;
  commits: Connection<{ commit: CommitNode }>;
}

function toContext(c: ContextNode): RawContext {
  if (c.__typename === "StatusContext") {
    const running = c.state === "PENDING" || c.state === "EXPECTED";
    return { kind: "status", key: `status/${c.context}`, name: c.context ?? "", result: running ? null : (c.state ?? null), startedAt: c.createdAt ?? null, completedAt: running ? null : (c.createdAt ?? null) };
  }
  const run = c.checkSuite?.workflowRun;
  return {
    kind: "check",
    key: ["check", c.checkSuite?.app?.slug ?? "", run?.workflow.name ?? "", run?.event ?? "", c.name].join("/"),
    name: c.name ?? "",
    result: c.status === "COMPLETED" ? (c.conclusion ?? null) : null,
    startedAt: c.startedAt ?? null,
    completedAt: c.completedAt ?? null,
  };
}

async function toCommit(node: CommitNode): Promise<RawCommit> {
  const contexts: RawContext[] = [];
  let page = node.statusCheckRollup?.contexts;
  while (page) {
    contexts.push(...nodes(page).map(toContext));
    if (!page.pageInfo.hasNextPage) break;
    const data: { node: { statusCheckRollup: { contexts: Paged<ContextNode> } | null } | null } = await graphql(MORE_CONTEXTS, { id: node.id, after: page.pageInfo.endCursor });
    page = data.node?.statusCheckRollup?.contexts;
  }
  return { oid: node.oid, committedAt: node.committedDate, contexts };
}

const PRS_PER_QUERY = 10;

async function loadPrDetails(prs: readonly RawPr[]): Promise<void> {
  const byId = new Map<string, RawPr[]>();
  for (const pr of prs) byId.set(pr.id, [...(byId.get(pr.id) ?? []), pr]);
  const ids = [...byId.keys()];
  const chunks = Array.from({ length: Math.ceil(ids.length / PRS_PER_QUERY) }, (_, i) => ids.slice(i * PRS_PER_QUERY, (i + 1) * PRS_PER_QUERY));
  await Promise.all(
    chunks.map(async (chunk) => {
      const data = await graphql<{ nodes: (PrDetailNode | null)[] }>(PR_DETAILS, { ids: chunk });
      for (const node of data.nodes) {
        if (!node) continue;
        const commits = await Promise.all(nodes(node.commits).map((c) => toCommit(c.commit)));
        const reviews = nodes(node.reviews).map((r): RawReview => ({ state: r.state, author: r.author?.login ?? "", trusted: isTrusted(r.authorAssociation), submittedAt: r.submittedAt, commit: r.commit?.oid ?? null }));
        const files = nodes(node.files).map(({ changeType, ...f }) => ({ ...f, change: changeType }));
        const readyAt = nodes(node.timelineItems)[0]?.createdAt ?? null;
        for (const pr of byId.get(node.id) ?? []) Object.assign(pr, { commits, reviews, readyAt, body: node.body, additions: node.additions, deletions: node.deletions, changedFiles: node.changedFiles, files } satisfies Partial<RawPr>);
      }
    }),
  );
}

/** Courtside writes the reason just before it sets the label. */
const REASON_BEFORE_LABEL_MS = 2 * 60_000;

async function loadBlockedReason(issue: RawIssue): Promise<void> {
  const data = await graphql<{ repository: { issue: { comments: Connection<{ body: string; authorAssociation: string; createdAt: string }> } | null } | null }>(COMMENTS, { ...split(issue.repo), number: issue.number });
  // Someone may block a task again by hand. The reason of the last time would then be wrong.
  const blockedAt = Math.max(0, ...issue.labelEvents.filter((e) => e.type === "added" && e.label === label("blocked")).map((e) => Date.parse(e.at)));
  const comment = nodes(data.repository?.issue?.comments).filter((c) => isTrusted(c.authorAssociation) && c.body.startsWith(BLOCKED_MARK) && Date.parse(c.createdAt) >= blockedAt - REASON_BEFORE_LABEL_MS).at(-1);
  issue.blockedReason = comment ? comment.body.slice(BLOCKED_MARK.length).trim().replace(/^\*\*Blocked:\*\*\s*/, "") : null;
}

async function addDetails(issues: readonly RawIssue[]): Promise<void> {
  const open = issues.filter((i) => i.state === "OPEN");
  await Promise.all([
    loadPrDetails(open.flatMap((i) => i.prs.filter((p) => p.state === "OPEN"))),
    ...open.filter((i) => i.labels.includes(label("blocked"))).map(loadBlockedReason),
  ]);
}

// ---- Reads ----

export async function fetchRepo(repo: string, closedSince: Date): Promise<RawIssue[]> {
  const [open, closed] = await Promise.all([allIssues(OPEN_ISSUES, repo, {}), allIssues(CLOSED_ISSUES, repo, { since: closedSince.toISOString() })]);
  const issues = [...open, ...closed.filter((i) => i.closedAt !== null && Date.parse(i.closedAt) >= closedSince.getTime())];
  await addDetails(issues);
  return issues;
}

/** Open pull requests, except the ones a task already shows. */
export async function fetchPulls(repo: string, tasks: readonly RawIssue[]): Promise<RawPr[]> {
  const data = await graphql<{ repository: { pullRequests: Connection<PrNode> } | null }>(OPEN_PULLS, split(repo));
  const known = new Set(tasks.flatMap((i) => i.prs.map((p) => p.id)));
  const pulls = nodes(data.repository?.pullRequests).filter((p) => !known.has(p.id)).map(toPr);
  await loadPrDetails(pulls);
  return pulls;
}

export async function fetchIssue(ref: Ref): Promise<RawIssue> {
  const notFound = new CourtsideError("error.issue_not_found", { ref: `${ref.repo}#${ref.number}` });
  const data = await graphql<{ repository: { issue: IssueNode | null } | null }>(ONE_ISSUE, { ...split(ref.repo), number: ref.number }).catch((error: unknown) => {
    throw error instanceof CourtsideError && error.detail.code === "error.not_found" ? notFound : error;
  });
  if (!data.repository?.issue) throw notFound;
  const issue = toIssue(data.repository.issue);
  await addDetails([issue]);
  return issue;
}

/** State of an issue that is only known as a dependency. It may live in a repo outside the config. */
export async function fetchDependency(ref: Ref): Promise<DependencyState> {
  try {
    const data = await graphql<{ repository: { issue: IssueNode | null } | null }>(ONE_ISSUE, { ...split(ref.repo), number: ref.number });
    if (!data.repository?.issue) return "unknown";
    const issue = toIssue(data.repository.issue);
    if (issue.state !== "CLOSED" || issue.stateReason !== "COMPLETED") return "open";
    return issue.closedBy && issue.closedBy.baseRef !== issue.closedBy.defaultBranch ? "not_on_default_branch" : "done";
  } catch {
    return "unknown";
  }
}

export async function repoAccess(repo: string): Promise<{ canWrite: boolean; hasIssues: boolean }> {
  const data = await rest<{ permissions?: { push?: boolean }; has_issues: boolean }>("GET", `repos/${repo}`);
  return { canWrite: data.permissions?.push === true, hasIssues: data.has_issues };
}

export async function missingLabels(repo: string): Promise<typeof LABEL_DEFINITIONS> {
  const existing: { name: string }[] = [];
  for (let page = 1; ; page += 1) {
    const batch = await rest<{ name: string }[]>("GET", `repos/${repo}/labels?per_page=100&page=${page}`);
    existing.push(...batch);
    if (batch.length < 100) break;
  }
  const names = new Set(existing.map((l) => l.name.toLowerCase()));
  return LABEL_DEFINITIONS.filter((l) => !names.has(l.name));
}

// ---- Writes ----

export async function createLabel(repo: string, definition: (typeof LABEL_DEFINITIONS)[number]): Promise<void> {
  await rest("POST", `repos/${repo}/labels`, definition);
}

export async function createIssue(repo: string, input: { title: string; body: string; size: Size; priority: Priority }): Promise<{ number: number; url: string }> {
  const labels = [label("backlog"), label(input.size), label(input.priority)];
  const issue = await rest<{ number: number; html_url: string }>("POST", `repos/${repo}/issues`, { title: input.title, body: input.body, labels });
  return { number: issue.number, url: issue.html_url };
}

/** A label that is already gone is what we want: someone else changed the task at the same time. */
async function removeLabel(path: string): Promise<void> {
  try {
    await rest("DELETE", path);
  } catch (error) {
    if (!(error instanceof CourtsideError && error.detail.code === "error.not_found")) throw error;
  }
}

/** Adds the new label before it removes the old ones, so the issue never loses its place. */
export async function swapLabel(ref: Ref, current: readonly string[], family: readonly (StatusLabel | Priority)[], next: StatusLabel | Priority): Promise<void> {
  const path = `repos/${ref.repo}/issues/${ref.number}/labels`;
  if (!current.includes(label(next))) await rest("POST", path, { labels: [label(next)] });
  for (const old of family) {
    if (old !== next && current.includes(label(old))) await removeLabel(`${path}/${encodeURIComponent(label(old))}`);
  }
}

export async function comment(ref: Ref, body: string): Promise<void> {
  await rest("POST", `repos/${ref.repo}/issues/${ref.number}/comments`, { body });
}

export async function setReviewStatus(repo: string, sha: string, result: "pass" | "changes", note: string): Promise<void> {
  const characters = [...note.replace(/\s+/g, " ").trim()];
  // GitHub allows 140 characters here; the full note goes into a comment.
  const description = characters.length > 140 ? `${characters.slice(0, 139).join("")}…` : characters.join("");
  await rest("POST", `repos/${repo}/statuses/${sha}`, { state: result === "pass" ? "success" : "failure", context: REVIEW_CONTEXT, description });
}

/** Commits of a PR that already carry a review result, for `sync`. */
export async function hasReviewStatus(repo: string, sha: string): Promise<boolean> {
  const statuses = await rest<{ statuses: { context: string }[] }>("GET", `repos/${repo}/commits/${sha}/status?per_page=100`);
  return statuses.statuses.some((s) => s.context === REVIEW_CONTEXT);
}

export const inConfig = (repo: string, projects: readonly { repo: string }[]): boolean => projects.some((p) => sameRepo(p.repo, repo));
