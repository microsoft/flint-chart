# Vega-Lite chart reference

> This page is generated from the live chart-template registry (`scripts/gen-chart-reference.ts`). Do not edit it by hand — run `npm run gen:reference`.

The Vega-Lite backend serves as Flint's reference implementation and offers the broadest chart coverage. Use it when you want the most complete support for declarative charts, including axis, scale, and faceting behavior.

## What this page covers

This reference lists the 39 chart types currently supported by the Vega-Lite backend, grouped into 6 categories. Each chart entry shows:

- **Encoding channels** — the visual roles accepted in `chart_spec.encodings`, such as `x`, `y`, `color`, `size`, `column`, or `row`.
- **Options** — template-specific `chart_spec.chartProperties` keys, including control type, domain, default, availability, and description.

Use the chart type name exactly as shown in `chart_spec.chartType`.

## How to set encodings and options

Set encodings in `chart_spec.encodings` and chart-specific options in `chart_spec.chartProperties`. Option keys match the parameter names below:

```jsonc
{
  "chartType": "Bar Chart",
  "encodings": { "x": { "field": "category" }, "y": { "field": "value" } },
  "chartProperties": { "cornerRadius": 4, "stackMode": "normalize" }
}
```

The **Availability** column shows whether a parameter is `always` available or `conditional`, meaning it appears only when the data and encodings make it relevant. For example, log-scale controls appear only on wide-range axes. Non-applicable parameters are safe to pass; the assembler ignores them.

## Points

### ![](chart-icon-scatter.svg) Scatter Plot

**Encoding channels:** `x`, `y`, `color`, `size`, `shape`, `detail`, `opacity`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `opacity` | number | 0.1 – 1 (step 0.1) | `1` | always | Mark opacity. |
| `equalAxes` | undefined | undefined | `false` | always | Equal axes (1:1) |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-marginal.svg) Marginal Plot

**Encoding channels:** `x`, `y`, `color`, `size`, `shape`, `opacity`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `marginal` | choice | Density _(default)_, `histogram` (Histogram), `boxplot` (Boxplot) | — | conditional | What each margin draws along its axis: a density, a histogram or a boxplot. |
| `opacity` | number | 0.1 – 1 (step 0.1) | `1` | always | Mark opacity. |
| `equalAxes` | undefined | undefined | `false` | always | Equal axes (1:1) |
| `stackMode` | choice | Layered (default) _(default)_, `stacked` (Stacked) | — | conditional | Stacking strategy for overlapping series. |
| `bandwidth` | number | 0.05 – 2 (step 0.05) | `0` | conditional | Kernel-density bandwidth (0 = auto). |
| `binCount` | number | 5 – 50 (step 1) | `Auto` | conditional | Maximum bin cap; Auto lets the backend choose. |
| `whiskerMethod` | choice | `iqr` (Tukey (1.5 × IQR)), `minmax` (Min–Max) | `iqr` | conditional | Whiskers |
| `showOutliers` | toggle | on / off | `true` | conditional | Outliers |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-linear-regression.svg) Regression

**Encoding channels:** `x`, `y`, `size`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `regressionMethod` | choice | `linear` (Linear), `log` (Logarithmic), `exp` (Exponential), `pow` (Power), `quad` (Quadratic), `poly` (Polynomial) | `linear` | always | Regression fit method. |
| `polyOrder` | number | 2 – 10 (step 1) | `3` | always | Polynomial order for the regression fit. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-connected-scatter.svg) Connected Scatter Plot

**Encoding channels:** `x`, `y`, `order`, `color`, `detail`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-dot-plot-horizontal.svg) Ranged Dot Plot

**Encoding channels:** `x`, `y`, `color`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-strip-plot.svg) Strip Plot

**Encoding channels:** `x`, `y`, `color`, `size`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `stepWidth` | number | 10 – 100 (step 5) | `20` | always | Jitter spread width. |
| `pointSize` | number | 0 – 150 (step 5) | `0` | always | Point or marker size. |
| `opacity` | number | 0 – 1 (step 0.1) | `0` | always | Mark opacity. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

## Bars

### ![](chart-icon-column.svg) Bar Chart

**Encoding channels:** `x`, `y`, `color`, `detail`, `opacity`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `cornerRadius` | number | 0 – 15 (step 1) | `0` | always | Corner radius for supported marks. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `xAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the x-axis as a continuous time scale or discrete bands. |
| `yAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the y-axis as a continuous time scale or discrete bands. |
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-column-grouped.svg) Grouped Bar Chart

