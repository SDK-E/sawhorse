import { Button, StatusText, type Action, type Status } from "@sdk-e/sawhorse-screens";
import { Button as Press, DropZone, FileTrigger, isFileDropItem } from "react-aria-components";

const css = `
.drop{border:1.5px dashed var(--s-outline);border-radius:var(--s-box-radius)}
.drop button{width:100%;padding:30px 22px;text-align:center}
.drop[data-drop-target]{border-style:solid;border-color:var(--s-text-color)}
.files{margin:0;padding:0;list-style:none}
.files li{border-top:1px solid var(--s-border);padding:12px 0}
.files small{display:block}
.files progress{width:100%;height:8px;accent-color:var(--s-accent)}`;

export interface UploadedFile {
  id: string;
  name: string;
  /** "PDF, 2 pages", "40 of 120 MB" */
  description: string;
  /** Between 0 and 1 while it comes in. */
  progress?: number;
  /** Stop it, try again, take it out. */
  action?: Action;
  status?: string | Status;
}
export interface FileUploadProps {
  label: string;
  files: readonly UploadedFile[];
  onAdd: (files: File[]) => void;
  /** As in `image/*`. */
  accept?: readonly string[];
  text?: string;
}

/** Files to drop or to choose, and how far each one is. */
export function FileUpload(props: FileUploadProps) {
  const { label, files, onAdd, accept, text = "Drop a file here, or choose one" } = props;
  return (
    <div className="s-field">
      <style href="file-upload" precedence="default">
        {css}
      </style>
      <p className="s-small s-muted">{label}</p>
      <DropZone
        className="drop"
        onDrop={async ({ items }) =>
          onAdd(await Promise.all(items.filter(isFileDropItem).map((item) => item.getFile())))
        }
      >
        <FileTrigger
          allowsMultiple
          {...(accept && { acceptedFileTypes: accept })}
          onSelect={(list) => list && onAdd([...list])}
        >
          <Press>{text}</Press>
        </FileTrigger>
      </DropZone>
      <ul className="files">
        {files.map(({ id, name, description, progress, action, status }) => (
          <li key={id}>
            <div className="s-between">
              <span>
                <b>{name}</b>
                <small>{description}</small>
              </span>
              {action && (
                <Button variant="ghost" {...action}>
                  {action.label}
                </Button>
              )}
            </div>
            {progress !== undefined && <progress value={progress} aria-label={name} />}
            <StatusText status={status} />
          </li>
        ))}
      </ul>
    </div>
  );
}
