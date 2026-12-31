import { Column, Page, ThemeProvider } from "@sdk-e/sawhorse-screens";
import { createRoot } from "react-dom/client";
import { Overview } from "./overview.tsx";
import { sayIn } from "./say.ts";
import { samples } from "./samples.tsx";
import { screens } from "./screens.tsx";
import { theme } from "./theme/theme.ts";

const asked = new URLSearchParams(location.search);
const get = (name: string, other: string): string => asked.get(name) ?? other;
const language = get("language", "en");

const t = sayIn(language);
const Screen = screens[get("screen", "")];
const part = get("part", "");

function Shelf() {
  return (
    <ThemeProvider
      {...(!asked.has("plain") && { theme })}
      dark={asked.has("dark")}
      locale={language}
    >
      {Screen ? (
        <Screen t={t} />
      ) : (
        <Page>
          <Column gap="lg">
            {Object.entries(samples)
              .filter(([name]) => name.startsWith(part))
              .map(([name, sample]) => (
                <div key={name} data-part={name}>
                  {sample(t)}
                </div>
              ))}
          </Column>
        </Page>
      )}
    </ThemeProvider>
  );
}

const Whole = asked.size > 0 ? Shelf : Overview;
void Promise.all([document.fonts.load("16px Text"), document.fonts.load("16px Wide")]).then(() =>
  createRoot(document.getElementById("page") as HTMLElement).render(<Whole />),
);
