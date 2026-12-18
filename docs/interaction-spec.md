# Declarative spec

Use `interaction_spec` to make a Flint chart interactive with preset behaviors, without writing a custom handler.

Start with [Introduction](interaction-introduction.md) for the interaction model. For events and chart updates, see [Components](interaction-components.md). To use preset factories or define bespoke handlers, see [Programming API](interaction-api.md).

> Interactions run on the Vega-Lite interactive surface. Static assemblers do not execute them; `validateChart` reports `interaction_spec` as ignored for static backends; when the spec holds a `playback` entry, the warning adds that the static chart draws every value of its field at once.

`interaction_spec` sits beside `chart_spec` and `theme_spec` in a `ChartAssemblyInput`. The chart spec says **what the chart means**. The theme spec says **how it looks**. The interaction spec says **how it behaves** when a reader clicks, hovers, drags, or presses a key.

Choose presets such as `click-highlight` or `navigate`, each with its own options. No custom handler is required: Flint mounts the presets the chart can honour and reports the ones it cannot.

> For agents: the [interaction-author skill](https://github.com/microsoft/flint-chart/blob/main/agent-skills/flint-interaction-author/SKILL.md) covers behaviour on a chart: presets as one valid `interaction_spec`, the `ChartUpdate` an application or an agent applies to a mounted chart, reading the chart state, linking charts, and bespoke interactions. The MCP server serves it as `flint://interaction-skill`.

## Shape

```json
{
  "chart_spec": { "chartType": "Bar Chart", "encodings": { "x": "country", "y": "gdp", "color": "region" } },
  "interaction_spec": {
    "interactions": [
      { "type": "click-highlight" },
      { "type": "legend-toggle" },
      { "type": "navigate", "options": { "axes": "y", "pan": false, "reset": ["double-click", "escape"] } }
    ]
  }
}
```

| Key | Meaning |
|---|---|
| `interactions` | One entry per interaction, in the order they are mounted. |
| `interactions[].type` | The preset that makes the interaction. It is also the interaction's default `id`. |
| `interactions[].id` | Optional. Names the interaction when a chart uses the same preset twice, and names it in the `flint-interaction` event. |
| `interactions[].options` | The preset's own options, always nested under `options`. Never put an option beside `type`. |
| `assistedTargeting` | Optional. Pointer acquisition that snaps to a nearby mark. `false` requires direct hits; an object sets `maxDistance`, `indicator`, `details`. |
| `keyboardTargeting` | Optional. Lets a reader move between marks with the keyboard. For a full semantic walk of the chart, add the `accessible-navigation` preset instead; the two are not combined, and `keyboardTargeting` is ignored when the preset is present. |

An entry has no string shorthand: `"click-highlight"` alone is rejected, `{ "type": "click-highlight" }` is the smallest form.

State is not part of the spec. What the chart shows now, an emphasis, a note, a viewport, an order, arrives as a `ChartUpdate` through the surface (`applyUpdate`, `setUpdates`) or as the `updates` option of `mountChart()`. The MCP tools take the same list as an `updates` argument beside the input.

## The presets

| Type | What the reader does | Needs from the chart | Default reset |
|---|---|---|---|
| `click-highlight` | Clicks a mark, legend item, or axis label to emphasise it and mute the rest. | elements | click-none, escape |
| `click-group-focus` | Clicks a mark to emphasise every mark in its group (`groupBy`). | elements | click-none, escape |
| `hover-group-focus` | Hovers a mark to bring out its group (`groupBy` required). `emphasis`: `"auto"` (default) widens a line and dims the rest of a point, bar, or slice chart; `"highlight"` never dims; `"spotlight"` always does. | elements | none |
| `click-annotate` | Clicks a mark to pin an annotation with its value. | elements | click-none, escape |
| `context-activate` | Right-clicks or long-presses to hand the host a context target. | elements | none |
| `long-press` | Holds a mark to activate it. | elements | click-none, escape |
| `double-activate` | Double-clicks a mark to activate it. | elements | click-none, escape |
| `inspect` | Moves over the plot to read the nearest mark's values. | elements | none |
| `inspect-index` | Moves over the plot to read every series at one x position (`seriesBy` for a single series, `displayValue` for value-guide labels). | index axis | escape |
| `select` | Drags a rectangle to emphasise the marks inside. | elements, cartesian region | click-none, escape |
| `lasso-select` | Draws a freehand region to emphasise the marks inside. | elements, cartesian region | click-none, escape |
| `brush-x`, `brush-y` | Drags an interval along one axis; on a polar chart the x brush is an angular sector. | elements, cartesian region | click-none, escape |
| `brush-angle` | Drags an angular sector on a pie, donut, rose, or radar chart. | elements, angular region | click-none, escape |
| `linked-brush` | Brushes marks to highlight the same groups elsewhere (`groupBy` required). | elements, cartesian region | click-none, escape |
| `brush-zoom` | Drags a rectangle to zoom into it (`axes`). | navigation | double-click, escape |
| `navigate` | Drags to pan and scrolls or pinches to zoom continuous axes (`axes`, `pan`, `domainGuard`). | navigation | double-click |
| `legend-toggle` | Clicks a legend item to hide or restore its series. | discrete legend | none |
| `filter-controls` | Draws one row of controls per field under the chart (pills, a segmented bar, a searchable dropdown, a slider, a range, a switch); they remove the rows that fail, or mute them with `mode: "highlight"` (`fields`, `mode`, `placement`, `render`, `initial`, `dimOpacity`). The state is reported as `state.filters`. Use it for one or two listed fields the chart does not encode, and only when the reader should narrow the data. In filter mode it is dropped on a scrolling category axis outside Vega-Lite. | none | none |
| `playback` | Plays one field: the chart shows one of its values at a time, and a play and pause button under it steps through them on a timer, moving at one speed between values. A scrubber steps by hand where the values have an order (numbers, dates); otherwise the field gets the buttons or the list a filter field gets (`field` required, `interval`, `loop`, `axes`, `initial`, `label`, `placement`, `render`). The value shown is reported in `state.filters`, and `dispatch(id, { value })` shows one from code. The chart mounts paused. Use it for a field the chart does not encode whose values are versions of the same chart: a year, a scenario. It is dropped with a warning when the data lacks the field or has one value of it, when an earlier control holds the field, or when the field is the x of a line or area. | none | none |
| `context-menu` | Lets the reader pick marks with one `gesture` (`rectangle` by default, `lasso`, `brush-x`, `brush-y`, `click`, `right-click`, `long-press`) and opens a menu of host actions beside them; picking one emits `menu-select` with the item's id as `item` and the picked marks as the target. A rectangle or brush stays on screen to move or resize (`items` required, `gesture`, `dimOpacity`, `reset`, `render`). | elements, cartesian region | click-none, escape |
| `axis-highlight` | Clicks a discrete axis label to emphasise its category. | discrete axis | click-none, escape |
| `drag-reorder` | Drags a discrete axis label to change the category order. | reorderable axis | none |
| `accessible-navigation` | Tabs into the chart and walks titles, axes and their labels, legends and their items, facet headers, series, and marks with the keyboard. Each step names the element and what it represents, and emphasises its data (`emphasis`, `caption`, `sections`, `maxFields`). | elements | none |

The option names are the ones the matching factory in `flint-chart/interactive` accepts. `InteractionPresetSpec` in that entry gives the precise shape per type for TypeScript callers.

For `inspect-index`, the value guides carry labels inside the plot, rather than on the axis.
Labels reflect the current interpolated scale value; labels and value guides inherit the
rendered series colour. Nearby labels stagger along their guides to avoid overlap. Labels are
on by default; `options.displayValue: false` hides them. Setting `guide: false` hides both the
guides and their labels.

A viewport a gesture commits, and a reset, animate over 300 ms. Every preset takes `"transition": { "duration": ms }` for the changes it commits, its reset included, and `interaction_spec.transition` sets the chart's own default; `false` or `{ "duration": 0 }` jumps. The duration is the time what stays takes to move; rows that fade out or in add half of it each. The chart's own transition also takes `"reveal": true`, which animates the first paint (each mark built from its own zero, in the order the data has), or `"reveal": { "by": field }`, which brings that field's values in one group after another. Data that plays over time is the `playback` preset: an entry of its own, not a key of the transition. Panning and wheel zooming follow the pointer and never animate.

## Reset gestures

Every preset that keeps state accepts `reset`, a list of the gestures that return it to neutral:

| Gesture | Meaning |
|---|---|
| `click-none` | A click whose hit resolves to no chart element: empty plot, margin, background. |
| `double-click` | A double-click anywhere on the chart. |
| `escape` | The Escape key, while the chart has focus. A chart with an `escape` reset takes focus when the reader presses on it, so Escape reaches the last chart touched and no other. |

A gesture resets only the interactions whose list holds it, each by its own id. Host updates applied through the surface are never reset by a gesture. A preset that keeps nothing (`hover-group-focus`, `inspect`, `context-activate`) has no `reset`, and the resolver rejects one.

## What a chart type supports

Each chart type declares the properties it offers: marks that resolve to data, a drag region, navigable axes, a reorderable axis, a discrete legend, discrete axis labels, an index axis. Each preset declares the properties it needs. A preset is supported when the chart type offers everything it needs.

Two places show the answer:

- The MCP tool `list_chart_types` returns `interactions` per chart type.
- The MCP tool `list_interaction_presets` describes each preset, what it needs, and the options it accepts; `chartType` narrows it to one chart type.
- The Interactions lab's **Coverage** tab shows every chart type against every preset.

The data can still remove a preset at mount. A bar chart supports `legend-toggle`, but a bar chart with no colour field has no legend to toggle. `navigate` needs a continuous, unfaceted axis. `drag-reorder` needs a discrete axis in the bound encodings.

## Warnings

An entry the chart cannot honour is **dropped with a warning**, and the chart still renders. The message names the interaction, what it needed, and the chart type:

```
Interaction "legend-toggle" requires a discrete legend; Bar Chart has none. The interaction was dropped.
```

### When two interactions share a trigger

A trigger is one gesture on one kind of hit: a click on a legend item, a drag on the plot, a double-click. Two entries can ask for the same trigger:

| Trigger | Who asks for it |
|---|---|
| the navigation slot | every `navigate` |
| the region drag slot | `select`, `lasso-select`, the brushes, `linked-brush`, `brush-zoom` |
| the element drag slot | `drag-reorder` |
| the plot drag | every region drag, `drag-reorder`, and `navigate` with pan on |
| the double-click | `double-activate`, and any entry whose `reset` holds `double-click` |
| legend clicks | `legend-toggle`, `click-highlight`, `inspect-index` with a series switch |
| axis label clicks | `axis-highlight`, `click-highlight` |
| mark clicks with retained focus | `click-highlight`, `click-group-focus` |

One trigger has one owner. When exactly one of the two can give the trigger up and keep the rest, it does, and an `info` warning says so. Today only `click-highlight` can, one target at a time:

```
Interaction "click-highlight" yields legend clicks to "legend-toggle".
```

Otherwise the later entry yields whole and is dropped with a warning, and a spec entry always yields to a code definition. Two code definitions that share a trigger throw.

Two options avoid a conflict before it happens. `click-highlight` takes `targets`, so `{ "type": "click-highlight", "options": { "targets": ["mark"] } }` never asks for the legend or the axis. `navigate` takes `reset`, so `reset: ["escape"]` lets `double-activate` keep the double-click.

Where to read the warnings:

- `validateChart(input, 'vegalite')` returns them before anything renders, with a malformed spec reported as an `invalid_interaction_spec` error.
- `mountChart(container, input)` exposes them on `surface.warnings` and logs them once to the console.
- The MCP tool `validate_chart` returns the same list.

A malformed entry is an error, not a drop: an unknown `type`, an option outside `options`, an `id` inside `options`, a missing required option such as `groupBy`, an unknown or unsupported `reset` gesture, or a duplicate `id`. The mount fails with the same message.

## Where it runs

`mountChart()` reads `interaction_spec` from the input. The MCP `show` card mounts the same surface, so an agent can ask for behaviour in the same JSON that asks for the chart. The site's editor and gallery mount from the spec too.

