# identity

Makes a project the login of other programs: they sign their people in with it, by OpenID Connect. Projects install it beside `sawhorse`. In full: `sawhorse docs identity`.

    import { identity } from "@sdk-e/sawhorse-identity";
    export default config({ addOns: [identity({
      wiki: { name: "Wiki", back: ["https://wiki.example/callback"] },
    })] });

- `back` is where the program takes people back to, letter by letter as it says it.
- The program gets three things: the address of the project with `/api/auth` behind it, its id (`wiki`), and its secret, which stands in `.env` as `IDENTITY_WIKI_SECRET`. In development, a secret that isn't set is `secret`.
- `ours: true`: nobody is asked whether it may know them. `app: true`: an app on a phone or a computer, which has no secret.
- It learns the number of the person, `name`, `email`, and with the scope `roles` what they are here. Whoever is locked out here is so there from the next question on.
- A program that leaves the configuration gets nobody in any more.
- `/allow` asks people; a file of the project at that address takes its place.
