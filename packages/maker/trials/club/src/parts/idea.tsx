import "./idea.css";

interface Props {
  idea: { id: string; title: string; why?: string | null; state: string; votes: number };
  voted: boolean;
  onVote: () => void;
}

/** One idea, with the button that votes for it. */
export function Idea({ idea, voted, onVote }: Props) {
  const { id, title, why, state, votes } = idea;
  return (
    <article className="idea">
      <button type="button" aria-pressed={voted} aria-label={`Vote for ${title}`} onClick={onVote}>
        <span aria-hidden="true">▲</span>
        {votes}
      </button>
      <div>
        <h2>
          <a href={`/ideas/${id}`}>{title}</a>
        </h2>
        {why && <p>{why}</p>}
      </div>
      {state !== "open" && <small data-state={state}>{state}</small>}
    </article>
  );
}
