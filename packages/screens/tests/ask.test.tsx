import { ask, useAsk, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext } from "react";
import { renderToString } from "react-dom/server";
import { expect, test, vi } from "vitest";

const Person = ({ id }: { id?: string }) => <p>{String(useAsk(id ? `/api/person/${id}` : ""))}</p>;

test("an empty address asks for nothing", () => {
  const asked: string[] = [];
  const known = (address: string) => (asked.push(address), "Ann");
  function Page() {
    return (
      <VisitContext value={{ ...useContext(VisitContext), known }}>
        <Person />
        <Person id="1" />
      </VisitContext>
    );
  }
  expect(renderToString(<Page />)).toBe("<p>undefined</p><p>Ann</p>");
  expect(asked).toEqual(["/api/person/1"]);
});

const at = (ms: number) => encodeURIComponent(new Date(ms).toISOString());
test("a page that asks with the time it is drawn at comes to an end, and is told why", async () => {
  const fetched = vi.fn(async () => Response.json([]));
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("document", { documentElement: { lang: "en" } });
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  let answers = 0;
  const week = 7 * 86_400_000;
  for (let i = 0; i < 50; i++) {
    void ask(`/api/models/trip?from=${at(i)}`).then(() => answers++);
    // Turning the weeks of a calendar fast, or many parts that ask the same, is no such thing.
    void ask(`/api/models/week?from=${at(i * week)}`);
    void ask(`/api/models/day?from=${at(week)}`);
  }
  await vi.waitFor(() => expect(answers).toBe(19));
  expect(fetched).toHaveBeenCalledTimes(19 + 50 + 1);
  expect(said).toHaveBeenCalledTimes(1);
  expect(said.mock.calls[0]![0]).toContain("Take useNow() or useToday()");
  vi.unstubAllGlobals();
});
