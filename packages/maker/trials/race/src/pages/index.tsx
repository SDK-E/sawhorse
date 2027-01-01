import { Button, Page, useAction, useList } from "sawhorse/react";
import { begin, typed } from "../actions/race.ts";
import { runner } from "../models/race.ts";

/** Changes for everybody who looks on, without signing in. */
export default function Race() {
  const { rows } = useList(runner);
  const start = useAction(begin);
  const type = useAction(typed);
  return (
    <Page title="Race">
      <Button onPress={() => void start.run()}>Begin</Button>
      <Button href="/map">Where there is water</Button>
      {rows.map((one) => (
        <p key={one.id}>
          {one.name} {one.typed}{" "}
          <Button onPress={() => void type.run({ runner: one.id, typed: one.typed + 1 })}>+</Button>
        </p>
      ))}
    </Page>
  );
}
