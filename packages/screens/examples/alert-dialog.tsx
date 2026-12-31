import { ConfirmButtons, Sheet, type Action } from "@sdk-e/sawhorse-screens";

const css = `
.alert{box-shadow:inset 0 0 0 5px var(--s-danger);padding:28px;display:grid;gap:8px}
.alert .s-confirm{margin-top:14px;max-width:none}`;

export interface AlertDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** The sum or the thing itself, in the largest letters. */
  subject: string;
  text: string;
  /** What stays, and until when it can be stopped. */
  description?: string;
  confirm: Action;
  cancel: Action;
}

/** Before something that can't be taken back: what it is, large, then two answers. */
export const AlertDialog = ({ open, onClose, title, ...alert }: AlertDialogProps) => (
  <Sheet open={open} onClose={onClose} title={title} keepOpen>
    <div className="alert">
      <style href="alert" precedence="default">
        {css}
      </style>
      <p className="s-display" data-strong="true">
        {alert.subject}
      </p>
      <p className="s-large">{alert.text}</p>
      {alert.description && <p className="s-muted">{alert.description}</p>}
      <ConfirmButtons confirm={alert.confirm} cancel={alert.cancel} />
    </div>
  </Sheet>
);
