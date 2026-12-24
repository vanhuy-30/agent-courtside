import { exec } from "./exec.ts";
import { CourtsideError } from "./errors.ts";

export interface RateLimit {
  remaining: number;
  limit: number;
  resetAt: string;
}

let lastRate: RateLimit | null = null;
export const rateLimit = (): RateLimit | null => lastRate;

function failure(stderr: string, fallback: string): CourtsideError {
  const text = stderr.trim();
  if (/gh auth login|not logged in|authentication token|HTTP 401|Bad credentials/i.test(text)) return new CourtsideError("error.gh_auth");
  if (/rate limit/i.test(text)) return new CourtsideError("error.rate_limit");
  if (/error connecting|dial tcp|no such host|network is unreachable|connection refused|i\/o timeout|TLS handshake|lookup .* on/i.test(text)) return new CourtsideError("error.network");
  if (/HTTP 404|Could not resolve to a/i.test(text)) return new CourtsideError("error.not_found");
  if (/HTTP 403|Resource not accessible|must have (?:push|admin)/i.test(text)) return new CourtsideError("error.forbidden");
  return new CourtsideError("error.github", { detail: text.split("\n")[0] || fallback });
}

async function gh(args: string[], input?: string): Promise<string> {
  const result = await exec("gh", args, { ...(input === undefined ? {} : { input }), env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", NO_COLOR: "1" } });
  if (result.missing) throw new CourtsideError("error.gh_missing");
  if (result.timedOut) throw new CourtsideError("error.network");
  if (result.code !== 0) {
    // A failed GraphQL call still prints its errors as JSON on stdout.
    throw failure(result.stderr || result.stdout, `gh ${args.slice(0, 2).join(" ")}`);
  }
  return result.stdout;
}

interface GraphqlResponse<T> {
  data?: T & { rateLimit?: { remaining: number; limit: number; resetAt: string } };
  errors?: { message: string; type?: string }[];
}

export async function graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = JSON.parse(await gh(["api", "graphql", "--input", "-"], JSON.stringify({ query, variables }))) as GraphqlResponse<T>;
  if (response.errors?.length) throw failure(response.errors.map((e) => `${e.type ?? ""} ${e.message}`).join("\n"), "GraphQL");
  if (!response.data) throw new CourtsideError("error.github", { detail: "empty response" });
  if (response.data.rateLimit) lastRate = response.data.rateLimit;
  return response.data;
}

export async function rest<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const args = ["api", "--method", method, path];
  if (body !== undefined) args.push("--input", "-");
  const out = await gh(args, body === undefined ? undefined : JSON.stringify(body));
  return (out.trim() ? JSON.parse(out) : undefined) as T;
}

/** The login `gh` uses, or an error that says what to run. */
export async function whoAmI(): Promise<string> {
  return (await rest<{ login: string }>("GET", "user")).login;
}
