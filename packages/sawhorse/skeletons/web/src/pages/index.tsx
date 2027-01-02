import { Column, EmptyState, Page, Text, useAction, useList, useUser } from "sawhorse/react";
import { voteFor } from "../actions/vote-for.ts";
import { idea } from "../models/idea.ts";
import { vote } from "../models/vote.ts";
import { Idea } from "../parts/idea.tsx";

export default function Home() {
  const user = useUser();
  // Both lists change by themselves when anybody suggests or votes.
  const ideas = useList(idea, { with: { votes: { of: vote, count: true } } });
  const mine = useList(vote, { where: { owner: user?.id ?? "" } }).rows;
  const { run } = useAction(voteFor);
  const press = (id: string) =>
    user ? void run({ idea: id }) : location.assign("/sign-in?back=/");
  return (
    <Page
      title="What shall we make next?"
      description="Ideas of everybody who uses {{title}}"
      intro={<Text muted>Suggest something, and vote for what you want too.</Text>}
    >
      <Column gap="sm">
        {ideas.rows
          .toSorted((a, b) => b.votes - a.votes)
          .map((one) => (
            <Idea
              key={one.id}
              idea={one}
              voted={mine.some((my) => my.idea === one.id)}
              onVote={() => press(one.id)}
            />
          ))}
      </Column>
      {ideas.rows.length === 0 && (
        <EmptyState
          loading={ideas.loading}
          title="Nothing here yet"
          description="The first idea is yours."
          action={{ label: "Suggest an idea", href: "/suggest" }}
        />
      )}
    </Page>
  );
}
