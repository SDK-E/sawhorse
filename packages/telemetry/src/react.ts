/** Every page has this from its first script on. It says what broke and where, never what stood on the page. */
const MOST = 10;
const told = new Set<string>();

function tell(error: unknown): void {
  const { name, message, stack = "" } = error instanceof Error ? error : new Error(String(error));
  // What the server refused is no fault of the page, and what broke there it has written down itself.
  if (["AskError", "AbortError"].includes(name) || !navigator.onLine) return;
  // Chrome says the message once more before the places.
  const places = stack.replace(message, "").slice(0, 12_000);
  const broken = { name, message: message.slice(0, 2000), stack: places, path: location.pathname };
  const what = JSON.stringify(broken);
  if (told.has(what) || told.size === MOST) return;
  told.add(what);
  navigator.sendBeacon("/api/telemetry", what);
}

if (globalThis.document) {
  // Without `error` it comes from another site's script, which doesn't say what it was.
  addEventListener("error", ({ error }) => error && tell(error));
  addEventListener("unhandledrejection", ({ reason }) => tell(reason));
}
