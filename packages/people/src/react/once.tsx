import { Column, Sheet } from "@sdk-e/sawhorse-screens";
import { useSay } from "@sdk-e/sawhorse-screens/live";
import { SignInWays } from "./sign-in.tsx";
import { useWays } from "./ways.tsx";

/** The sheet that asks to sign in once more, on top of the page. */
export default function SignInAgain({ answer }: { answer: (yes: boolean) => void }) {
  const say = useSay();
  const ways = useWays();
  return (
    <Sheet
      open
      title={say("Sign in once more")}
      description={say("This is important, so we make sure that it is you.")}
      onClose={() => answer(false)}
    >
      <Column>
        {ways && <SignInWays {...ways} known={ways.user?.email} done={async () => answer(true)} />}
      </Column>
    </Sheet>
  );
}
