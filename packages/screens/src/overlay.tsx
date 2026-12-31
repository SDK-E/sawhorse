import type { ReactNode } from "react";
import { Dialog, Heading, Modal, ModalOverlay, Popover } from "react-aria-components";
import { Act } from "./button.tsx";
import { useTheme } from "./provider.tsx";

/** What a button opens: beside it, and on a phone from below. */
export function Floating({ children }: { children: ReactNode }) {
  const { place } = useTheme();
  const where = place ? { UNSTABLE_portalContainer: place } : {};
  return (
    <Popover className="s-popover" offset={6} {...where}>
      {children}
    </Popover>
  );
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Something is typed in it: only its own buttons close it. */
  keepOpen?: boolean;
  children: ReactNode;
}

/** A task on top of the page. */
export function Sheet(props: SheetProps) {
  const { open, onClose, title, description, keepOpen = false, children } = props;
  const { place, strings } = useTheme();
  if (!place) return null;
  return (
    <ModalOverlay
      className="s-overlay"
      isOpen={open}
      isDismissable={!keepOpen}
      isKeyboardDismissDisabled={keepOpen}
      onOpenChange={onClose}
      UNSTABLE_portalContainer={place}
    >
      <Modal className="s-sheet s-side">
        <Dialog>
          <header className="s-between">
            <div>
              <Heading slot="title" className="s-title">
                {title}
              </Heading>
              {description && <p className="s-muted">{description}</p>}
            </div>
            <Act label={strings.close} onPress={onClose} />
          </header>
          <div className="s-sheet-body">{children}</div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
