import { StatusText, type Status } from "@sdk-e/sawhorse-screens";
import { RollingValue } from "./transition.tsx";

const css = `
.stat{container-type:inline-size}
.stat b{display:block;font-size:min(var(--stat,52px),calc(100cqi / (var(--letters) * .58)));line-height:1.05;letter-spacing:-.045em;font-weight:var(--s-regular)}
.stat span:not(b *){display:block;margin-top:6px;color:var(--s-muted)}
@media(min-width:620px){.stat{--stat:62px}}`;

/** One large number and what it is. It gets smaller before it breaks. */
export const Stat = (props: { value: string; label: string; status?: string | Status }) => (
  <div className="stat" style={{ ["--letters" as string]: props.value.length }}>
    <style href="stat" precedence="default">
      {css}
    </style>
    <b>
      <RollingValue>{props.value}</RollingValue>
    </b>
    <span>{props.label}</span>
    <StatusText status={props.status} />
  </div>
);
