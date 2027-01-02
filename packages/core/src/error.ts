/** The general codes and what each is over HTTP. A part adds its own as `part.what_happened`. */
const statusOf = {
  invalid_input: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  limit_reached: 429,
  unexpected: 500,
  not_configured: 500,
  provider_unavailable: 503,
} as const;

/** A general code, or one of a part: `money.already_refunded`. */
export type ErrorCode = keyof typeof statusOf | `${string}.${string}`;

export interface ErrorDetails {
  /** For HTTP. Left out: worked out from a general code, 400 for a part's own. */
  status?: number;
  /** Anything that helps to repair it. It is sent to whoever asked, so never a secret. */
  details?: unknown;
  cause?: unknown;
}

/** What every part throws: a `code`, and how to repair it. */
export class SawhorseError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, { status, details, cause }: ErrorDetails = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "SawhorseError";
    this.code = code;
    this.status = status ?? (code in statusOf ? statusOf[code as keyof typeof statusOf] : 400);
    this.details = details;
  }

  /** Whether something caught is one of these, with this code when you name one. Also across two copies of the package. */
  static is(caught: unknown, code?: ErrorCode): caught is SawhorseError {
    return (
      caught instanceof Error &&
      caught.name === "SawhorseError" &&
      (code === undefined || (caught as SawhorseError).code === code)
    );
  }

  toJSON(): { code: ErrorCode; message: string; details?: unknown } {
    return {
      code: this.code,
      message: this.message,
      ...(this.details !== undefined && { details: this.details }),
    };
  }

  /** `{ error: { code, message } }` with its status. `say` puts it into the language of whoever asked. */
  toResponse(say: Say = (text) => text): Response {
    return Response.json(
      { error: { ...this.toJSON(), ...saidBy(say, this.message, this.details) } },
      { status: this.status },
    );
  }
}

/** Gives a sentence in the language of whoever asked. */
export type Say = (text: string) => string;
/** One thing that a schema refuses. */
export type Issue = { readonly message: string; readonly path?: unknown };
/** With the name of the field in front, so that a model that filled it in knows which. */
export const inWords = (issues: readonly Issue[]): string =>
  issues
    .map(({ path, message }) => {
      const said = /[.!?]$/.test(message) ? message : `${message}.`;
      return Array.isArray(path) && path.length > 0 ? `${path.join(".")}: ${said}` : said;
    })
    .join(" ");

const isIssues = (details: unknown): details is readonly Issue[] =>
  Array.isArray(details) && details.every((one) => typeof one?.message === "string");

/** What went wrong in other words: what a schema refused one by one, and all else as a whole. */
export function saidBy(say: Say, message: string, details?: unknown) {
  if (!isIssues(details)) return { message: say(message) };
  const theirs = details.map((one) => ({ ...one, message: say(one.message) }));
  const [before, after] = message.split(inWords(details));
  const isMade = details.length > 0 && after === "";
  return { message: isMade ? before + inWords(theirs) : say(message), details: theirs };
}
