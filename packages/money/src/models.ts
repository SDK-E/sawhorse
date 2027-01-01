import { field, model, z, type Model } from "sawhorse";

const maybe = () => field.text().optional();
const moment = () => field.time().optional();
/** What is sold, line by line, with the per cent of tax. */
const lines = field.list(
  z.object({
    title: field.text(),
    price: field.text(),
    quantity: field.number().default(1),
    tax: field.number().min(0).multipleOf(0.001).default(0),
  }),
);
export type Lines = z.output<typeof lines>;

/** What is kept of a payment. */
const paid = {
  title: field.text().min(1),
  /** `"29 EUR"`. */
  price: field.text(),
  status: field.choice("open", "paid").default("open"),
  /** Yours: the number of the order. */
  reference: maybe(),
  lines: lines.min(1).optional(),
  taxOnTop: field.boolean(),
  buyer: maybe(),
  note: maybe(),
  /** Only in these ways. */
  ways: field.list(field.choice("bank", "card")).min(1).optional(),
  /** The invoice comes before the money. */
  billed: field.boolean(),
  subscription: maybe(),
  back: field.text().regex(/^\/(?![/\\])/, "A path of this project: /orders/7."),
  provider: maybe(),
  /** The page of the company where it is paid, and which one that is: a page that is over gives a new one. */
  session: maybe(),
  attempt: field.number().default(0),
  /** How this attempt is made: on a page, or from the card they left. Only one of them at a time. */
  way: field.choice("page", "charge").optional(),
  /** The company's number of what came. */
  charge: maybe(),
  paidAt: moment(),
  /** When the company has it for us, and it can be paid out. */
  arrives: moment(),
  /** What went back, or is on its way. */
  refunded: maybe(),
};
/** Money somebody pays once. Only the package itself changes it. `on: payment.changed("status")` hears when it is paid. */
export const payment: Model<typeof paid> = model({
  name: "money-payment",
  title: "Payment",
  description: "Money somebody pays, or has paid",
  fields: paid,
  write: [],
});
export type Payment = Awaited<ReturnType<typeof payment.get>>;

/** What is kept of money that goes back. */
const returned = {
  payment: field.link("money-payment") as z.ZodString,
  price: field.text(),
  /** `failed`: the company refused, and it can be asked for again. */
  status: field.choice("asked", "done", "failed").default("asked"),
  reason: field.text().optional(),
};
/** Money that goes back. Whoever may see the payment sees it. `on: refund.changed("status")` hears how it ended. */
export const refund: Model<typeof returned> = model({
  name: "money-refund",
  title: "Refund",
  description: "Money of a payment that goes back",
  fields: returned,
  read: "with:payment",
  write: [],
});

export type Refund = Awaited<ReturnType<typeof refund.get>>;

/** What stands on an invoice, or on the credit note of money that went back. */
const written = {
  number: field.text(),
  day: field.date(),
  payment: field.link("money-payment") as z.ZodString,
  /** The payment or the refund it was written for. */
  about: field.text(),
  /** Only on a credit note: the number of the invoice it belongs to. */
  corrects: maybe(),
  /** Less than nothing on a credit note. */
  price: field.text(),
  lines,
  taxOnTop: field.boolean(),
  /** `price` with the tax in it, and how much of it is `tax`. */
  taxes: field.list(z.object({ rate: field.number(), price: field.text(), tax: field.text() })),
  seller: field.text(),
  buyer: maybe(),
  note: maybe(),
};
/** Invoices and credit notes, never changed and never removed. Whoever may see the payment sees them. */
export const invoice: Model<typeof written> = model({
  name: "money-invoice",
  title: "Invoice",
  description: "An invoice, or a credit note for money that went back",
  fields: written,
  read: "with:payment",
  write: [],
  unique: ["number", "about"],
});
export type Invoice = Awaited<ReturnType<typeof invoice.get>>;

