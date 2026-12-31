import { Text } from "@sdk-e/sawhorse-screens";
import type { ReactNode } from "react";

/** The reason behind something, for whoever asks. */
export const InfoPopover = ({
  label = "Why?",
  children,
}: {
  label?: string;
  children: ReactNode;
}) => (
  <details>
    <summary>
      <small>{label}</small>
    </summary>
    <Text size="small">{children}</Text>
  </details>
);
