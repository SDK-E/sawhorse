import { channel } from "node:diagnostics_channel";
import { SawhorseError } from "@sdk-e/sawhorse-core";

/** What PostgreSQL and Node say when the database isn't there, refuses the connection or doesn't know the user. */
const UNREACHABLE = new Set(["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "3D000", "28P01", "28000"]);

/** The line to print for an error that whoever runs the program can repair. Undefined for a mistake in the code: that is printed with its stack. */
export function repairOf(error: unknown): string | undefined {
  if (SawhorseError.is(error)) return error.message;
  const { code = "", message = "" } = error as Error & { code?: string };
  if (code.startsWith("ERR_PARSE") || message.startsWith("Sawhorse needs ")) return message;
  if (!UNREACHABLE.has(code)) return undefined;
  return `The database doesn't let us in: ${message || code}. DATABASE_URL says where it is.`;
}
const errors = channel("sawhorse:error");
/** An error that wasn't thrown for the visitor to read. It is logged, and the visitor gets this sentence and no details. */
export function unexpected(error: unknown, where: string): SawhorseError {
  console.error(`${where}:`, error);
  errors.publish({ error, where });
  const words = "Something went wrong here. It is written down. Please try again later.";
  return new SawhorseError("unexpected", words);
}

/** A call that broke while one builds. It stands in the terminal with the line of code, as it does live, but the call says what it was. */
export function brokeInDev(error: unknown, { id, name }: { id: string; name: string }): string {
  unexpected(error, `${name}, call ${id}`);
  return error instanceof Error ? error.message : String(error);
}
