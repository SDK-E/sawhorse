import { useSyncExternalStore } from "react";
import "./address.css";

interface Schema {
  type?: string;
  enum?: string[];
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
}
export interface Operation {
  operationId: string;
  summary: string;
  description: string;
  requestBody: { content: { "application/json": { schema: Schema } } };
}
export interface Described {
  paths: Record<string, { post?: Operation }>;
}

const kindOf = ({ enum: some, type = "anything" }: Schema): string => some?.join(" or ") ?? type;
const exampleOf = ({ enum: some, type }: Schema): unknown =>
  some?.[0] ?? (type === "integer" || type === "number" ? 1200 : type === "boolean" ? true : "…");

/** Where this page is, so that the command can be copied as it is. */
const useHere = () => useSyncExternalStore(() => () => {}, () => location.origin, () => "http://localhost:3000");

/** One address: what it does, what it takes, and a command to copy. */
export function Address({ path, summary, description, requestBody }: Operation & { path: string }) {
  const here = useHere();
  const { properties = {}, required = [] } = requestBody.content["application/json"].schema;
  const fields = Object.entries(properties);
  const body = Object.fromEntries(fields.map(([name, field]) => [name, exampleOf(field)]));
  return (
    <section className="address">
      <div>
        <h2>{summary}</h2>
        <p>{description}</p>
        <table className="takes">
        <tbody>
          {fields.map(([name, field]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{kindOf(field)}</td>
              <td>{required.includes(name) ? "" : "can be left out"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <pre className="command" tabIndex={0}>
        {`curl ${here}${path} \\
  -H "authorization: Bearer $KEY" \\
  -H "content-type: application/json" \\
  -d '${JSON.stringify(body)}'`}
      </pre>
    </section>
  );
}
