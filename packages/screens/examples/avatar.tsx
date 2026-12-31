const css = `
.avatar{width:2.6em;height:2.6em;border-radius:50%;background:var(--s-subtle);display:inline-grid;place-items:center;font-weight:var(--s-strong);flex:none;overflow:hidden}
.avatar img{width:100%;height:100%;object-fit:cover}
.avatar[data-kind=company]{border-radius:26%}
.avatar[data-size=small]{width:1.8em;height:1.8em;font-size:var(--s-small)}
.avatars{display:flex;align-items:center}
.avatars .avatar+.avatar{margin-inline-start:-.7em;box-shadow:0 0 0 2.5px var(--s-background)}
.avatars b{margin-inline-start:12px}`;

export interface AvatarProps {
  name: string;
  /** People are round, companies square. */
  kind?: "person" | "company";
  src?: string;
  size?: "small" | "text";
}

const firstOf = (name: string): string =>
  [...new Intl.Segmenter().segment(name.trim())][0]?.segment.toUpperCase() ?? "?";

/** The picture of somebody, or their first letter. Always beside the name, so it says nothing itself. */
export const Avatar = ({ name, kind = "person", src, size = "text" }: AvatarProps) => (
  <span className="avatar" data-kind={kind} data-size={size} aria-hidden>
    <style href="avatar" precedence="default">
      {css}
    </style>
    {src ? <img src={src} alt="" /> : firstOf(name)}
  </span>
);

/** Several people in little room: "Nadia, Karim and 4 more". */
export const AvatarGroup = ({ people, text }: { people: readonly AvatarProps[]; text: string }) => (
  <span className="avatars">
    {people.slice(0, 3).map((one) => (
      <Avatar key={one.name} {...one} />
    ))}
    <b>{text}</b>
  </span>
);
