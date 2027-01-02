import { useId, type ReactNode } from "react";
import { Button as Press, Link, Menu as Lines, MenuItem, MenuTrigger } from "react-aria-components";
import { Floating } from "./overlay.tsx";
import { StatusText, Working, type Status } from "./status.tsx";

/** A label with `onPress` or `href`. */
export interface Action {
  label: string;
  onPress?: () => void;
  href?: string;
  /** Pressed, and no answer yet. */
  loading?: boolean;
}

export interface ButtonProps extends Omit<Action, "label"> {
  children: ReactNode;
  /** One `primary` on a page, everything else is `ghost`. */
  variant?: "primary" | "ghost" | undefined;
  type?: "button" | "submit";
  /** What is true of it, in one line under it. */
  status?: string | Status | undefined;
}

/** A button. With `href`, a link. */
export function Button(props: ButtonProps) {
  const { children, onPress, href, loading = false, status } = props;
  const { variant = "primary", type = "button" } = props;
  const id = useId();
  const looks = `s-button s-${variant}`;
  const inside = loading ? <Working>{children}</Working> : children;
  const button = href ? (
    <Link className={looks} href={href} {...(onPress && { onPress })}>
      {inside}
    </Link>
  ) : (
    <Press
      className={looks}
      type={type}
      isPending={loading}
      {...(onPress && { onPress })}
      {...(status && { "aria-describedby": id })}
    >
      {inside}
    </Press>
  );
  if (!status) return button;
  return (
    <div>
      {button}
      <StatusText id={id} status={status} />
    </div>
  );
}

/** An action as quiet words. */
export const Act = ({ label, ...action }: Action) => (
  <Button variant="ghost" {...action}>
    {label}
  </Button>
);

export interface ConfirmButtonsProps {
  /** Their words say what happens: "Delete it", never "OK". */
  confirm: Action;
  cancel: Action;
  status?: string | Status | undefined;
}

/** Yes and no, of one size. */
export const ConfirmButtons = ({ confirm, cancel, status }: ConfirmButtonsProps) => (
  <div>
    <div className="s-confirm">
      {[confirm, cancel].map(({ label, ...action }) => (
        <Button key={label} {...action}>
          {label}
        </Button>
      ))}
    </div>
    <StatusText status={status} />
  </div>
);

export interface MenuProps {
  /** What it belongs to: "More for invoice 41". */
  accessibilityLabel: string;
  /** Without it, the menu opens from three dots. */
  label?: string;
  /** What one may not do isn't in it. `danger` stands last, alone. */
  items: readonly (Action & { description?: string; danger?: boolean })[];
}

/** More to do, behind three dots. */
export function Menu({ accessibilityLabel, label, items }: MenuProps) {
  return (
    <MenuTrigger>
      <Press className={label ? "s-button s-ghost" : "s-dots"} aria-label={accessibilityLabel}>
        {label ?? "•••"}
      </Press>
      <Floating>
        <Lines className="s-options" aria-label={accessibilityLabel}>
          {items.map(({ label: words, description, danger, onPress, href }) => (
            <MenuItem
              key={words}
              textValue={words}
              data-danger={danger}
              {...(href && { href })}
              {...(onPress && { onAction: onPress })}
            >
              {words}
              {description && <small>{description}</small>}
            </MenuItem>
          ))}
        </Lines>
      </Floating>
    </MenuTrigger>
  );
}
