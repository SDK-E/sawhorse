import type { Model, z } from "./index.ts";
import { type Listed, useList as useRows } from "@sdk-e/sawhorse-screens/live";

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
  isOver,
  useCall,
  AgentChoices,
  useAction,
  useSay,
  usePath,
  useSearchParams,
  useWriter,
  Value,
  type ActionFormProps,
  type Call,
  type ChatProps,
  type HistoryProps,
  type Doing,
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
/** The records of a model that this person may see, with what `with` brings along. It changes by itself when anybody changes one. */
export const useList = useRows as <F extends z.ZodRawShape, const W extends With = {}>(
  model: Model<F>,
  options?: Parameters<typeof model.list<W>>[0],
) => Omit<Listed<Model<F>>, "rows"> & { rows: Awaited<ReturnType<typeof model.list<W>>> };