**Encoding channels:** `x`, `y`, `group`, `color`, `detail`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `dodge` | choice | `auto` (Auto), `local` (Local (compact)), `global` (Global (aligned)) | `auto` | conditional | Dodge |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-column-stacked.svg) Stacked Bar Chart

**Encoding channels:** `x`, `y`, `color`, `detail`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `stackMode` | choice | Stacked (default) _(default)_, `normalize` (Normalize (100%)), `center` (Center) | — | conditional | Stacking strategy for overlapping series. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-lollipop.svg) Lollipop Chart

**Encoding channels:** `x`, `y`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `dotSize` | number | 20 – 300 (step 10) | `80` | always | Size of the dot mark. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `xAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the x-axis as a continuous time scale or discrete bands. |
| `yAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the y-axis as a continuous time scale or discrete bands. |
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-waterfall.svg) Waterfall Chart

**Encoding channels:** `x`, `y`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `cornerRadius` | number | 0 – 8 (step 1) | `0` | always | Corner radius for supported marks. |
| `totals` | choice | `auto` (Auto), `none` (None), `first` (First), `last` (Last), `both` (Both) | `auto` | conditional | Totals |
| `showValueLabels` | toggle | on / off | `false` | always | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

### ![](chart-icon-gantt.svg) Gantt Chart

**Encoding channels:** `y`, `x`, `x2`, `color`, `detail`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `taskHeight` | number | 40 – 90 (step 5) | `70` | always | Task bar height as a percentage of each row. |
| `cornerRadius` | number | 0 – 8 (step 1) | `2` | always | Corner radius for supported marks. |
| `intervalLabels` | toggle | on / off | `false` | always | Text shown on task intervals. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-bullet.svg) Bullet Chart

**Encoding channels:** `y`, `x`, `goal`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

## Distributions

### ![](chart-icon-histogram.svg) Histogram

**Encoding channels:** `x`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `binCount` | number | 5 – 50 (step 1) | `Auto` | always | Maximum bin cap; Auto lets the backend choose. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

### ![](chart-icon-density.svg) Density Plot

**Encoding channels:** `x`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `bandwidth` | number | 0.05 – 2 (step 0.05) | `0` | always | Kernel-density bandwidth (0 = auto). |
| `opacity` | number | 0.1 – 1 (step 0.1) | `0.7` | conditional | Mark opacity. |
| `stackMode` | choice | Stacked (default) _(default)_, `normalize` (Normalize (100%)), `layered` (Layered (overlap)) | — | conditional | Stacking strategy for overlapping series. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

### ![](chart-icon-ridgeline.svg) Ridgeline Plot

**Encoding channels:** `x`, `y`, `color`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `overlap` | number | 0.5 – 4 (step 0.1) | `1.8` | always | How many baselines up the tallest ridge reaches; above 1 the ridges overlap. |
| `interpolate` | choice | Default (linear) _(default)_, `linear` (Linear), `monotone` (Monotone (smooth)), `step` (Step), `step-before` (Step Before), `step-after` (Step After), `basis` (Basis (smooth)) | — | always | Line or area interpolation method. |
| `opacity` | number | 0.1 – 1 (step 0.1) | `0.5` | always | Mark opacity. |
| `order` | choice | As given _(default)_, `mean` (By mean (highest on top)), `reverse` (Reversed) | — | always | Which order the ridges stand in: as given (a quantitative series lowest at the front), by their mean with the highest on top, or reversed. |
| `tailCut` | number | 0 – 0.2 (step 0.01) | `0` | always | Trim each ridge to where its density is at least this share of its own peak (0 = full extent). |
| `colorBy` | choice | One colour _(default)_, `series` (By series), `x` (By x value) | — | always | Fill each ridge by its series, or with a ramp along the x axis. |
| `perspective` | toggle | on / off | `false` | always | Stand the ridges on a floor seen in perspective; skew, tilt and overlap left unset are planned so the depth takes about 40% of the plot’s width and more of its height as ridges are added. |
| `skew` | number | 0 – 0.4 (step 0.01) | `0` | always | Shift the ridges behind the front one leftwards by this share of the x range, for a perspective view. |
| `tilt` | number | 0 – 6 (step 0.1) | `0` | always | Raise the x axis by this many baselines across its range, so the floor is seen in perspective. |
| `markAt` | toggle | on / off | `false` | always | Dot and label each ridge’s value at the x ticks inside the range, joined across the ridges by a dashed line; an agent may pass a list of x values instead. |
| `valueMax` | number | 0 – 1000 (step 0.1) | `0` | conditional | In perspective: the value a ridge’s full overlap height stands for, read on the value axis at the back-left corner (0 = the tallest peak). |
| `bandwidth` | number | 0.05 – 2 (step 0.05) | `0` | conditional | Kernel-density bandwidth (0 = auto). |