/** What is kept of a subscription. */
const renewed = {
  /** Your name for what they get: `"pro"`. */
  plan: field.text().min(1),
  title: field.text().min(1),
  price: field.text(),
  tax: field.number().default(0),
  every: field.text(),
  /** `starting`: not paid yet. `late`: the money for this period didn't come, and is asked for again. */
  status: field.choice("starting", "trial", "active", "late", "ended").default("starting"),
  /** Paid, or free to try, up to here. */
  until: moment(),
  /** When something happens next: a renewal, another try, or the end. */
  next: moment(),
  /** It ends with what is paid. */
  ends: field.boolean(),
  reference: maybe(),
  buyer: maybe(),
  note: maybe(),
  back: field.text(),
  timeZone: field.text(),
  /** Who says when it is due. So far always the project, and never the payment company. */
  runBy: field.choice("project").default("project"),
  /** The day the periods are counted from, so that the 31st comes back after a short month. */
  anchor: moment(),
  /** Who has it and what for, while it lives: there is only one of it. */
  holds: maybe(),
  /** The payment that is waited for. */
  due: maybe(),
  tries: field.number().default(0),
  /** How the company knows the card, and which company that is. */
  method: maybe(),
  provider: maybe(),
};
/** What somebody pays for again and again. `on: subscription.changed("status")` hears when one begins, is late or ends. */
export const subscription: Model<typeof renewed> = model({
  name: "money-subscription",
  title: "Subscription",
  description: "What somebody pays for again and again",
  fields: renewed,
  write: [],
  unique: ["holds"],
});
export type Subscription = Awaited<ReturnType<typeof subscription.get>>;

/** What is kept of money that belongs to somebody else. */
const owed = {
  who: field.person(),
  /** Less than nothing takes some away. */
  price: field.text(),
  payment: maybe(),
  reason: maybe(),
  /** From when on it can be paid out. */
  free: field.time(),
  /** The payout it is in. There is only one. */
  payout: maybe(),
};
const THEIRS = "sql:who = (select nullif(current_setting('app.who', true), ''))";
/** What somebody has earned here. `earn()` writes it. */
export const earning: Model<typeof owed> = model({
  name: "money-earning",
  title: "Earning",
  description: "Money here that belongs to somebody else",
  fields: owed,
  read: THEIRS,
  write: [],
});
/** What is kept of money that was sent to somebody. */
const sent = {
  who: field.person(),
  /** Where it goes, as the company knows it. */
  to: field.text().min(1),
  price: field.text(),
  /** `failed`: the company refused. What was in it can be paid out again. */
  status: field.choice("asked", "done", "failed").default("asked"),
};
/** Money sent to somebody who earned it. `on: payout.changed("status")` hears how it ended. */
export const payout: Model<typeof sent> = model({
  name: "money-payout",
  title: "Payout",
  description: "Money sent to somebody who earned it",
  fields: sent,
  read: THEIRS,
  write: [],
});
export type Payout = Awaited<ReturnType<typeof payout.get>>;

/** Money that moved is never taken back by `undo`, and never forgotten: of a person who is, only the name goes. */
export const GUARD = `create or replace function money_keep() returns trigger language plpgsql as $$ begin
  if tg_op = 'UPDATE' then
    if new.price <> old.price or (old.status = 'paid' and (new.status, new.charge) is distinct from (old.status, old.charge)) then
      raise exception 'changed_since: money that moved can only be paid back'; end if;
    return new; end if;
  if old.status = 'open' and old.session is null and not old.billed then return old; end if;
  update money_payment set owner = 'gone' where id = old.id;
  return null; end $$;
create or replace trigger money_keep before update or delete on money_payment for each row execute function money_keep();
create or replace function money_never() returns trigger language plpgsql as $$ begin
  raise exception 'changed_since: money that moved can only be paid back'; end $$;
create or replace trigger money_never before delete on money_refund for each row execute function money_never();
create or replace trigger money_ended before update on money_refund for each row when (old.status <> 'asked') execute function money_never();
create or replace trigger money_never before update or delete on money_invoice for each row execute function money_never();
create or replace trigger money_never before delete on money_payout for each row execute function money_never();
create or replace trigger money_ended before update on money_payout for each row when (old.status <> 'asked') execute function money_never();
create or replace trigger money_never before delete on money_earning for each row when (old.payout is not null) execute function money_never();
create table if not exists money_series (name text primary key, last int not null);
select sawhorse.let('select, insert, update on money_series')`;
