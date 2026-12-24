import type { Message } from "../core/types.ts";

export const EXIT = { ok: 0, error: 1, usage: 2, notEligible: 3, busy: 75 } as const;

/** An expected failure: shown as a translated sentence, never as a stack trace. */
export class CourtsideError extends Error {
  readonly detail: Message;
  readonly exitCode: number;
  readonly reasons: Message[];

  constructor(code: string, params: Message["params"] = {}, exitCode: number = EXIT.error, reasons: Message[] = []) {
    super(code);
    this.name = "CourtsideError";
    this.detail = { code, params };
    this.exitCode = exitCode;
    this.reasons = reasons;
  }
}

export const toMessage = (error: unknown): Message =>
  error instanceof CourtsideError ? error.detail : { code: "error.unexpected", params: { detail: error instanceof Error ? error.message : String(error) } };
