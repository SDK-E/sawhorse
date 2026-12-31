import { AppShell, Table } from "@sdk-e/sawhorse-screens";
import { ActionForm, ask, AskError, VisitContext, words } from "@sdk-e/sawhorse-screens/live";
import { renderToString } from "react-dom/server";
import { expect, test, vi } from "vitest";

test("the parts and the server's refusals speak the language of the page", async () => {
  const french: Record<string, string> = {
    Menu: "Menu principal",
    "Due at": "À rendre le",
    Bring: "Rendre",
    Late: "En retard",
    "Sign in first.": "Connectez-vous d'abord.",
  };
  const say = (text: string) => french[text] ?? text;
  const visit = {
    path: "/",
    search: "",
    language: "fr",
    known: () => undefined,
    leads: (href: string) => href,
    say,
    over: <i>on top</i>,
  };
  const fields = [{ name: "dueAt", label: "Due at", type: "choice", options: ["late"] }];
  const page = renderToString(
    <VisitContext value={visit}>
      <AppShell name="Shop" items={[]}>
        <ActionForm action={{ name: "bring", title: "Bring", fields }} />
        <Table of={{ of: { name: "loan", fields }, rows: [{ id: 1, dueAt: "late" }] }} />
      </AppShell>
    </VisitContext>,
  );
  expect(page).toContain('aria-label="Menu principal"');
  for (const one of ["À rendre le", "Rendre</button>", "En retard</td>"])
    expect(page).toContain(one);
  expect(page.split("on top")).toHaveLength(2);
  words.say = say;
  expect(new AskError("Sign in first.", undefined).message).toBe("Connectez-vous d'abord.");
  words.say = (text) => text;
});

test("something grave asks to sign in again, and then goes through by itself", async () => {
  let isFresh = false;
  const answer = () =>
    isFresh
      ? Response.json({ closed: true })
      : Response.json({ error: { code: "sign_in.again", message: "Again" } }, { status: 403 });
  vi.stubGlobal("fetch", async () => answer());
  vi.stubGlobal("document", { documentElement: { lang: "en" } });
  await expect(ask("/api/actions/close", {})).rejects.toThrow("Again");
  words.again = async () => (isFresh = true);
  expect(await ask("/api/actions/close", {})).toEqual({ closed: true });
  vi.unstubAllGlobals();
});
