import { Select } from "@sdk-e/sawhorse-screens";

export type Permission = "allow" | "ask" | "never";
export interface PermissionCardProps {
  /** What the agent would do: "Answer clients by mail, at most 20 a day". */
  text: string;
  value: Permission;
  onChange: (value: Permission) => void;
}

/** What an agent may do: always, after asking, or never. */
export const PermissionCard = ({ text, value, onChange }: PermissionCardProps) => (
  <Select
    label={text}
    value={value}
    onChange={(answer) => onChange(answer as Permission)}
    options={[
      { value: "allow", label: "Allow" },
      { value: "ask", label: "Ask me" },
      { value: "never", label: "Never" },
    ]}
  />
);
