# VerticalSplit

A simple left/right layout with a draggable divider between the two panes.
The divider position can be remembered across page refreshes.

## Basic usage

Put your content in any child elements marked with the `left-pane` / `right-pane`
attributes:

```html
<div style="height: 100%">   <!-- the component fills its parent's height -->
  <lib-vertical-split storageKey="state-directory">
    <div left-pane>
      <p>Tree goes here</p>
    </div>
    <div right-pane>
      <p>Details go here</p>
    </div>
  </lib-vertical-split>
</div>
```

> The component is `height: 100%`, so the parent must give it a height
> (for example `height: 100%` or a fixed pixel value).

## Features

- **Drag the divider** to resize the panes. The drag keeps working even when the
  mouse leaves the window.
- **Double-click the divider** to reset to a 50/50 split.
- **Keyboard**: click or Tab to the divider (it gets a focus highlight), then use
  `ArrowLeft` / `ArrowRight` (±2%, hold `Shift` for ±5%).
- **Size limits**: the left pane is clamped between 15% and 85%, and each pane is
  at least 160px wide on narrow screens.
- Each pane scrolls on its own (`overflow-y: auto`), so long content stays usable.

## Inputs

| Input | Type | Description |
|---|---|---|
| `storageKey` | `string` (optional) | Persist the split position in `localStorage` under `vertical-split.<storageKey>`. Omit it to make the split resizable for the current session only. |

Notes on persistence:

- The value is saved when you finish a drag, press an arrow key, or double-click —
  not on every mouse move.
- The position is stored as a percentage, so it still fits after the browser
  window is resized.
- If `localStorage` is blocked or holds a broken value, the split silently falls
  back to 50/50.
- Use a **unique** `storageKey` per usage; two components sharing one key will
  overwrite each other's position.