### ![](chart-icon-ecdf.svg) ECDF Plot

**Encoding channels:** `x`, `color`, `detail`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `showPoints` | toggle | on / off | `false` | always | Overlay point markers on the line. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-violin.svg) Violin Plot

**Encoding channels:** `x`, `y`, `color`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `bandwidth` | number | 0.05 – 2 (step 0.05) | `0` | always | Kernel-density bandwidth (0 = auto). |
| `showPoints` | toggle | on / off | `false` | always | Overlay point markers on the line. |
| `showMedian` | toggle | on / off | `false` | always | Median rule |
| `showContour` | toggle | on / off | `false` | always | Contour |
| `widths` | choice | `auto` (Auto), `area` (Equal area), `band` (Fill band) | `auto` | always | Widths |
| `medianWidth` | number | 0.2 – 1 (step 0.05) | `0.6` | conditional | Median width |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

### ![](chart-icon-box-plot.svg) Boxplot

**Encoding channels:** `x`, `y`, `color`, `opacity`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `whiskerMethod` | choice | `iqr` (Tukey (1.5 × IQR)), `minmax` (Min–Max) | `iqr` | always | Whiskers |
| `showPoints` | toggle | on / off | `false` | conditional | Overlay point markers on the line. |
| `showOutliers` | toggle | on / off | `true` | conditional | Outliers |
| `dodge` | choice | `auto` (Auto), `local` (Local (compact)), `global` (Global (aligned)) | `auto` | conditional | Dodge |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-pyramid.svg) Pyramid Chart

**Encoding channels:** `x`, `y`, `color`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-candlestick.svg) Candlestick Chart

**Encoding channels:** `x`, `open`, `high`, `low`, `close`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

## Lines & Areas

### ![](chart-icon-line.svg) Line Chart

**Encoding channels:** `x`, `y`, `color`, `strokeDash`, `detail`, `opacity`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `interpolate` | choice | Default (linear) _(default)_, `linear` (Linear), `monotone` (Monotone (smooth)), `step` (Step), `step-before` (Step Before), `step-after` (Step After), `basis` (Basis (smooth)), `cardinal` (Cardinal), `catmull-rom` (Catmull-Rom) | — | always | Line or area interpolation method. |
| `showPoints` | toggle | on / off | `false` | always | Overlay point markers on the line. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |
| `xAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the x-axis as a continuous time scale or discrete bands. |
| `yAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the y-axis as a continuous time scale or discrete bands. |

### Sparkline

**Encoding channels:** `x`, `y`, `color`, `detail`, `row`, `column`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `interpolate` | choice | Default (linear) _(default)_, `linear` (Linear), `monotone` (Monotone (smooth)), `step` (Step), `step-before` (Step Before), `step-after` (Step After), `basis` (Basis (smooth)), `cardinal` (Cardinal), `catmull-rom` (Catmull-Rom) | — | always | Line or area interpolation method. |
| `baseline` | choice | `mean` (Average), `zero` (Zero), `median` (Median), `none` (None) | `mean` | always | Reference line |
| `trendWidth` | number | 80 – 600 (step 10) | `240` | always | Sparkline width |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-bump.svg) Bump Chart

**Encoding channels:** `x`, `y`, `color`, `detail`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `interpolate` | choice | Default (linear) _(default)_, `linear` (Linear), `monotone` (Monotone (smooth)), `step` (Step), `step-before` (Step Before), `step-after` (Step After), `basis` (Basis (smooth)), `cardinal` (Cardinal), `catmull-rom` (Catmull-Rom) | — | always | Line or area interpolation method. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-slope.svg) Slope Chart

