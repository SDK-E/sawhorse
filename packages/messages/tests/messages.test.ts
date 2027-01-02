import { asProject, SawhorseError } from "@sdk-e/sawhorse-core";
import { afterEach, expect, test } from "vitest";
import { notify, smtp } from "../src/index.ts";
import { choice } from "../src/models.ts";
import { build, mailServer, some, until, type House } from "./house.ts";

/** The time on a clock in UTC, so many minutes from now. */
const at = (minutes: number): string =>
  new Date(Date.now() + minutes * 60_000).toISOString().slice(11, 16);
let house: House;
afterEach(() => house?.close());
const page = async (path: string, method = "GET") => {
  const said = await house.messages.handler(
    new Request(`https://tools.example/api/messages/${path}`, { method }),
  );
  return said.text();
};

test("a person finds it in the inbox and gets one mail; nobody else sees it", async () => {
  house = await build();
  await house.run("ben", () =>
    notify("ana", {
      title: "Your drill is late",
      text: "Bring it <back>",
      url: "/loans/12",
      kind: "late",
    }),
  );
  const [mail] = await some(() => house.mails);
  expect(mail).toMatchObject({ to: "ana@example.test", subject: "Your drill is late" });
  expect(mail!.text).toContain("Open: https://tools.example/loans/12");
  expect(mail!.html).toContain("Bring it &lt;back&gt;");
  expect(await house.inbox("ana")).toMatchObject([{ title: "Your drill is late", read: false }]);
  expect(await house.inbox("ben")).toEqual([]);
  await house.press("ben", "read-notifications");
  expect((await house.inbox("ana"))[0].read).toBe(false);
  await house.press("ana", "read-notifications");
  expect((await house.inbox("ana"))[0].read).toBe(true);
});

test("what fails tells nobody", async () => {
  house = await build();
  await house.run("ben", async () => {
    await notify("ana", { title: "Never" });
    throw new SawhorseError("conflict", "no");
  });
  await house.run("ben", () => notify("ana", { title: "This one" }));
  await house.run("ben", () => notify(null, { title: "To nobody" }));
  await until(() => house.mails.length > 0);
  expect(house.mails.map((one) => one.subject)).toEqual(["This one"]);
  expect(await house.inbox("ana")).toHaveLength(1);
});

test("a role, an address without an account, and a newer one about the same", async () => {
  house = await build();
  await house.run(null, async () => {
    await notify({ role: "keeper" }, { title: "To keepers" });
    await notify({ email: "New@Example.test" }, { title: "Welcome" });
  });
  await until(() => house.mails.length === 2);
  expect(house.mails.map((one) => one.to).toSorted()).toEqual([
    "ana@example.test",
    "new@example.test",
  ]);
  for (const title of ["Two days late", "Three days late"])
    await house.run(null, () => notify("ben", { title, about: "loan-1", channels: [] }));
  await until(async () => (await house.inbox("ben"))[0]?.title === "Three days late");
  expect(await house.inbox("ben")).toHaveLength(1);
  expect(house.mails).toHaveLength(2);
});

test("choices: off by kind, by the link in a mail, and what must be known anyway", async () => {
  house = await build();
  const tell = (title: string, more = {}) =>
    house.run(null, () => notify("ana", { title, kind: "news", ...more }));
  await tell("first");
  const [mail] = await some(() => house.mails);
  const stop = mail!.headers!["List-Unsubscribe"]!.slice(1, -1).split("/api/messages/")[1]!;
  expect(await page(stop)).toContain("No more mails like this");
  await tell("second");
  await until(() => house.mails.length === 2); // looking at the page stopped nothing
  await page(stop, "POST");
  await until(
    async () => (await house.machine.read({ who: "ana" }, () => choice.list())).length > 0,
  );
  await tell("third");
  const by = { sender: "Tool library", replyTo: "loan-12@in.example" };
  await tell("fourth", { required: true, ...by });
  await until(() => house.mails.length === 3);
  expect(house.mails[2]).toMatchObject({
    subject: "fourth",
    sender: by.sender,
    headers: { "Reply-To": by.replyTo },
  });
  expect(house.mails[2]!.headers).not.toHaveProperty("List-Unsubscribe");
  expect(await house.inbox("ana")).toHaveLength(4);
});

test("what a person chose stays when they choose something else", async () => {
  house = await build();
  const chosen = () => house.machine.read({ who: "ana" }, () => choice.list());
  const { output } = await house.press("ana", "choose-notifications", { off: ["news"] });
  expect(output).toBeNull();
  await house.press("ana", "choose-notifications", { quietFrom: "22:00", quietTo: "07:00" });
  expect(await chosen()).toMatchObject([{ off: ["news"], quietFrom: "22:00" }]);
});

test("quiet hours: it waits, unless it is urgent", async () => {
  house = await build();
  const said = await house.press("ana", "choose-notifications", {
    quietFrom: at(-5),
    quietTo: at(60),
  });
  expect(said.status).toBe("done");
  await house.run(null, () => notify("ana", { title: "Later" }));
  await house.run(null, () => notify("ana", { title: "Now", urgent: true }));
  await until(() => house.mails.length > 0);
  await until(
    async () =>
      (
        await house.machine.rows(
          "select 1 from sawhorse.call where name = 'deliver-notification' and status = 'waiting' or name = 'deliver-notification' and due > now() + interval '50 minutes'",
        )
      ).length > 0,
  );
  expect(house.mails.map((one) => one.subject)).toEqual(["Now"]);
});

