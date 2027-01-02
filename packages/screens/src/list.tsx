import { useContext, type MouseEvent, type ReactNode } from "react";
import {
  Button as Handle,
  Cell,
  Checkbox,
  Column,
  GridList,
  GridListItem,
  Row,
  Table as Grid,
  TableBody,
  TableHeader,
  type SortDescriptor,
} from "react-aria-components";
import { Act, type Action } from "./button.tsx";
import { InSection, Section } from "./layout.tsx";
import { Anchor, useSay, useTheme } from "./provider.tsx";
import { StatusText, type Status } from "./status.tsx";
import { Filters } from "./live/filters.tsx";
import type { ActionFormProps } from "./live/form.tsx";
import { ForMany, useChosen } from "./live/for-many.tsx";
import { RowActions, type ActionsOf } from "./live/row-actions.tsx";
import {
  isCurrency,
  useKind,
  useKinds,
  useWriter,
  wordsOf,
  type FieldInfo,
  type FieldProps,
} from "./values.ts";

export interface ListProps {
  /** What is in it, for whoever can't see it. */
  label: string;
  /** Each one is a `ListItem`. */
  children: ReactNode;
  /** In place of the lines when there are none: an `EmptyState`. */
  empty?: ReactNode;
  /** There are more than these: `more` of `useList`, or a link with its own words. */
  more?: More;
}
type More = Action | (() => void) | undefined;
/** Under a list that isn't at its end. */
function GoOn({ more }: { more: More }) {
  const { strings } = useTheme();
  if (!more) return null;
  return <Act {...(typeof more === "function" ? { label: strings.more, onPress: more } : more)} />;
}

/** Lines under each other. */
export const List = ({ label, children, empty = null, more }: ListProps) => (
  <div>
    <GridList className="s-list" aria-label={label} renderEmptyState={() => empty}>
      {children}
    </GridList>
    <GoOn more={more} />
  </div>
);

const still = (event: MouseEvent): void => event.preventDefault();
/** Where a line leads, for who reads the page without a script, as search engines do. A press is taken by the line itself. */
const To = ({ href, children }: { href: string | undefined; children: ReactNode }) => {
  if (!href) return children;
  return <Anchor {...{ href, children }} className="s-to" tabIndex={-1} onClick={still} />;
};

export interface ListItemProps {
  id?: string;
  title: string;
  description?: string;
  /** The description asks for something now. */
  urgent?: boolean;
  /** At the end of the line: a sum, a count. */
  value?: ReactNode;
  date?: string;
  unread?: boolean;
  /** Before the title: a picture, a sign. */
  leading?: ReactNode;
  /** After everything: a `Menu`. */
  menu?: ReactNode;
  status?: string | Status;
  href?: string;
  onPress?: () => void;
}

/** One line of a `List`. */
export function ListItem(props: ListItemProps) {
  const { id, title, description, urgent, value, date, unread, leading, menu, status } = props;
  const { href, onPress } = props;
  const { strings } = useTheme();
  const inside = (
    <>
      {leading}
      <div className="s-line s-between">
        <div>
          {unread && (
            <b role="img" aria-label={strings.unread}>
              •{" "}
            </b>
          )}
          <b>
            <To href={href}>{title}</To>
          </b>
          {description && <small data-urgent={urgent}>{description}</small>}
          <StatusText status={status} />
        </div>
        <div className="s-end">
          {value}
          {date && <small>{date}</small>}
        </div>
      </div>
      {menu}
    </>
  );
  return (
    <GridListItem
      textValue={title}
      {...(id !== undefined && { id })}
      {...(href && { href })}
      {...(onPress && { onAction: onPress })}
    >
      {({ allowsDragging }) => (
        <>
          {allowsDragging && (
            <Handle slot="drag" className="s-handle" aria-label={`${strings.moveIt} ${title}`}>
              ⠿
            </Handle>
          )}
          {inside}
        </>
      )}
    </GridListItem>
  );
}

