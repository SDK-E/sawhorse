import { Page, Table } from "sawhorse/react";
import { columnsOf, Until, useAsked } from "./know.tsx";

type Job = { id: string; status?: string; code?: string; working: boolean; late: boolean };
const stateOf = ({ status, code, working, late }: Job): string => {
  if (late) return "Overdue";
  if (status === "failed") return `Fails: ${code ?? "unexpected"}`;
  if (working) return "At work";
  return status ? "Works" : "Not yet its time";
};
const COLUMNS = columnsOf({
  title: "Job",
  state: "State",
  good: "Last succeeded",
  next: "Next",
  schedule: "When",
});

/** What runs by itself: when each last ran to its end, and what is wrong with it. */
export function Jobs() {
  const asked = useAsked<Job[]>("/api/admin/jobs", 5000);
  const intro = "You are told when one starts to fail, and when it works again.";
  return (
    <Page title="Jobs" intro={intro} wide>
      <Until asked={asked}>
        {(jobs) => (
          <Table
            label="Jobs"
            rows={jobs.map((job) => ({ ...job, state: stateOf(job) }))}
            columns={COLUMNS}
            href={({ id }) => `/admin/jobs/${id}`}
            empty="No jobs."
          />
        )}
      </Until>
    </Page>
  );
}
