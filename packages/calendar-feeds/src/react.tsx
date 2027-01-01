import { useEffect, useState } from "react";
import {
  ask,
  Button,
  Column,
  List,
  ListItem,
  Sheet,
  Text,
  TextField,
  useSay,
} from "sawhorse/react";
import { linksOf } from "./links.ts";

/** Which calendar, and for whom. */
export interface CalendarLinkProps {
  /** The name of its `calendarFeed()`. */
  feed: string;
  /** With a secret address of their own, which shows all that this person may see. Left out: what anybody may see. */
  mine?: boolean;
  /** What the calendar is called in the window. Left out: "Calendar". */
  title?: string;
  /** What the button says. Left out: "Follow in my calendar". */
  children?: string;
}

/** The address, and a way to end it when it is somebody's own. */
function useAddress({ feed, mine }: CalendarLinkProps) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const load = async (renew: boolean) => {
    if (!mine) return setUrl(`${location.origin}/api/calendar-feeds/${feed}.ics`);
    setError("");
    const { output } = await ask<{ output: { url: string } }>("/api/actions/calendar-address", {
      calendar: feed,
      renew,
    });
    setUrl(output.url);
  };
  const get = (renew = false) =>
    void load(renew).catch((caught: Error) => setError(caught.message));
  useEffect(get, [feed, mine]);
  return { url, error, get };
}

function Ways({ onClose, ...props }: CalendarLinkProps & { onClose: () => void }) {
  const say = useSay();
  const { url, error, get } = useAddress(props);
  const [copied, setCopied] = useState("");
  const title = props.title ?? say("Calendar");
  const copy = () => void navigator.clipboard.writeText(url).then(() => setCopied(url));
  return (
    <Sheet
      open
      {...{ title, onClose }}
      description={say(
        "It stays up to date by itself. Some calendars look for news only once a day.",
      )}
    >
      <Column>
        <List label={title}>
          {(url ? linksOf(url, title) : []).map(([label, href, more]) => (
            <ListItem
              key={label}
              title={say(label)}
              {...{ href, ...(more && { description: say(more) }) }}
            />
          ))}
        </List>
        <TextField label={say("Address")} value={url} onChange={() => {}} {...{ error }} />
        {url && (
          <Button onPress={copy}>{say(copied === url ? "Copied" : "Copy the address")}</Button>
        )}
        {props.mine && url && (
          <>
            <Text muted>
              {say("Whoever has this address sees your calendar. Keep it to yourself.")}
            </Text>
            <Button variant="ghost" onPress={() => get(true)}>
              {say("End this address and make a new one")}
            </Button>
          </>
        )}
      </Column>
    </Sheet>
  );
}

/** A button with which people follow a calendar in the app they use every day. */
export function CalendarLink(props: CalendarLinkProps) {
  const say = useSay();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onPress={() => setOpen(true)}>
        {props.children ?? say("Follow in my calendar")}
      </Button>
      {open && <Ways {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