export interface TableColumn<Item> {
  id: string;
  label: string;
  /** What stands in it. Without it: the value of that name. */
  render?: (item: Item) => ReactNode;
  /** Whether it stands at the end of its column, so that one compares it from line to line. Without it: numbers and amounts do. */
  end?: boolean;
}
export interface TableProps<Item> {
  /** Above it. Without it: the title of the model, and none inside a `Section`. An empty one shows none. */
  title?: string;
  /** What is in it, for whoever can't see it. Without it: the title. */
  label?: string;
  rows?: readonly Item[];
  /** All of the model when left out. A name is enough for one of its fields. */
  columns?: readonly (TableColumn<Item> | (keyof Item & string))[];
  /** Rows of a model, which knows its own columns. */
  of?: ModelRows<Item>;
  /** Where a row leads. */
  href?: (item: Item) => string;
  /** What can be done with a row, such as change and remove: each takes its `id`. */
  actions?: ActionsOf<Item>;
  /** What can be done with several rows at once: a tick before each row, and these below them. Each action takes an `id`, and runs once for each. */
  forMany?: readonly ActionFormProps["action"][];
  empty?: ReactNode;
  /** Fields above it by which one finds some of `of`: `["name", "kind"]`. */
  filters?: readonly string[];
  /** There are more than these. Without it: what `of` says, unless it was asked for a number of them. */
  more?: More;
}
export interface ModelRows<Item> {
  more?: (() => void) | undefined;
  limit?: number | undefined;
  order?: string | undefined;
  sort?: (order: string) => void;
  filters?: Readonly<Record<string, unknown>>;
  filter?: (by: Readonly<Record<string, unknown>>) => void;
  where?: object;
  of: { name: string; title?: string; fields?: readonly FieldInfo[] };
  rows: readonly Item[];
}

/** One value as people read it: a day, a sum, a picture, or your own part for its kind of field. */
export function Value({ field, value }: Pick<FieldProps, "field" | "value">) {
  const write = useWriter();
  const Own = useKind(field)?.show;
  return Own ? <Own field={field} value={value} /> : write(value, field.type, field.currency);
}

/** What people call the records that its links lead to, by field. */
interface Named {
  names?: Readonly<Record<string, string>>;
}
/** The columns as they are given, or those of the model. */
function useColumns<Item>(props: TableProps<Item>): readonly TableColumn<Item>[] {
  const { columns, of, href, rows = of?.rows ?? [] } = props;
  const say = useSay();
  const isNamed = !useKinds()["link"]?.show; // a part of the project's own looks the name up, and leads there
  const fields = of?.of.fields ?? [];
  const drawn = (id: string, at: number) => (item: Item) => {
    const field = fields.find(({ name }) => name === id) ?? { name: id, label: "", type: "" };
    const currency = isCurrency(field.currency)
      ? field.currency
      : item[field.currency as keyof Item];
    const value =
      isNamed && field.type === "link" ? (item as Named).names?.[id] : item[id as keyof Item];
    return (
      <To href={at === 0 ? href?.(item) : undefined}>
        <Value field={{ ...field, currency: currency as string }} value={value} />
      </To>
    );
  };
  const labelOf = (id: string) => fields.find(({ name }) => name === id)?.label ?? wordsOf(id);
  const isNumber = (id: string) =>
    /number|money/.test(fields.find(({ name }) => name === id)?.type ?? "") ||
    rows.some((item) => typeof item[id as keyof Item] === "number");
  return (columns ?? fields.map(({ name }) => name)).map((one, at) => {
    const column = typeof one === "object" ? one : { id: one, label: labelOf(one) };
    return {
      render: drawn(column.id, at),
      end: isNumber(column.id),
      ...column,
      label: say(column.label),
    };
  });
}

