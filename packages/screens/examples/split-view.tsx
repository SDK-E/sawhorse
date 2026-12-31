import { Button, type Action } from "@sdk-e/sawhorse-screens";
import type { ReactNode } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";

const css = `
.split{height:100dvh}
.split>[role=separator]{width:1px;background:var(--s-border);cursor:col-resize}
.split [data-panel]{overflow:auto!important}
.one-half{display:none}
@media(max-width:999px){.split{display:none!important}.one-half{display:block}}`;

export interface SplitViewProps {
  list: ReactNode;
  /** What is open. Where there is no room it stands in place of the list. */
  detail?: ReactNode;
  /** In place of it while nothing is open. */
  empty: ReactNode;
  back: Action;
}

/** A list and what is open in it, side by side, with a line to move between them. */
export const SplitView = ({ list, detail, empty, back }: SplitViewProps) => (
  <>
    <style href="split" precedence="default">
      {css}
    </style>
    <Group className="split">
      <Panel defaultSize="40%" minSize="25%">
        {list}
      </Panel>
      <Separator />
      <Panel minSize="25%">{detail ?? empty}</Panel>
    </Group>
    <div className="one-half">
      {detail ? (
        <>
          <Button variant="ghost" {...back}>
            {back.label}
          </Button>
          {detail}
        </>
      ) : (
        list
      )}
    </div>
  </>
);
