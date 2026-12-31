import { words } from "@sdk-e/sawhorse-screens/live";
import { lazy, Suspense, useEffect, useState } from "react";

/** Loaded when it is needed, so that no other page carries it. */
const SignInAgain = lazy(() => import("./once.tsx"));

/** Stands on every page. When the server wants a fresh sign-in, it asks for one and then sends the request again. */
export function Again() {
  const [answer, setAnswer] = useState<(yes: boolean) => void>();
  useEffect(() => {
    let open: Promise<boolean> | undefined;
    words.again = () =>
      (open ??= new Promise<boolean>((resolve) => setAnswer(() => resolve)).finally(() => {
        open = undefined;
        setAnswer(undefined);
      }));
    return () => void (words.again = async () => false);
  }, []);
  return (
    answer && (
      <Suspense>
        <SignInAgain answer={answer} />
      </Suspense>
    )
  );
}
