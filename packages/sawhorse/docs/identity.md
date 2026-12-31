# The login of other programs

A wiki, a till or an app of yours can sign its people in with your project, as other sites do with Google. It works with every program that speaks OpenID Connect, and most do.

```
pnpm add @sdk-e/sawhorse-identity
```

```ts
// sawhorse.config.ts
import { identity } from "@sdk-e/sawhorse-identity";
import { config } from "sawhorse";

export default config({
  addOns: [
    identity({
      wiki: { name: "Wiki", back: ["https://wiki.example/callback"] },
      till: { name: "Till", back: ["https://till.example/signed-in"], ours: true },
      phone: { name: "Our app", back: ["example.shop:/back"], ours: true, app: true },
    }),
  ],
});
```

|        |                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------- |
| `name` | what people read when they are asked                                                                 |
| `back` | where the program takes people back to, letter by letter as it says it. Nobody is sent anywhere else |
| `ours` | one of your own: people aren't asked whether it may know them                                        |
| `app`  | an app on a phone or a computer. It can't keep a secret, so it has none                              |

`pnpm sawhorse doctor` says which secrets are missing: `IDENTITY_WIKI_SECRET` for `wiki`. Make a long one with `openssl rand -hex 32`. `APP_URL` has to say where your project stands. In development, a secret that isn't set is `secret`.

## What the other program wants to know

|                              |                                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Address, issuer or discovery | `https://shop.example/api/auth`. Some want all of it: `https://shop.example/api/auth/.well-known/openid-configuration`              |
| Client ID                    | the name in front: `wiki`                                                                                                           |
| Client secret                | the one from your `.env`                                                                                                            |
| Scopes                       | `openid profile email`, with `roles` for what somebody is in your project, and `offline_access` to go on asking while they are away |

It then learns the number of the person as `sub`, their `name`, `picture` and `email`, and `roles` as a list such as `["user", "admin"]`. Keep `sub` for who it is: an address can change.

## What people see

Who isn't signed in does that first, on the page your project has for it. Then `/allow` asks whether the program may know what it wants to know, once for each program, unless it is `ours`. The page speaks English, French, Spanish, German and Arabic and stands in the frame of your project. `src/pages/allow.tsx` takes its place.

## When somebody may no more

Whoever an admin locks out, or who closes their account, gets no answer in the other programs from their next question on. How soon that is, the other program decides: some ask each hour, some when the person signs in again. A program you take out of the configuration gets nobody in any more once the project has started again.

## What we tried, and what not

Tried: a program with the library `openid-client`, in a browser against a built project: saying yes, saying no, coming again, signing in once more because the program wants it, a wrong secret, a code used twice, an address that isn't in the list, a person who is locked out, one who closed the account.

Not tried: wikis and other finished programs, one by one. A page of another site that signs in without a server of its own isn't there.
