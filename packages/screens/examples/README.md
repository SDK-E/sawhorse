# Examples to copy

These parts are not in the package. Copy the file you need into your project and change it as you like: it is yours then. In a project made with the framework, write `sawhorse/react` in place of `@sdk-e/sawhorse-screens`.

They are built on the same two things as the package: React Aria for what one presses, and the colors and sizes of your theme, as `var(--s-accent)`.

| You need                                                  | File                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| One large number                                          | `stat.tsx`                                                                                         |
| A few bars, or how a whole is shared out                  | `bar-chart.tsx`                                                                                    |
| Where something stands on its way                         | `stepper.tsx`, `segmented-progress.tsx`                                                            |
| Two versions side by side, or one after another           | `diff-view.tsx` (takes `diff`), `timeline-slider.tsx`                                              |
| An invoice on the screen                                  | `document-view.tsx`                                                                                |
| Filters one can read as a sentence                        | `sentence-form.tsx`                                                                                |
| On or off, an hour, two days, files, a choice by picture  | `switch.tsx`, `time-field.tsx`, `date-range-picker.tsx`, `file-upload.tsx`, `tile-select.tsx`      |
| Before something that can't be taken back                 | `alert-dialog.tsx`, `hold-button.tsx`                                                              |
| The way back after it                                     | `undo-toast.tsx`                                                                                   |
| Pictures and faces                                        | `image.tsx`, `avatar.tsx`                                                                          |
| What an agent may do, and what it made                    | `permission-card.tsx`, `ai-content.tsx`, `info-popover.tsx`                                        |
| Free hours of rooms, courts or people, to press and book     | `booking-calendar.tsx`                                                                             |
| A list with its detail beside it, a board, a week, a talk | `split-view.tsx` (takes `react-resizable-panels`), `board.tsx`, `week-view.tsx`, `chat-screen.tsx` |
| What to do with the chosen lines of a list                | `selection-bar.tsx`                                                                                |
| Movement when something changes                           | `transition.tsx`                                                                                   |
| A headline whose lines fill the page                      | `fitted-heading.tsx`                                                                               |
