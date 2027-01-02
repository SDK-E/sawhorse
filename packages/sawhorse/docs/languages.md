# Languages

A language is a file in `src/words`. Nothing is set up and nothing is imported by hand.

```ts
// src/words/en.ts
export default { hello: "Good morning", late: (tool: string) => `${tool} is late` };
```

```ts
// src/words/fr.ts
import type en from "./en.ts";
export default { hello: "Bonjour", late: (tool) => `${tool} est en retard` } satisfies Partial<typeof en>;
```

On a page, `useWords` gives them in the language of the page. On the server, `say` gives them in the language of whoever asks. What a language lacks comes from the file you import.

```tsx
import { LanguagePicker, Page, useWords } from "sawhorse/react";
import words from "../words/en.ts";

export default function Home() {
  const say = useWords(words);
  return <Page title={say.hello}><LanguagePicker /></Page>;
}
```

A larger project has a folder for each subject: `src/words/shop/en.ts` and `src/words/shop/fr.ts`.

A page loads the words of the project it belongs to and of the main one, never those of the other [joined projects](projects.md).

## Whole sentences

What you wrote in English where it is used needs no file of its own: titles of fields and actions, choices, what an agent suggests, `new SawhorseError("conflict", "This bike is sold.")`. Give the sentence and what it is in French, `{0}` for what changes:

```json
// src/words/fr.json
{ "Due at": "À rendre le", "This bike is sold.": "Ce vélo est vendu.", "Only {0} left": "Plus que {0}" }
```

What an action refuses or throws is looked up there too, whoever asks: a form, a page, another program with `accept-language`. Of what a schema refuses each sentence stands by itself: `z.number("Say how many.")`. The database and the log keep the English one.

A sentence that counts something has a form for one and for many: [One or many, in every language](helpers.md#one-or-many-in-every-language).

What the framework says itself is there in French, Spanish, German and Arabic: the parts, signing in, what a form refuses, mails. The same file changes it, or brings another language. Nobody who grew up with these four languages has read those sentences yet: let somebody do so before you go live in one of them.

## Which one somebody gets

1. The address: `/fr/prices` is the page `/prices` in French. Links on it stay in French, and search engines are told of each language.
2. What they chose with `<LanguagePicker />`.
3. What their browser asks for.
4. The usual one: the first of `languages: ["fr", "en"]` in `sawhorse.config.ts`. Without that line it is English.

When only a part of the project is translated, say where it begins: `languages: ["en", "fr"], translated: ["/shop"]`. All other pages stay in the usual language, whatever a browser asks for. When the parts have different languages, name them: `translated: { "/": ["en", "fr"], "/shop": ["en", "fr", "ar"] }`. The longest beginning counts.

Dates, numbers and money are written as where the reader lives: whoever reads English in a British browser sees 03/12/2026 for the third of December, in an American one 12/3/26. The helpers and the parts do it by themselves, `useLanguage()` stays `en`, and `useRegion()` gives `en-GB` for what you write yourself. Arabic, Hebrew, Persian and Urdu go from right to left.

## What is said later

A message goes out in the language its reader last used, not in that of whoever caused it. Give a function, and it is asked for each language:

```ts
await notify(loan.owner, () => ({ title: say(words).late(loan.tool), url: "/loans" }));
```

`{ title: "Your drill is late" }` is looked up in the sentences.
