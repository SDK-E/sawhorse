import { useAsk, VisitContext } from "@sdk-e/sawhorse-screens/live";
import { useContext } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";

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
