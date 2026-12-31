import { useEffect, useState, type ReactNode } from "react";
import { Section } from "../layout.tsx";
import { ask, type Call } from "../live/client.ts";
import { Thing, type Found } from "../live/window.tsx";
import { ThemeProvider } from "../provider.tsx";
import { Calls } from "./calls.tsx";
import { look } from "./look.ts";

interface Overview {
  name: string;
  /** What is missing, each with its repair. */
  notes: string[];
  trouble?: string;
  mails?: string[];
  pages?: string[];
  things: Found[];
  calls: Call[];
}

/** What goes in each folder, in the order one usually needs them. */
const FOLDERS = [
  ["model", "models", "What your project remembers: a table, its rights and its history.", "idea"],
  ["action", "actions", "What a page, another program or an agent can do.", "add-idea"],
  ["page", "pages", "What people see. The path of the file is the address.", "index"],
  ["agent", "agents", "Who thinks and uses tools.", "helper"],
  ["tool", "tools", "What only an agent can do.", "find-book"],
  ["job", "jobs", "What happens at a time, such as each night.", "nightly"],
  ["listener", "listeners", "What happens after a record changed.", "tell-owner"],
  ["workflow", "workflows", "What takes days and waits for people.", "welcome"],
  ["webhook", "webhooks", "Where other companies tell you something.", "payment"],
] as const;
type Kind = (typeof FOLDERS)[number];

/** Looks again each second while somebody looks. */
function useOverview(): Overview | undefined {
  const [seen, setSeen] = useState<Overview>();
  useEffect(() => {
    const load = () => void ask<Overview>("/_dev/all").then(setSeen, () => {});
    load();
    const timer = setInterval(() => document.hidden || load(), 1000);
    return () => clearInterval(timer);
  }, []);
  return seen;
}

const read = (): string => decodeURIComponent(location.hash.slice(1));
/** What is open stands behind the `#`, so that a reload keeps it. */
function usePlace(): string {
  const [place, setPlace] = useState(read);
  useEffect(() => {
    const again = () => setPlace(read());
    addEventListener("hashchange", again);
    return () => removeEventListener("hashchange", again);
  }, []);
  return place;
}
const to = (place: string, here: string) => ({
  href: `#${place}`,
  "aria-current": place === here ? ("page" as const) : undefined,
});

/** What the project is made of and all that happens in it, for whoever builds it. Never for its users. */
export function DevWindow() {
  const seen = useOverview();
  const place = usePlace();
  if (!seen) return null;
  const things = seen.things.filter(({ file, inside }) => file.startsWith("src/") && !inside);
  const thing = things.find(({ kind, name }) => `${kind}/${name}` === place);
  // The window stands in for the first page until there is one.
  if (location.pathname === "/" && seen.pages?.includes("/")) location.reload();
  const kind = FOLDERS.find(([one]) => `new/${one}` === place);
  return (
    <ThemeProvider theme={look}>
      <title>{`${seen.name}: the window`}</title>
      <div className="w">
        <nav aria-label="In this project">
          <a {...to("", place)}>{seen.name}</a>
          {FOLDERS.map((one) => (
            <Folder key={one[0]} kind={one} {...{ place, things }} pages={seen.pages ?? []} />
          ))}
        </nav>
        <div>
          {seen.trouble && (
            <Note bad>{`${seen.trouble}\n\nWhat ran before goes on until this is repaired.`}</Note>
          )}
          {thing && <Thing key={place} {...thing} />}
          {kind && <Empty kind={kind} />}
          {!thing && !kind && <Now {...seen} things={things} />}
        </div>
      </div>
    </ThemeProvider>
  );
}

const Note = ({ bad, children }: { bad?: boolean; children: ReactNode }) => (
  <p className="w-note" data-bad={bad} role={bad ? "alert" : undefined}>
    {children}
  </p>
);

/** The things of one kind, and how to begin another. */
function Folder(props: { kind: Kind; place: string; things: Found[]; pages: string[] }) {
  const { kind, place, things, pages } = props;
  const [name, folder] = kind;
  const own = things.filter((one) => one.kind === name);
  return (
    <>
      <h2>
        {folder}
        <a {...to(`new/${name}`, place)} aria-label={`A new ${name}`}>
          +
        </a>
      </h2>
      {own.map((one) => (
        <a key={one.name} {...to(`${name}/${one.name}`, place)}>
          {one.name}
        </a>
      ))}
      {name === "page" &&
        pages.map((path) => (
          <a key={path} href={path}>
            {path}
          </a>
        ))}
    </>
  );
}

/** What happens now, or in a new project how to begin. */
function Now({ name, things, calls, mails = [], notes, pages = [] }: Overview) {
  // What the framework does for itself only matters when it fails.
  const own = calls.filter(
    ({ name: of, status }) => status === "failed" || things.some((one) => one.name === of),
  );
  const isNew = things.length === 0 && !pages.includes("/");
  return (
    <>
      {mails.map((mail) => (
        <Note key={mail}>{mail}</Note>
      ))}
      {isNew ? <Begin name={name} /> : <Calls calls={own} />}
      {notes.length > 0 && !isNew && (
        <Section title="Before it goes live">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </Section>
      )}
    </>
  );
}

const Begin = ({ name }: { name: string }) => (
  <>
    <h1>{name} is running</h1>
    <p>Put a file in its folder and save. It works at once, and it shows up here.</p>
    {FOLDERS.slice(0, 4).map((kind) => (
      <Section key={kind[0]} title={`src/${kind[1]}`}>
        <Make kind={kind} />
      </Section>
    ))}
    <p>
      The first page takes the place of this one. To build something step by step:{" "}
      <code>pnpm sawhorse docs first-project</code>
    </p>
  </>
);

const Empty = ({ kind }: { kind: Kind }) => (
  <>
    <h1>A new {kind[0]}</h1>
    <Make kind={kind} />
    <p>
      How it is written: <code>pnpm sawhorse docs {kind[1]}</code>
    </p>
  </>
);

const Make = ({ kind: [name, , does, example] }: { kind: Kind }) => (
  <>
    <p>{does}</p>
    <pre>{`pnpm sawhorse make ${name} ${example}`}</pre>
  </>
);