test("what waits for a yes is told, and answered on the page of the mail", async () => {
  house = await build();
  const asked = await house.run("ben", async (input, context) =>
    (await context.approval("sellTheDrill", { price: 40 }, "keeper")) ? "sold" : "kept",
  );
  expect(asked.status).toBe("waiting");
  const [mail] = await some(() => house.mails);
  expect(mail).toMatchObject({ to: "ana@example.test", subject: "Needs your yes: Sell the drill" });
  expect(mail!.text).toContain("Price: 40");
  const id = mail!.text.split("/api/messages/")[1]!.trim();
  expect(await page(id)).toContain("Approve");
  expect((await house.machine.get(asked.id))!.status).toBe("waiting");
  // Without sign-in the machine doesn't know Ana as a keeper, so she may not answer.
  expect(await page(`${id}/yes`, "POST")).toContain("isn't waiting for you");
});

test("one's own question: yes from the mail lets it go on, a second press does nothing", async () => {
  house = await build();
  const begun = house.run("ben", async (_, context) =>
    (await context.approval("goOn")) ? "went" : "stayed",
  );
  const asked = await begun;
  const [mail] = await some(() => house.mails);
  const id = mail!.text.split("/api/messages/")[1]!.trim();
  expect(await page(`${id}/yes`, "POST")).toContain("Approve ✓");
  expect(await page(`${id}/no`, "POST")).toContain("isn't waiting for you");
  await until(async () => (await house.machine.get(asked.id))!.output === "went");
  expect(await page("nothing-here1")).toContain("isn't waiting for you");
});

test("one way fails: the next is taken; the only way fails: it is tried again with the same key", async () => {
  let fails = 2;
  const ids: string[] = [];
  house = await build({
    mail: async (mail) => {
      ids.push(mail.headers!["Message-ID"]!);
      if (fails-- > 0) throw new Error("The mail server is away.");
    },
  });
  await house.run(null, () => notify("ana", { title: "At last" }));
  await until(() => ids.length === 3, 10_000);
  expect(new Set(ids).size).toBe(1);
}, 15_000);

test("a real mail goes over SMTP with its keys", async () => {
  const server = await mailServer();
  const post = smtp(server.url);
  house = await build({ mail: (mail) => post({ ...mail, from: "Tools <tools@example.test>" }) });
  await house.run(null, () =>
    notify("ana", { title: "Über\r\nBcc: evil@example.test", text: "Hello" }),
  );
  const [got] = await some(() => server.got);
  expect(got).toMatch(/Message-ID: <[\w-]+@tools\.example>/i);
  expect(got).toContain("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  expect(got!.split("\r\n\r\n")[0]).not.toMatch(/^Bcc:/m);
  server.close();
  // Without an address it says so, and no mail is lost in silence.
  const mail = { to: "ana@example.test", from: "a@example.test", subject: "Hi", text: "Hi" };
  expect([post.missing, smtp("").missing]).toEqual([
    undefined,
    expect.stringContaining("SMTP_URL"),
  ]);
  await expect(smtp("")(mail)).rejects.toThrow("got no address");
});

test("while one builds, everything is shown and nothing leaves", async () => {
  const shown: string[] = [];
  house = await build({ show: (what) => void shown.push(what) });
  await house.run(null, () => asProject(() => notify("ana", { title: "Hello" })));
  await until(() => shown.length > 0);
  expect(shown).toEqual(["mail to ana: Hello"]);
  expect(house.mails).toEqual([]);
});

test("each is told in their own language, also what the mail says itself", async () => {
  house = await build({
    languageOf: async (who) => (who === "ana" ? "fr" : "en"),
    say: (text, language) => (language === "fr" && text === "Open" ? "Ouvrir" : text),
  });
  const { run, mails, inbox } = house;
  const message = { title: "It is late", url: "/", in: { fr: { title: "Il est tard" } } };
  await run(null, () => notify("ana", message));
  await run(null, () => notify("ben", message));
  await expect.poll(() => mails.length).toBe(2);
  expect(mails.map(({ subject }) => subject).toSorted()).toEqual(["Il est tard", "It is late"]);
  expect(mails.find(({ to }) => to.startsWith("ana"))!.text).toContain("Ouvrir: https://");
  expect((await inbox("ana"))[0].title).toBe("Il est tard");
});

test("somebody without an account is told in the language that was given, else in the usual one", async () => {
  house = await build({
    languageOf: async () => undefined,
    say: (text, language) => (language === "fr" && text === "Open" ? "Ouvrir" : text),
  });
  const { run, mails } = house;
  const message = { title: "Sign it", url: "/", in: { fr: { title: "À signer" } } };
  await run(null, () => notify({ email: "zoe@example.test", language: "fr" }, message));
  await run(null, () => notify({ email: "max@example.test" }, message));
  await expect.poll(() => mails.length).toBe(2);
  const textOf = (who: string) => mails.find(({ to }) => to.startsWith(who))!.text;
  expect(textOf("zoe")).toMatch(/^À signer[^]*Ouvrir: https:/);
  expect(textOf("max")).toMatch(/^Sign it[^]*Open: https:/);
});
