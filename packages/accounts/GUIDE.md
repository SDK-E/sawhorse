# accounts

Pages where people look after their account, in the frame and look of a project: `/account`, `/account/devices`, `/account/keys`, `/account/organization`.

```ts
addOns: [accounts()]
```

A page of the project at one of these addresses comes first. `Account`, `Devices`, `Keys` and `Organization` from `@sdk-e/sawhorse-accounts/react` stand in a page of one's own. So does `addPasskey(name)`, where `canPasskey()` says that the browser knows them. The rights and the data are in people: these pages only ask.
