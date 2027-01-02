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

- `Page` brings the look, or a `ThemeProvider`.
- No styles: use the theme. Own parts: `var(--s-accent)`.
- Saved: `status`. Wrong: `error`.
- `@sdk-e/sawhorse-screens/live`: `Chat`, `ActionForm`, `LoadState`, `useList` and more.
- Charts, a board: copy them from `examples/`.
