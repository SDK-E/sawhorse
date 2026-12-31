# screens

Parts for pages in a browser, on React Aria.

```tsx
<Page title="Tasks" theme={{ light: { accent: "#0a7d4f" } }}>
  <List label="Tasks">
    {tasks.map((task) => (
      <ListItem key={task.id} title={task.title} href={`/tasks/${task.id}`} />
    ))}
  </List>
</Page>
```

- `Page` brings the look when no `ThemeProvider` does. Both take `dark`, `locale`, `strings`, `navigate`.
- Parts take no styles: use the theme. Own parts use `var(--s-accent)`.
- Loading or empty: `empty={<EmptyState …>}`. Saved: `status`. Wrong: `error`.
- `@sdk-e/sawhorse-screens/live`: `Chat`, `AgentChoices`, `ActionForm`, `useList` and more, for its server.
- Charts, a board, files: copy them from `examples/`.
