/** What a project imports as `@sdk-e/sawhorse-money/test`, for its tests. */
interface Asks {
  ask(path: string, body?: string, headers?: Record<string, string>): Promise<Response>;
}
const FORM = { "content-type": "application/x-www-form-urlencoded" };

/** Opens the page to pay as somebody in a browser, presses "Pay" and comes back: `await pay(ana, url)`, with `ana` from `person()` and `url` from `checkout()` or `subscribe()`. What is paid stays paid once. With `pays: false` they go back without paying. */
export async function pay({ ask }: Asks, url: string, { pays = true } = {}): Promise<void> {
  const leads = async (...given: Parameters<Asks["ask"]>) =>
    (await ask(...given)).headers.get("location") ?? "";
  const page = url.startsWith("/api/money/pay/") ? await leads(url) : undefined;
  if (page === undefined)
    throw new Error(`${url} is no page to pay. Take the url that checkout() or subscribe() gave.`);
  if (/^https?:/.test(page))
    throw new Error(
      `This leads to a real company, ${new URL(page).host}. In tests leave its key out, so that the stand-in takes its place.`,
    );
  // Paid before: the link leads home.
  if (!page.includes("/api/money/at/stand-in/")) return;
  await ask(await leads(page, `pay=${pays ? "yes" : "no"}`, FORM));
}
