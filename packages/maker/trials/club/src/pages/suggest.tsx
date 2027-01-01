import { ActionForm, EmptyState, Page, useUser } from "sawhorse/react";
import { suggestIdea } from "../actions/suggest-idea.ts";

export default function Suggest() {
  const user = useUser();
  if (user === undefined) return <Page title="Suggest an idea" children={null} />;
  return (
    <Page title="Suggest an idea">
      {user ? (
        // The whole form comes from the action, and what the server refuses stands at its field.
        <ActionForm action={suggestIdea} onDone={() => location.assign("/")} />
      ) : (
        <EmptyState
          title="First tell us who you are"
          description="We send you a code, there is no password."
          action={{ label: "Sign in", href: "/sign-in?back=/suggest" }}
        />
      )}
    </Page>
  );
}
