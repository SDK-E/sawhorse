import { AppShell, Table } from "@sdk-e/sawhorse-screens";
import {
  ActionForm,
  ask,
  AskError,
  secondTry,
  VisitContext,
  words,
} from "@sdk-e/sawhorse-screens/live";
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

test("what a refusal asks for is sent along, once", async () => {
  const sent: (string | null)[] = [];
  vi.stubGlobal("fetch", async (_: string, { headers }: { headers: Record<string, string> }) => {
    const proof = new Headers(headers).get("proof");
    sent.push(proof);
    if (proof === "42") return Response.json({ sent: true });
    const error = { code: "prove.it", message: "Prove it", details: { task: proof ? 1 : 42 } };
    return Response.json({ error }, { status: 428 });
  });
  vi.stubGlobal("document", { documentElement: { lang: "en" } });
  await expect(ask("/api/actions/write", {})).rejects.toThrow("Prove it");
  secondTry["prove.it"] = async (details) => ({ proof: `${(details as { task: number }).task}` });
  expect(await ask("/api/actions/write", {})).toEqual({ sent: true });
  secondTry["prove.it"] = async () => ({ proof: "wrong" });
  await expect(ask("/api/actions/write", {})).rejects.toThrow("Prove it");
  secondTry["prove.it"] = async () => undefined;
  await expect(ask("/api/actions/write", {})).rejects.toThrow("Prove it");
  expect(sent).toEqual([null, null, "42", null, "wrong", null]);
  delete secondTry["prove.it"];
  vi.unstubAllGlobals();
});
