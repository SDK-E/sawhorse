import { createContext, useContext, type ReactNode } from "react";
import { Link, useLocale } from "react-aria-components";
import { Act, type Action } from "./button.tsx";
import {
  ThemeProvider,
  useHasTheme,
  useStrings,
  useTheme,
  type ThemeProviderProps,
} from "./provider.tsx";
import { Heading } from "./text.tsx";
import { roomOf, type Gap } from "./theme.ts";
import { VisitContext } from "./visit.ts";

export interface PageProps extends Omit<ThemeProviderProps, "children"> {
  /** Left out while it is not known yet what to show. */
  children?: ReactNode;
  title?: string;
  /** What a search engine shows under the title. Not seen on the page. */
  description?: string;
  /** To where one came from. */
  back?: Action;
  /** Under the title, across the page: what it is about, and what one can do. */
  intro?: ReactNode;
  /** Beside the rest where there is room, under it where there is none. */
  aside?: ReactNode;
  /** For tables and things side by side. */
  wide?: boolean;
}

/** A page with its title. */
export function Page(props: PageProps) {
  const page = <Content {...props} />;
  return useHasTheme() && !props.theme ? page : <ThemeProvider {...props}>{page}</ThemeProvider>;
}
function Content({ title, description, back, intro, aside, wide, children }: PageProps) {
  const head = (title || intro) && (
    <Column>
      {title && <title>{title}</title>}
      {title && <Heading>{title}</Heading>}
      {intro}
    </Column>
  );
  return (
    <main className="s-page" data-wide={wide || (aside ? true : undefined)}>
      {description && <meta name="description" content={description} />}
      {back && <Back {...back} />}
      <Column gap={intro ? "lg" : "md"}>
        {head}
        <div className={aside ? "s-beside" : ""}>
          <Column>{children}</Column>
          {aside && <aside>{aside}</aside>}
        </div>
      </Column>
    </main>
  );
}
/** Instead of a page, for an address with nothing behind it, such as a record that is gone. The server answers 404. */
export function NotFound(props: Partial<PageProps>) {
  useContext(VisitContext).miss?.();
  return <Page title={useStrings().nothingHere} children={null} {...props} />;
}
const Back = ({ label, ...back }: Action) => (
  <nav className="s-back">
    <Act label={`${useLocale().direction === "rtl" ? "→" : "←"} ${label}`} {...back} />
  </nav>
);

export interface AppShellProps {
  /** As people write it. On a phone it stands above the page, because the menu is below. */
  name: string;
  /** A small picture before the name. */
  logo?: ReactNode;
  /** At most five. */
  items: readonly { label: string; href: string; count?: number }[];
  /** The address one is at. Without it: the one of the browser. */
  current?: string;
  /** Who is signed in, or how to sign in. */
  user?: ReactNode;
  children: ReactNode;
}

const InShell = createContext(false);

/** The menu around every page. Inside another one, as in a project that stands in another, it is a line above them. */
export function AppShell(props: AppShellProps) {
  if (useContext(InShell))
    return (
      <>
        <nav aria-label={props.name} className="s-banner s-row">
          <Items {...props} look="s-button s-ghost" />
        </nav>
        {props.children}
      </>
    );
  const shell = <Shell {...props} />;
  return useHasTheme() ? shell : <ThemeProvider>{shell}</ThemeProvider>;
}
function Items({ items, current, look = "" }: AppShellProps & { look?: string }) {
  const { path, leads } = useContext(VisitContext);
  return items.map(({ label, href, count = 0 }) => (
    <Link
      key={href}
      className={look}
      href={href}
      aria-current={leads(href) === leads(current ?? path) && "page"}
    >
      {label}
      {count > 0 && <small>{count > 99 ? "99+" : count}</small>}
    </Link>
  ));
}
function Shell(props: AppShellProps) {
  const { name, logo, user, children } = props;
  const { strings } = useTheme();
  return (
    <div className="s-shell">
      <a className="s-skip" href="#content">
        {strings.goToContent}
      </a>
      <b className="s-name">
        {logo}
        {name}
      </b>
      <nav aria-label={strings.menu}>
        <b className="s-name">
          {logo}
          {name}
        </b>
        <Items {...props} />
        {user && <div className="s-user">{user}</div>}
      </nav>
      <div id="content" tabIndex={-1}>
        <InShell value>{children}</InShell>
      </div>
    </div>
  );
}

export interface GapProps {
  gap?: Gap;
  children: ReactNode;
}

/** Things under each other. */
export const Column = ({ gap = "md", children }: GapProps) => (
  <div className="s-column" style={roomOf(gap)}>
    {children}
  </div>
);

/** Things beside each other. */
export const Row = ({ gap = "sm", children }: GapProps) => (
  <div className="s-row" style={roomOf(gap)}>
    {children}
  </div>
);

export interface SectionProps {
  title: string;
  action?: Action;
  children: ReactNode;
}

/** Inside a section a table needs no heading of its own. */
export const InSection = createContext(false);
/** A part of a page with its own title. */
export const Section = ({ title, action, children }: SectionProps) => (
  <section>
    <div className="s-section-head s-between">
      <Heading size="section">{title}</Heading>
      {action && <Act {...action} />}
    </div>
    <InSection value>{children}</InSection>
  </section>
);

/** One thing with a line around it. */
export const Card = ({ children }: { children: ReactNode }) => (
  <article className="s-box">{children}</article>
);
