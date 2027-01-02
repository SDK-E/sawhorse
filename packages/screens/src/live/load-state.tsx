import type { ReactNode } from "react";
import { NotFound, Page } from "../layout.tsx";
import { useHasTheme, useStrings } from "../provider.tsx";
import { EmptyState, type EmptyStateProps } from "../status.tsx";

/** What `useList` gives. */
interface Rows {
  rows: readonly unknown[];
  loading: boolean;
  error?: Error | undefined;
  reload?: () => void;
}
type Here<T> = T extends Rows ? T["rows"] : NonNullable<T>;
export interface LoadStateProps<T> {
  /** What `useList`, `useRecord` or `useAsk` gave. */
  of: T;
  /** What is on its way, such as "Your orders". */
  title?: string;
  /** In place of it when there is none. Without it: a list says so, and for one thing the page says that there is nothing at this address. */
  empty?: ReactNode;
  /** Drawn once it is here. */
  children: (here: Here<T>) => ReactNode;
}

const isRows = (of: unknown): of is Rows =>
  typeof of === "object" && of !== null && "rows" in of && "loading" in of;

/** Around a whole page nothing brings the look yet. */
const Words = (props: EmptyStateProps) => {
  const words = <EmptyState {...props} />;
  return useHasTheme() ? words : <Page>{words}</Page>;
};

/** What was asked for once it is here, and before that what stands in its place: on its way, none, or refused with a button to try again. */
export function LoadState<T>({ of, title, empty, children }: LoadStateProps<T>) {
  const strings = useStrings();
  const going = <Words title={title ?? strings.loading} loading />;
  if (!isRows(of)) {
    if (of === undefined) return going;
    return of === null ? (empty ?? <NotFound />) : children(of as Here<T>);
  }
  const { rows, loading, error, reload } = of;
  if (rows.length > 0) return children(rows as Here<T>);
  const again = reload && { action: { label: strings.tryAgain, onPress: reload } };
  if (error) return <Words title={error.message} {...again} />;
  return loading ? going : (empty ?? <Words title={strings.nothingYet} />);
}
