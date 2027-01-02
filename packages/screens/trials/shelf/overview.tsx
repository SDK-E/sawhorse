import { Column, Heading, Page, Row, Select, Text, ThemeProvider } from "@sdk-e/sawhorse-screens";
import { useState } from "react";
import { sayIn } from "./say.ts";
import { samples } from "./samples.tsx";
import { theme } from "./theme/theme.ts";

const css = `
.look{margin:0 calc(-1*var(--s-margin));padding:10px var(--s-margin);background:var(--s-background);border-block:1px solid var(--s-border)}
.look .react-aria-Label{position:absolute;clip-path:inset(50%)}
.look .s-segments>*{min-height:36px;padding:5px 13px}
.screens{display:grid;gap:24px;align-items:start}
.screens{min-width:0}
.screens>nav{display:flex;gap:4px 18px;overflow:auto hidden;scrollbar-width:none;margin:0 calc(-1*var(--s-margin));padding:0 var(--s-margin)}
.screens button{flex:none;min-height:44px;color:var(--s-muted)}
.screens [aria-pressed=true]{color:var(--s-text-color);font-weight:var(--s-strong)}
.screens iframe{width:100%;height:760px;box-sizing:border-box;border:1px solid var(--s-outline);border-radius:14px;background:var(--s-background)}
.screens iframe+iframe{display:none}
.parts{display:grid;gap:56px 64px;align-items:start}
.parts>div{min-width:0}
.parts>div>p{margin-bottom:14px;padding-top:12px;border-top:1.5px solid var(--s-text-color)}
@media(min-width:1000px){
.look{position:sticky;z-index:4;top:0}
.screens>nav{flex-wrap:wrap}
.screens>div{display:grid;grid-template-columns:390px minmax(0,1fr);gap:22px}
.screens iframe+iframe{display:block}
.parts{grid-template-columns:repeat(2,minmax(0,1fr))}
}`;

const screens = {
  page: "One thing",
  list: "A list",
  form: "A form",
  talk: "A talk",
  board: "A board",
  week: "A week",
  split: "A list and its detail",
  sheet: "Something opens",
  serious: "Something serious",
  undo: "Taken back",
  "list-choosing": "Choosing several",
  "list-empty": "Nothing yet",
  "list-waits": "It loads",
  "list-refused": "Not for you",
  "list-offline": "No network",
};

/** Each sample with the names one writes. With a star: an example to copy, not in the package. */
const groups: Record<string, Record<string, string>> = {
  "Words and numbers": {
    "heading/display": "Heading",
    "text/sizes": "Text",
    stat: "Stat*",
    rolling: "RollingValue*",
    why: "InfoPopover*",
  },
  "What one presses": {
    "button/states": "Button",
    confirm: "ConfirmButtons",
    menu: "Menu",
    sheet: "Sheet",
    hold: "HoldButton*",
  },
  "What one looks at": {
    list: "List",
    table: "Table",
    facts: "DescriptionList",
    card: "Card",
    document: "DocumentView*",
    people: "Avatar*",
    image: "Image*",
    empty: "EmptyState",
    banner: "Banner",
  },
  "How far it is": {
    bars: "BarChart*",
    shares: "Shares*",
    steps: "Stepper*",
    progress: "SegmentedProgress*",
    timeline: "TimelineSlider*",
    "diff/text": "TextDiff*",
    "diff/rows": "DiffView*",
  },
  "What one fills in": {
    "field/wrong": "TextField, with a mistake",
    "field/long": "TextField, long",
    "field/number": "NumberField",
    "select/short": "Select, short",
    "select/dark": "DarkModePicker",
    "select/many": "Select, several",
    "select/long": "Select, with a search",
    checkbox: "Checkbox",
    dates: "DatePicker, DateRangePicker*",
    time: "TimeField*",
    files: "FileUpload*",
    tiles: "TileSelect*",
  },
  "Talking, with people and with an AI": {
    message: "ChatMessage",
    "agent/works": "AgentActivity, at work",
    "agent/asks": "AgentActivity, asks first",
    "agent/made": "AiContent*",
    permission: "PermissionCard*",
  },
};

const looks = {
  look: { chosen: "Our look", plain: "Plain look" },
  light: { light: "Light", dark: "Dark" },
  language: { en: "English", ar: "Arabic" },
};
type Looks = Record<keyof typeof looks, string>;

function Screens({ query }: { query: string }) {
  const [open, setOpen] = useState("page");
  const address = `browser.html?screen=${open}${query}`;
  return (
    <section className="screens" aria-label="Screens">
      <nav>
        {Object.entries(screens).map(([id, name]) => (
          <button key={id} type="button" aria-pressed={id === open} onClick={() => setOpen(id)}>
            {name}
          </button>
        ))}
      </nav>
      <div key={address}>
        <iframe title="On a phone" src={address} />
        <iframe title="On a computer" src={address} />
      </div>
      <a href={address}>Open this screen by itself</a>
    </section>
  );
}

/** What there is, on one page, in the look one picks. */
export function Overview() {
  const [now, setNow] = useState<Looks>({
    look: "chosen",
    light: "light",
    language: "en",
  });
  const query = `${now.look === "plain" ? "&plain" : ""}${now.light === "dark" ? "&dark" : ""}&language=${now.language}`;
  const t = sayIn(now.language);
  const look = {
    ...(now.look === "chosen" && { theme }),
    dark: now.light === "dark",
  };
  return (
    <ThemeProvider {...look}>
      <style>{css}</style>
      <title>The kit of parts</title>
      <Page wide>
        <Column gap="lg">
          <Column>
            <Heading size="display">Every screen is made of these parts.</Heading>
            <Text size="large" muted>
              This is the kit: lists, forms, buttons, talks, an AI that asks first. A project takes
              the parts and gives them its look. Change the look here, and everything follows.
            </Text>
          </Column>
          <div className="look">
            <Row gap="xs">
              {Object.entries(looks).map(([name, options]) => (
                <Select
                  key={name}
                  label={name}
                  value={now[name as keyof Looks]}
                  onChange={(value: string) => setNow({ ...now, [name]: value })}
                  options={Object.entries(options).map(([value, label]) => ({ value, label }))}
                />
              ))}
            </Row>
          </div>
          <Screens query={query} />
          {Object.entries(groups).map(([title, parts]) => (
            <section key={title}>
              <Column>
                <Heading>{title}</Heading>
                <ThemeProvider {...look} locale={now.language}>
                  <div className="parts">
                    {Object.entries(parts).map(([id, name]) => (
                      <div key={id} data-part={id}>
                        <p dir="ltr">
                          <small>{name}</small>
                        </p>
                        {samples[id]?.(t)}
                      </div>
                    ))}
                  </div>
                </ThemeProvider>
              </Column>
            </section>
          ))}
          <Text size="small" muted>
            A name with a star is an example to copy into a project and change. The others come with
            the package. All that stands here is invented, and nothing is saved.
          </Text>
        </Column>
      </Page>
    </ThemeProvider>
  );
}
