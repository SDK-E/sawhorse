/** What the company's login says about itself in its metadata file, as far as we ask for it. */
export interface Login {
  entryPoint: string;
  /** Where name and address stand in its answers. Microsoft has names of its own for them. */
  mapping?: { id: string; email: string; firstName: string; lastName: string };
}

const CLAIMS = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims";
const MICROSOFT = {
  id: "nameID",
  email: `${CLAIMS}/emailaddress`,
  firstName: `${CLAIMS}/givenname`,
  lastName: `${CLAIMS}/surname`,
};

/** Reads the metadata file of a login. Undefined: this isn't one. */
export function loginOf(metadata: string): Login | undefined {
  const [tag] = /<(?:\w+:)?SingleSignOnService\b[^>]*HTTP-Redirect[^>]*>/.exec(metadata) ?? [];
  const entryPoint = tag && /\bLocation="([^"]+)"/.exec(tag)?.[1]?.replaceAll("&amp;", "&");
  if (!entryPoint?.startsWith("https://")) return undefined;
  const isMicrosoft = /entityID="https:\/\/sts\.windows\.net\//.test(metadata);
  return { entryPoint, ...(isMicrosoft && { mapping: MICROSOFT }) };
}
