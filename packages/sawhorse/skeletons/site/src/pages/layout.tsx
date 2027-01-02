import type { ReactNode } from "react";
import { ThemeProvider } from "sawhorse/react";
import { theme } from "../parts/theme.ts";
import "../parts/site.css";

/** What stands around every page. */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <header className="site">
        <a href="/">{{title}}</a>
        <nav aria-label="Pages">
          <a href="/notes">Notes</a>
          <a href="/about">About</a>
          <a href="/write">Write to us</a>
        </nav>
      </header>
      {children}
    </ThemeProvider>
  );
}