**Encoding channels:** `x`, `y`, `color`, `detail`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `showPoints` | toggle | on / off | `true` | always | Overlay point markers on the line. |
| `showText` | toggle | on / off | `false` | always | Values |
| `showSeriesInLabel` | toggle | on / off | `false` | conditional | Name in label |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

### ![](chart-icon-area.svg) Area Chart

**Encoding channels:** `x`, `y`, `color`, `opacity`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `interpolate` | choice | Default (linear) _(default)_, `linear` (Linear), `monotone` (Monotone (smooth)), `step` (Step), `step-before` (Step Before), `step-after` (Step After), `basis` (Basis (smooth)), `cardinal` (Cardinal), `catmull-rom` (Catmull-Rom) | — | always | Line or area interpolation method. |
| `opacity` | number | 0.1 – 1 (step 0.1) | `0.7` | conditional | Mark opacity. |
| `stackMode` | choice | Stacked (default) _(default)_, `normalize` (Normalize (100%)), `center` (Center), `layered` (Layered (overlap)) | — | conditional | Stacking strategy for overlapping series. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `xAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the x-axis as a continuous time scale or discrete bands. |
| `yAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the y-axis as a continuous time scale or discrete bands. |

### ![](chart-icon-streamgraph.svg) Streamgraph

**Encoding channels:** `x`, `y`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `interpolate` | choice | Default (linear) _(default)_, `linear` (Linear), `monotone` (Monotone (smooth)), `step` (Step), `step-before` (Step Before), `step-after` (Step After), `basis` (Basis (smooth)), `cardinal` (Cardinal), `catmull-rom` (Catmull-Rom) | — | always | Line or area interpolation method. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

### ![](chart-icon-range-area.svg) Range Area Chart

**Encoding channels:** `x`, `y`, `y2`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `interpolate` | choice | Default (linear) _(default)_, `linear` (Linear), `monotone` (Monotone (smooth)), `step` (Step), `step-before` (Step Before), `step-after` (Step After), `basis` (Basis (smooth)) | — | always | Line or area interpolation method. |
| `opacity` | number | 0.1 – 1 (step 0.1) | `0.5` | always | Mark opacity. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

## Circular

### ![](chart-icon-pie.svg) Pie Chart

**Encoding channels:** `size`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `innerRadius` | number | 0 – 100 (step 5) | `0` | always | Inner radius as a percentage of the outer radius. |
| `sortSlices` | choice | `none` (Data order), `descending` (Largest first), `ascending` (Smallest first) | `none` | always | Sort slices |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-doughnut.svg) Donut Chart

**Encoding channels:** `size`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `innerRadius` | number | 0 – 100 (step 5) | `50` | always | Inner radius as a percentage of the outer radius. |
| `sortSlices` | choice | `none` (Data order), `descending` (Largest first), `ascending` (Smallest first) | `none` | always | Sort slices |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-rose.svg) Rose Chart

**Encoding channels:** `x`, `y`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `padAngle` | number | 0 – 0.1 (step 0.005) | `0` | always | Angular gap between radial segments. |
| `alignment` | choice | `left` (Left (default)), `center` (Center) | — | always | Segment alignment for radial charts. |
| `sortSlices` | choice | `none` (Data order), `descending` (Largest first), `ascending` (Smallest first) | `none` | always | Sort slices |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `showValueLabels` | toggle | on / off | `false` | conditional | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |

### ![](chart-icon-radar.svg) Radar Chart

**Encoding channels:** `x`, `y`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `filled` | toggle | on / off | `true` | always | Fill the enclosed radar area. |
| `fillOpacity` | number | 0 – 0.5 (step 0.1) | `0.15` | always | Fill opacity for the area or region. |
| `strokeWidth` | number | 0.5 – 4 (step 0.5) | `1.5` | always | Line stroke width. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `logScale_x` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the x-axis. |
| `logScale_y` | toggle | on / off | `false` | conditional | Use a log/symlog scale on the y-axis. |
| `includeZero_x` | toggle | on / off | `false` | conditional | Anchor the x-axis at zero. |
| `includeZero_y` | toggle | on / off | `false` | conditional | Anchor the y-axis at zero. |
| `zeroLine_x` | toggle | on / off | `false` | conditional | Zero line X |
| `zeroLine_y` | toggle | on / off | `false` | conditional | Zero line Y |

## Tables & Maps

