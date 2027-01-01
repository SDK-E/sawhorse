import type { Amount } from "./price.ts";

/** What somebody is to pay. */
export interface Bill extends Amount {
  title: string;
  /** Our number of it. */
  id: string;
  email?: string | undefined;
  /** Where the company sends them afterwards, paid or not. */
  back: string;
  /** It will be charged again: the company keeps the card, and `read` gives the `method`. */
  keep: boolean;
  /** Only in one of these ways. `bank`: straight from a bank account, by transfer or debit. `card`: any card. Left out: in all that the company has. */
  ways?: readonly ("bank" | "card")[] | undefined;
}
/** A page of the payment company, as it is now. */
export type Session =
  /** Without a page: a charge that is under way. */
  | { status: "open"; url?: string }
  /** No money can come from it any more. `why`, for a charge: refused, or the bank wants a yes from the person. */
  | { status: "expired"; why?: "refused" | "confirm" }
  /** `charge`: the company's number of the payment, to pay it back one day. `method`: how to charge the same card again. `arrives`: when they have it for us, if that is later. */
  | ({ status: "paid"; charge: string; method?: string; arrives?: string } & Amount);

/** A company that sends money to others. It can be another one than the one people pay with. */
export interface Payer {
  name: string;
  /** What must stand in `.env`. */
  settings?: readonly string[];
  /** Sends it. The same key once, however late it comes again. False: they refuse. Throws when nobody knows. */
  payOut(to: string, amount: Amount, key: string): Promise<boolean>;
}

/** A payment company. What it says when asked is the truth; its notices only say when to ask. */
export interface Provider {
  /** Its notices come to `/api/webhooks/money-<name>`. */
  name: string;
  /** What must stand in `.env`. */
  settings?: readonly string[];
  /** Which of the ways of a bill its page can be held to. Left out: none, and such a bill isn't opened. */
  ways?: Bill["ways"];
  /** Opens a page where this is paid. The same key gives the same page again. */
  open(bill: Bill, key: string): Promise<{ session: string; url: string }>;
  /** Takes it from a card they left, without them. `read` says what came of it. The same key charges once. Left out: people get a link each time. */
  charge?(method: string, bill: Bill, key: string): Promise<{ session: string }>;
  read(session: string): Promise<Session>;
  /** Pays back some of a charge. The same key once, however late it comes again. False: they refuse. Throws when nobody knows. */
  refund(charge: string, amount: Amount, key: string): Promise<boolean>;
  /** Whether a notice is really from them. */
  verify(letter: { body: string; headers: Headers }): Promise<boolean> | boolean;
  /** Which page a notice is about. Nothing: it is about something else. */
  about(notice: unknown): string | undefined;
  /** Answers `/api/money/at/<name>`, for one that has its pages here. */
  answer?(request: Request): Promise<Response>;
}
