declare module "pg/lib/utils.js" {
  /** A value of JavaScript as PostgreSQL reads it. */
  export function prepareValue(value: unknown): string | Buffer | null;
}