### ![](chart-icon-heat-map.svg) Heatmap

**Encoding channels:** `x`, `y`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `showValueLabels` | toggle | on / off | `false` | always | Print the numbers on the marks. Seeded from the theme’s own habit at this density; withheld when the marks are too dense to read. On a stacked bar each segment prints its own value, centred in the segment — or its share, where the stack is normalized. Printed values are rounded to about three significant figures, with a k/M suffix once the numbers get long — but never so far that two different marks print the same number, or a value that is not zero prints as zero, so the mark carries a number rather than a transcription. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |
| `xAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the x-axis as a continuous time scale or discrete bands. |
| `yAxisType` | choice | `temporal` (Temporal), `nominal` (Discrete) | — | conditional | Interpret the y-axis as a continuous time scale or discrete bands. |

### ![](chart-icon-calendar.svg) Calendar Heatmap

**Encoding channels:** `x`, `color`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `cornerRadius` | number | 0 – 8 (step 1) | `2` | always | Corner radius for supported marks. |

### ![](chart-icon-bar-table.svg) Bar Table

**Encoding channels:** `y`, `x`, `color`, `column`, `row`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `maxRows` | number | 5 – 100 (step 1) | `20` | always | Maximum number of table rows to display. |
| `showPercent` | toggle | on / off | `false` | conditional | Show each value as a percentage of the total. |
| `independentYAxis` | toggle | on / off | `false` | conditional | Use independent y-scales for facets. |

### ![](chart-icon-kpi-card.svg) KPI Card

**Encoding channels:** `metric`, `value`, `goal`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `layout` | choice | `horizontal` (Horizontal), `vertical` (Vertical), `grid` (Grid) | `grid` | always | Layout |
| `style` | toggle | on / off | `true` | always | Card style |
| `behindThreshold` | number | 0 – 1 (step 0.05) | `0.5` | conditional | Behind threshold |

### Table

**Encoding channels:** _none_

_No template-specific parameters._

### ![](chart-icon-world-map.svg) Map

**Encoding channels:** `longitude`, `latitude`, `color`, `size`, `shape`, `opacity`, `order`, `detail`, `strokeWidth`, `text`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `region` | choice | `auto` (Auto-detect), `us` (United States), `world` (World) | `auto` | always | Region |
| `boundaries` | choice | `world-bank` (World Bank (official)), `natural-earth` (Natural Earth (de facto)), or a file { url | values, feature?, ids? (iso-numeric, iso3, iso2, fips, as-is), key?, disputed?, attribution? } | `world-bank` | conditional | Boundaries |
| `projection` | choice | `default` (Default), `mercator` (Mercator), `equalEarth` (Equal Earth), `orthographic` (Orthographic (Globe)), `stereographic` (Stereographic), `conicEqualArea` (Conic Equal Area), `conicEquidistant` (Conic Equidistant), `azimuthalEquidistant` (Azimuthal Equidistant), `mollweide` (Mollweide) | `default` | conditional | Projection |
| `projectionCenter` | choice | Default _(default)_, `0,0` (World (Atlantic) [0, 0]), `150,0` (World (Pacific) [150, 0]), `105,35` (China [105, 35]), `-98,39` (USA [-98, 39]), `10,50` (Europe [10, 50]), `138,36` (Japan [138, 36]), `78,22` (India [78, 22]), `-52,-14` (Brazil [-52, -14]), `134,-25` (Australia [134, -25]), `100,60` (Russia [100, 60]), `20,0` (Africa [20, 0]), `45,28` (Middle East [45, 28]), `115,5` (Southeast Asia [115, 5]), `-60,-15` (South America [-60, -15]), `-100,45` (North America [-100, 45]), `-2,54` (UK [-2, 54]), `10,51` (Germany [10, 51]), `2,47` (France [2, 47]), `128,36` (Korea [128, 36]), or any [longitude, latitude] in degrees | — | conditional | Center |
| `fit` | choice | `auto` (Auto: the country, the region, or the continent the data covers), `data` (The data, padded), `continent` (The data’s continents), `whole` (Whole map) | `auto` | conditional | Frame |
| `mapStyle` | choice | `auto` (From the theme), `light` (Light), `muted` (Muted), `atlas` (Atlas (blue water, paper land)), `dark` (Dark), `minimal` (Minimal (outlines)), or a style of your own { base? (auto, light, muted, atlas, dark, minimal), sea?, land?, coast?, border?, noData?, graticule?, disputed? } in CSS colours | `auto` | always | Map style |
| `graticule` | toggle | on / off | `false` | always | Graticule |
| `borderWidth` | number | 0 – 2 (step 0.1) | — | always | Border width |
| `arrows` | toggle | on / off | `true` | conditional | Arrows |
| `curve` | choice | `auto` (Auto: arcs between stops, great circles on a globe or along a track), `arc` (Arcs, bowed left of travel), `great-circle` (Great circles), `straight` (Straight (constant bearing)) | `auto` | conditional | Route curve |
| `opacity` | number | 0.1 – 1 (step 0.1) | `1` | always | Mark opacity. |

### ![](chart-icon-us-map.svg) Choropleth

**Encoding channels:** `id`, `color`, `detail`, `text`

| Parameter | Control | Domain | Default | Availability | Description |
|---|---|---|---|---|---|
| `region` | choice | `auto` (Auto-detect), `us` (United States), `world` (World) | `auto` | always | Region |
| `keyType` | choice | `auto` (Auto-detect), `iso3` (ISO 3166-1 alpha-3 (USA)), `iso2` (ISO 3166-1 alpha-2 (US)), `iso-numeric` (ISO 3166-1 numeric (840)), `country-name` (Country name), `us-state` (US state name or USPS code), `fips` (US FIPS code (state or county)) | `auto` | always | Region key |
| `level` | choice | `state` (States), `county` (Counties (FIPS ids)), `auto` (Zoom: states, then counties) | `state` | conditional | Level |
| `boundaries` | choice | `world-bank` (World Bank (official)), `natural-earth` (Natural Earth (de facto)), or a file { url | values, feature?, ids? (iso-numeric, iso3, iso2, fips, as-is), key?, disputed?, attribution? } | `world-bank` | conditional | Boundaries |
| `projection` | choice | `default` (Default), `mercator` (Mercator), `equalEarth` (Equal Earth), `orthographic` (Orthographic (Globe)), `stereographic` (Stereographic), `conicEqualArea` (Conic Equal Area), `conicEquidistant` (Conic Equidistant), `azimuthalEquidistant` (Azimuthal Equidistant), `mollweide` (Mollweide) | `default` | conditional | Projection |
| `projectionCenter` | choice | Default _(default)_, `0,0` (World (Atlantic) [0, 0]), `150,0` (World (Pacific) [150, 0]), `105,35` (China [105, 35]), `-98,39` (USA [-98, 39]), `10,50` (Europe [10, 50]), `138,36` (Japan [138, 36]), `78,22` (India [78, 22]), `-52,-14` (Brazil [-52, -14]), `134,-25` (Australia [134, -25]), `100,60` (Russia [100, 60]), `20,0` (Africa [20, 0]), `45,28` (Middle East [45, 28]), `115,5` (Southeast Asia [115, 5]), `-60,-15` (South America [-60, -15]), `-100,45` (North America [-100, 45]), `-2,54` (UK [-2, 54]), `10,51` (Germany [10, 51]), `2,47` (France [2, 47]), `128,36` (Korea [128, 36]), or any [longitude, latitude] in degrees | — | conditional | Center |
| `fit` | choice | `auto` (Auto: the country, the region, or the continent the data covers), `data` (The data, padded), `continent` (The data’s continents), `whole` (Whole map) | `auto` | conditional | Frame |
| `classes` | choice | `auto` (Auto (quantiles; round steps when diverging)), `quantile` (Quantiles (equal counts)), `equal` (Equal round steps), `jenks` (Natural breaks (Jenks)), `continuous` (Continuous) | `auto` | conditional | Classes |
| `classCount` | number | 3 – 9 (step 1) | `5` | conditional | Class count |
| `mapStyle` | choice | `auto` (From the theme), `light` (Light), `muted` (Muted), `atlas` (Atlas (blue water, paper land)), `dark` (Dark), `minimal` (Minimal (outlines)), or a style of your own { base? (auto, light, muted, atlas, dark, minimal), sea?, land?, coast?, border?, noData?, graticule?, disputed? } in CSS colours | `auto` | always | Map style |
| `graticule` | toggle | on / off | `false` | always | Graticule |
| `borderWidth` | number | 0 – 2 (step 0.1) | — | always | Border width |
