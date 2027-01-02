import type { Model, z } from "./index.ts";
import {
  type Grouped,
  type Listed,
  useGroups as useSums,
  useList as useRows,
  useRecord as useOne,
} from "@sdk-e/sawhorse-screens/live";

/** For a page you draw yourself: what was typed, chosen or copied, what time it is, keys, scrolling. */
export * from "@sdk-e/sawhorse-helpers/react";
/** What a page is made of: the parts that talk to the server by themselves, and the kit under them. */
export * from "@sdk-e/sawhorse-screens";
export {
  FieldKinds,
  FieldOf,
  type FieldKind,
  type FieldProps,
  ActionForm,
  Approval,
  ask,
  Chat,
  History,
  useAsk,
  isAsked,
  secondTry,
  isOver,
  useCall,
  AgentChoices,
  DarkModePicker,
  useAction,
  useSay,
  usePath,
  useSearchParam,
  useSearchParams,
  LoadState,
  type LoadStateProps,
  useWriter,
  Value,
  type ActionFormProps,
  type Call,
  type ChatProps,
  type HistoryProps,
  type Doing,
  type Grouped,
  type Listed,
} from "@sdk-e/sawhorse-screens/live";
/** Who is signed in here, and signing in with a passkey on a page of your own. */
export { canPasskey, signInByPasskey, useUser, type User } from "@sdk-e/sawhorse-people/react";
export { LanguagePicker, useWords } from "./language.tsx";
/** What a person was told, and how they want to be told. */
export * from "@sdk-e/sawhorse-messages/react";
/** Sends a file from a page of your own, and gives its id. Shows a picture of a record. */
export {
  Picture,
  sendFile,
  type PictureProps,
  type SendFileOptions,
} from "@sdk-e/sawhorse-files/react";

type With = NonNullable<NonNullable<Parameters<Model["list"]>[0]>["with"]>;
/** The records of a model that this person may see, with what `with` brings along. It changes by itself when anybody changes one. `{ inAddress: true }` keeps in the address how somebody sorts and filters it. */
export const useList = useRows as <F extends z.ZodRawShape, const W extends With = {}>(
  model: Model<F>,
  options?: Parameters<typeof model.list<W>>[0],
  kept?: { inAddress?: boolean },
) => Omit<Listed<Model<F>>, "rows"> & { rows: Awaited<ReturnType<typeof model.list<W>>> };

type Open<T> = { [K in keyof T]: T[K] | undefined };
/** One record that this person may see, by its id or by fields that fit, and it changes by itself. Undefined until it is here, null when there is none. */
export const useRecord = useOne as <F extends z.ZodRawShape, const W extends With = {}>(
  model: Model<F>,
  which: string | Open<NonNullable<Parameters<typeof model.first<W>>[0]>> | undefined,
  options?: Parameters<typeof model.first<W>>[1],
) => NonNullable<Awaited<ReturnType<typeof model.first<W>>>> | null | undefined;

type Asks<F extends z.ZodRawShape> = NonNullable<Parameters<Model<F>["groups"]>[0]>;
/** One of what may stand alone or in a list. */
type One<T> = Extract<T, string>;
/** Counts and sums of the records this person may see. They change by themselves when anybody changes one. */
export const useGroups = useSums as <
  F extends z.ZodRawShape,
  const B extends One<Asks<F>["by"]> = never,
  const S extends One<Asks<F>["sum"]> = never,
  const M extends One<Asks<F>["spread"]> = never,
>(
  model: Model<F>,
  options?: Parameters<typeof model.groups<B, S, M>>[0],
) => Grouped<Model<F>, Awaited<ReturnType<typeof model.groups<B, S, M>>>[number]>;
