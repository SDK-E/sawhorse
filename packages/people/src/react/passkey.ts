import { account } from "./ways.tsx";

/** Whether this browser knows passkeys. Call it in an effect: on the server there is no browser to ask. */
export const canPasskey = (): boolean =>
  !!globalThis.PublicKeyCredential?.parseRequestOptionsFromJSON;

/** Signs in with a passkey. */
export async function signInByPasskey(): Promise<void> {
  const options = await account<PublicKeyCredentialRequestOptionsJSON>(
    "passkey/generate-authenticate-options",
  );
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(options);
  const made = await navigator.credentials.get({ publicKey });
  const response = (made as PublicKeyCredential).toJSON();
  await account("passkey/verify-authentication", { response });
}
