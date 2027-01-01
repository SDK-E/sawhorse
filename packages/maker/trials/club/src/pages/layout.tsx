import type { ReactNode } from "react";
import { AppShell, Button, ThemeProvider, useUser } from "sawhorse/react";
import { theme } from "../parts/theme.ts";

/** What stands around every page. */
export default function Layout({ children }: { children: ReactNode }) {
  const items = [
    { label: "Ideas", href: "/" },
    { label: "Suggest one", href: "/suggest" },
    { label: "Evenings", href: "/evenings" },
    { label: "Door", href: "/door" },
    { label: "Contacts", href: "/contacts" },
    { label: "Many", href: "/many" },
    { label: "Seats", href: "/seats" },
    { label: "Numbers", href: "/numbers" },
    { label: "Webhooks", href: "/webhooks" },
    { label: "Admin", href: "/admin" },
  ];
  return (
    <ThemeProvider theme={theme}>
      <AppShell name="club" items={items} user={<Me />}>
        {children}
      </AppShell>
    </ThemeProvider>
  );
}

function Me() {
  const user = useUser(); // undefined until it is known, null for a guest
  if (user === undefined) return null;
  return user ? (
    <Button variant="ghost" href="/account">
      {user.name || user.email}
    </Button>
  ) : (
    <Button variant="ghost" href="/sign-in?back=/">
      Sign in
    </Button>
  );
}
