import { account } from "./own.tsx";

export { canPasskey } from "sawhorse/react";

/** Makes a passkey for the person who is signed in. `name` is what they see in the list. */
export async function addPasskey(name: string): Promise<void> {
  const options = await account<PublicKeyCredentialCreationOptionsJSON>(
    "passkey/generate-register-options",
  );
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options);
  const made = await navigator.credentials.create({ publicKey });
  const response = (made as PublicKeyCredential).toJSON();
  await account("passkey/verify-registration", { response, name });
}
