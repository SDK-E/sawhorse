import { useEffect, useId, useState, type KeyboardEvent } from "react";
import {
  ask,
  Button,
  Column,
  Row,
  StatusText,
  TextField,
  useLanguage,
  useSay,
  type FieldKind,
  type FieldProps,
} from "sawhorse/react";
import type { Around, Position } from "./distance.ts";
import type { Place } from "./draw.ts";
import { Ground, settingsOf } from "./ground.tsx";
export { distance, type Around, type Position } from "./distance.ts";
export type { Place } from "./draw.ts";

/** What lies on a map, and what it shows first. */
export interface PlacesMapProps {
  /** Those that would lie on each other are shown as one, with their number. Thousands are fine. */
  places: readonly Place[];
  /** What is shown first: a place, and how far around it in kilometres. Left out: all places. */
  view?: Around;
  /** Hears what part of the map is looked at, as `where: { at: view }` takes it. */
  onMove?: (view: Around) => void;
  /** In pixels. Left out: 380. */
  height?: number;
}
/** A map with pins. Pressing one tells what it is, and leads to its page. */
export const PlacesMap = (props: PlacesMapProps) => <Ground {...props} />;

interface Found {
  name: string;
  at: Position;
}
/** What is called so, asked when somebody wants to know: no service is asked for every letter. */
function useFound() {
  const say = useSay();
  const language = useLanguage();
  const [found, setFound] = useState<readonly Found[]>([]);
  const [trouble, setTrouble] = useState("");
  const look = async (words: string) => {
    setTrouble("");
    try {
      const query = new URLSearchParams({ words, language });
      const all = (await ask(`/api/maps/find?${query}`)) as Found[];
      setFound(all);
      if (all.length === 0) setTrouble(say("Nothing is called so. Press on the map instead."));
    } catch (error) {
      setTrouble((error as Error).message);
    }
  };
  return { found, trouble, look, forget: () => setFound([]) };
}
/** Looks for a place by its name, in a form. */
function Search({ onFound }: { onFound: (at: Position) => void }) {
  const say = useSay();
  const [words, setWords] = useState("");
  const { found, trouble, look, forget } = useFound();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault(); // it would send the form
    void look(words);
  };
  const take = ({ name, at }: Found) => {
    setWords(name);
    forget();
    onFound(at);
  };
  return (
    <div onKeyDown={onKeyDown}>
      <Column>
        <TextField label={say("Address or name")} value={words} onChange={setWords} />
        <Row>
          <Button variant="ghost" onPress={() => look(words)} status={trouble}>
            {say("Search")}
          </Button>
        </Row>
        {found.length > 0 && (
          <ul className="m-found">
            {found.map((one) => (
              <li key={one.name}>
                <button type="button" onClick={() => take(one)}>
                  {one.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Column>
    </div>
  );
}

/** A place is looked for, or pressed on the map. */
function PositionField({ field, value, error, onChange }: FieldProps) {
  const say = useSay();
  const language = useLanguage();
  const id = useId();
  const [finds, setFinds] = useState(false);
  useEffect(() => {
    settingsOf(language).then(
      (said) => setFinds(said.finds),
      () => {},
    );
  }, [language]);
  const at = value as Position | null | undefined;
  return (
    <div className="s-field" role="group" aria-labelledby={id} data-invalid={Boolean(error)}>
      <span id={id} className="react-aria-Label">
        {field.label}
      </span>
      <Column>
        {finds && <Search onFound={onChange} />}
        <Ground height={280} places={at ? [{ at, title: field.label }] : []} onPick={onChange} />
        {at && field.optional && (
          <Row>
            <Button variant="ghost" onPress={() => onChange(undefined)}>
              {say("Take the place away")}
            </Button>
          </Row>
        )}
        {!at && !error && <StatusText status={{ text: say("Press on the map where it is.") }} />}
        {error && <StatusText status={{ text: error, urgent: true }} />}
      </Column>
    </div>
  );
}

const degrees = (number: number): string => number.toFixed(5);
/** In a table: the two numbers, and the place on a map anybody can open. */
function Shown({ value }: { value: unknown }) {
  if (!value) return null;
  const { latitude, longitude } = value as Position;
  const [at, along] = [degrees(latitude), degrees(longitude)];
  return (
    <a
      href={`https://www.openstreetmap.org/?mlat=${at}&mlon=${along}#map=17/${at}/${along}`}
      target="_blank"
      rel="noreferrer"
    >
      {at}, {along}
    </a>
  );
}

export const fields: Record<string, FieldKind> = {
  position: { form: PositionField, show: Shown },
};
