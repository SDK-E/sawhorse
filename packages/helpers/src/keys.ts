/// <reference lib="es2026.typedarrays" />
const bytes = (many: number): Uint8Array<ArrayBuffer> =>
  crypto.getRandomValues(new Uint8Array(many));
const utf8 = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);
const ADDRESS = { alphabet: "base64url", omitPadding: true } as const;

/**
 * A key nobody guesses, for an address: 24 random bytes as 32 letters.
 * @example randomKey().length // 32
 */
export const randomKey = (many = 24): string => bytes(many).toBase64(ADDRESS);

/**
 * A code of digits that somebody types. Let it end soon, and count the tries.
 * @example randomCode(6).length // 6
 */
export function randomCode(digits = 6): string {
  let code = "";
  // From 250 on a byte would make some digits more likely.
  while (code.length < digits) for (const one of bytes(digits)) if (one < 250) code += one % 10;
  return code.slice(0, digits);
}

/**
 * The fingerprint of a text, as 64 letters. Not for passwords.
 * @example await sha256("abc") // "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
 */
export const sha256 = async (text: string | Uint8Array<ArrayBuffer>): Promise<string> =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", typeof text === "string" ? utf8(text) : text),
  ).toHex();

const keyFrom = (secret: string) => {
  if (secret.length < 16)
    throw new RangeError(
      "This secret is too short to sign with. Take randomKey(), and keep it in a setting.",
    );
  return crypto.subtle.importKey("raw", utf8(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
};

/**
 * A text with a seal, so that nobody changes it on its way. Everybody can read it.
 * @example await verify(await sign("order-7", "a long secret of yours"), "a long secret of yours") // "order-7"
 */
export async function sign(text: string, secret: string): Promise<string> {
  const seal = await crypto.subtle.sign("HMAC", await keyFrom(secret), utf8(text));
  return `${utf8(text).toBase64(ADDRESS)}.${new Uint8Array(seal).toBase64(ADDRESS)}`;
}

/**
 * The text that was signed, or nothing when somebody changed it.
 * @example await verify("b3JkZXItNw.AAAA", "a long secret of yours") // undefined
 */
export async function verify(signed: string, secret: string): Promise<string | undefined> {
  const key = await keyFrom(secret);
  try {
    const [text = "", seal = ""] = signed.split(".");
    const plain = Uint8Array.fromBase64(text, { alphabet: "base64url" });
    const given = Uint8Array.fromBase64(seal, { alphabet: "base64url" });
    if (await crypto.subtle.verify("HMAC", key, given, plain))
      return new TextDecoder().decode(plain);
  } catch {
    // It isn't even written as a signed text is.
  }
  return undefined;
}

/**
 * Whether two secrets are the same, taking as long for a near miss as for a far one.
 * @example safeEqual("abc", "abd") // false
 */
export function safeEqual(one: string, other: string): boolean {
  const [a, b] = [utf8(one), utf8(other)];
  let apart = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) apart |= a[i]! ^ (b[i] ?? 0);
  return apart === 0;
}
