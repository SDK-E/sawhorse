import { expect, test } from "vitest";
import { loginOf } from "../src/metadata.ts";

const file = (entity: string, inside: string, prefix = "") =>
  `<?xml version="1.0"?><${prefix}EntityDescriptor entityID="${entity}"><${prefix}IDPSSODescriptor>${inside}</${prefix}IDPSSODescriptor></${prefix}EntityDescriptor>`;
const POST =
  '<SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="https://login.test/post"/>';
const GO =
  '<SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect" Location="https://login.test/go?a=1&amp;b=2"/>';

test("finds where to send people, in any order and with any prefix", () => {
  expect(loginOf(file("https://login.test", POST + GO))).toEqual({
    entryPoint: "https://login.test/go?a=1&b=2",
  });
  const turned =
    '<md:SingleSignOnService Location="https://login.test/go" Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect"></md:SingleSignOnService>';
  expect(loginOf(file("https://login.test", turned, "md:"))).toEqual({
    entryPoint: "https://login.test/go",
  });
});

test("knows where Microsoft puts the address", () => {
  const { mapping } = loginOf(file("https://sts.windows.net/1f2e/", GO))!;
  expect(mapping).toMatchObject({
    email: "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress",
  });
});

test("says no to what isn't a login", () => {
  const plain = GO.replace("https://login.test", "http://login.test");
  for (const text of [
    "",
    "nonsense",
    "<html></html>",
    file("https://login.test", POST),
    file("https://login.test", plain),
  ])
    expect(loginOf(text)).toBeUndefined();
});