const ORDERED = ["text", "number", "money", "date", "time", "clock", "boolean", "choice"];
/** What a press on the head of a column does. A list of the first five stays what it is. */
function sortingOf<Item>({ of }: TableProps<Item>) {
  const { sort, order = "", limit = Infinity } = of ?? {};
  if (!sort || limit < Infinity) return { isSorted: () => false };
  const types = new Map(of?.of.fields?.map(({ name, type }) => [name, type]));
  return {
    isSorted: (id: string) => ORDERED.includes(types.get(id) ?? ""),
    sortDescriptor: {
      column: order.replace("-", ""),
      direction: order.startsWith("-") ? ("descending" as const) : ("ascending" as const),
    },
    onSortChange: ({ column, direction }: SortDescriptor) =>
      sort(`${direction === "descending" ? "-" : ""}${column}`),
  };
}

/** Who asked for a number of them says himself when there are more. */
const moreOf = ({ limit, more }: Pick<ModelRows<never>, "limit" | "more"> = {}) =>
  limit === undefined ? more : undefined;

/** Rows and columns, to compare. */
export function Table<Item extends { id: string | number }>(props: TableProps<Item>) {
  const own = useSay()(props.of?.of.title ?? "");
  const inside = useContext(InSection);
  const { title = inside ? "" : own, label = title || own, of, filters } = props;
  const rows = (
    <>
      {of?.filter && filters && <Filters of={of} by={filters} />}
      <Rows {...props} label={label} />
      <GoOn more={props.more ?? moreOf(of)} />
    </>
  );
  return title ? <Section title={title}>{rows}</Section> : rows;
}
const farIf = (end = false): string => (end ? "s-far" : "");
const PICK = (
  <Checkbox slot="selection">
    <i className="s-tick" aria-hidden />
  </Checkbox>
);
function Rows<Item extends { id: string | number }>(props: TableProps<Item>) {
  const { of, href, actions, forMany } = props;
  const { rows = of?.rows ?? [], label = "" } = props;
  const columns = useColumns(props);
  const { more, nothingFound } = useTheme().strings;
  const isFiltered = Object.keys(of?.filters ?? {}).length > 0;
  const { empty = isFiltered ? nothingFound : null } = props;
  const { isSorted, ...sorting } = sortingOf(props);
  const { chosen, leave, ...choosing } = useChosen(rows, forMany !== undefined);
  return (
    <>
      <Grid className="s-table" aria-label={label} {...sorting} {...choosing}>
        <TableHeader>
          {forMany && <Column className="s-pick">{PICK}</Column>}
          {columns.map(({ id, label: name, end }, at) => (
            <Column
              key={id}
              id={id}
              className={farIf(end)}
              isRowHeader={at === 0}
              allowsSorting={isSorted(id)}
            >
              {name}
            </Column>
          ))}
          {actions && <Column id="-" aria-label={more} />}
        </TableHeader>
        <TableBody renderEmptyState={() => empty}>
          {rows.map((item) => (
            <Row key={item.id} id={item.id} {...(href && { href: href(item) })}>
              {forMany && <Cell className="s-pick">{PICK}</Cell>}
              {columns.map(({ id, label: name, render, end }) => (
                <Cell key={id} className={farIf(end)} data-label={name}>
                  {render?.(item)}
                </Cell>
              ))}
              {actions && (
                <Cell className="s-far">
                  <RowActions actions={actions} item={item} />
                </Cell>
              )}
            </Row>
          ))}
        </TableBody>
      </Grid>
      {forMany && <ForMany actions={forMany} chosen={chosen} onEach={leave} />}
    </>
  );
}

export interface DescriptionListProps {
  /** A name and its value, or one with a line under it. */
  items: readonly (
    | readonly [label: string, value: ReactNode]
    | { label: string; value: ReactNode; status?: string | Status }
  )[];
}

/** Names and their values. */
export const DescriptionList = ({ items }: DescriptionListProps) => (
  <dl className="s-facts">
    {items
      .map((item) => ("label" in item ? item : { label: item[0], value: item[1], status: "" }))
      .map(({ label, value, status }) => (
        <div key={label} className="s-between">
          <dt>{label}</dt>
          <dd>
            {value}
            <StatusText status={status} />
          </dd>
        </div>
      ))}
  </dl>
);
