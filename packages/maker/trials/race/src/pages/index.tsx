import { Microphone, ReadAloud } from "@sdk-e/sawhorse-voice/react";
import { useState } from "react";
import { formatDate, formatDateTime, pluralize, sortBy, sumBy, timeAgo } from "sawhorse/helpers";
import { Button, Page, useAction, useAsk, useCopy, useList, useLocalStorage, useRecord } from "sawhorse/react";
import { begin, lookAt, reckon, typed } from "../actions/race.ts";
import { race, runner } from "../models/race.ts";

/** Changes for everybody who looks on, without signing in. Hours are those of whoever reads. */
export default function Race() {
  const { rows } = useList(runner);
  const last = useRecord(race, {});
  const start = useAction(begin);
  const type = useAction(typed);
  const { copied, copy } = useCopy();
  const [order, setOrder] = useLocalStorage<"name" | "-typed">("order", "-typed");
  const [said, setSaid] = useState("Nobody has said anything yet.");
  const [told, setTold] = useState<string>();
  const sum = useAction(reckon);
  const look = useAction(lookAt);
  const next = useAsk<{ day: string; free: string }>("/api/actions/next-race");
  return (
    <Page title="Race">
      <Button onPress={() => void start.run()}>Begin</Button>
      <Button href="/map">Where there is water</Button>
      <Button onPress={() => setOrder(order === "name" ? "-typed" : "name")}>Another order</Button>
      <Button onPress={() => void copy(location.href)}>{copied ? "Copied" : "Copy the address"}</Button>
      <Button onPress={() => void sum.run().then(setTold)}>Reckon with Python</Button>
      <Button onPress={() => void look.run().then(setTold)}>What a browser sees of the map</Button>
      <p>{told ?? sum.error?.message ?? look.error?.message ?? "Nobody has reckoned or looked yet."}</p>
      <Microphone onText={setSaid} />
      <ReadAloud text={said} />
      {next && (
        <p>
          The next race is on {formatDate(next.day, "full")}. Before {next.free}, if all goes well.
        </p>
      )}
      {last && (
        <p>
          {formatDateTime(last.created)}, {timeAgo(last.created)}:{" "}
          {pluralize(sumBy(rows, "typed"), "{0} letter", "{0} letters")}
        </p>
      )}
      {sortBy(rows, order).map((one) => (
        <p key={one.id}>
          {one.name} {one.typed}{" "}
          <Button onPress={() => void type.run({ runner: one.id, typed: one.typed + 1 })}>+</Button>
        </p>
      ))}
    </Page>
  );
}
