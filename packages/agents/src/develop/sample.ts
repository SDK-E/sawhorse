type Json = Record<string, any>;

const FORMATS: Readonly<Record<string, string>> = {
  email: "ana@example.com",
  uri: "https://example.com/",
  url: "https://example.com/",
  "date-time": "2027-01-01T00:00:00Z",
  date: "2027-01-01",
  time: "00:00:00Z",
  uuid: "00000000-0000-4000-8000-000000000000",
};

const numberFor = (schema: Json): number => {
  const step = schema["type"] === "integer" ? 1 : 0.5;
  const least = schema["minimum"] ?? (schema["exclusiveMinimum"] ?? 0) + step;
  const most = schema["maximum"] ?? (schema["exclusiveMaximum"] ?? Number.MAX_SAFE_INTEGER) - step;
  return Math.min(Math.max(1, least), most);
};

const textFor = (schema: Json, text: string): string =>
  FORMATS[schema["format"]] ??
  text.padEnd(schema["minLength"] ?? 0, ".").slice(0, schema["maxLength"] ?? text.length + 1000);

const MAKERS: Readonly<Record<string, (schema: Json, text: string) => unknown>> = {
  string: textFor,
  number: numberFor,
  integer: numberFor,
  boolean: () => true,
  array: ({ minItems = 0, items = {} }, text) =>
    Array.from({ length: minItems }, () => sampleOf(items, text)),
  object: ({ required = [], properties = {} }, text) =>
    Object.fromEntries(
      required.map((name: string) => [name, sampleOf(properties[name] ?? {}, text)]),
    ),
};

/** Something that fits a JSON Schema, with the text wherever text is free. Not every form can be guessed. */
export function sampleOf(schema: Json, text: string): unknown {
  if ("const" in schema) return schema["const"];
  if (schema["enum"]) return schema["enum"][0];
  const one = schema["anyOf"]?.[0] ?? schema["oneOf"]?.[0];
  if (one) return sampleOf(one, text);
  const type = Array.isArray(schema["type"]) ? schema["type"][0] : schema["type"];
  return MAKERS[type]?.(schema, text) ?? null;
}
