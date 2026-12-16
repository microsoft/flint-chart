// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleCanvasXpress } from '../src';
import { labelRowFit } from '../src/canvasxpress/assemble';
import { BACKEND_MIN_LABEL_SIZE } from '../src/core/backend-frame';
import { genClusteredHeatmapTests, genOncoprintTests, genUpSetTests } from '../src/test-data';
import type { TestCase } from '../src/test-data/types';

function toInput(tc: TestCase, size: { width: number; height: number }) {
  const encodings: Record<string, string> = {};
  for (const [channel, item] of Object.entries(tc.encodingMap)) {
    const field = tc.fields.find((f) => f.id === (item as any).fieldID);
    if (field) encodings[channel] = field.name;
  }
  const semantic_types: Record<string, string> = {};
  for (const [name, meta] of Object.entries(tc.metadata)) semantic_types[name] = meta.semanticType;
  return {
    data: { values: tc.data },
    semantic_types,
    chart_spec: { chartType: tc.chartType, encodings, baseSize: size },
  } as any;
}

describe('CanvasXpress labelled rows', () => {
  it('keeps the height and the planned label when the rows fit', () => {
    expect(labelRowFit({ count: 10, share: 0.5 }, 400, 11, 800)).toEqual({ height: 400, fontSize: 11 });
  });

  it('grows the canvas to give each row a line of the planned label', () => {
    expect(labelRowFit({ count: 20, share: 0.5 }, 400, 11, 800)).toEqual({ height: 528, fontSize: 11 });
  });

  it('shrinks the label past the ceiling, never below the minimum', () => {
    const capped = labelRowFit({ count: 40, share: 0.5 }, 400, 11, 600);
    expect(capped.height).toBe(600);
    expect(capped.fontSize).toBe(BACKEND_MIN_LABEL_SIZE);
    expect(labelRowFit({ count: 100, share: 0.5 }, 400, 11, 600).fontSize).toBe(BACKEND_MIN_LABEL_SIZE);
  });

  it('sets the Oncoprint gene labels and grows its canvas', () => {
    const spec = assembleCanvasXpress(toInput(genOncoprintTests()[0], { width: 380, height: 260 })) as any;
    expect(spec._labelRows.count).toBe(20);
    expect(spec._height).toBeGreaterThan(260);
    expect(spec.config.autoScaleFont).toBe(false);
    expect(spec.config.smpTextFontSize).toBeGreaterThanOrEqual(BACKEND_MIN_LABEL_SIZE);
  });

  it('caps the Clustered Heatmap growth at the stretch ceiling', () => {
    const spec = assembleCanvasXpress(toInput(genClusteredHeatmapTests()[0], { width: 380, height: 260 })) as any;
    expect(spec._labelRows.count).toBe(30);
    expect(spec._height).toBeLessThanOrEqual(260 * 2);
    expect(spec.config.smpTextFontSize).toBe(BACKEND_MIN_LABEL_SIZE);
  });

  it('gives UpSet the planned fonts and keeps its size', () => {
    const spec = assembleCanvasXpress(toInput(genUpSetTests()[0], { width: 380, height: 260 })) as any;
    expect(spec._labelRows).toBeUndefined();
    expect(spec.config.autoScaleFont).toBe(false);
    expect(spec.config.smpTextFontSize).toBeGreaterThanOrEqual(BACKEND_MIN_LABEL_SIZE);
    expect(spec._height).toBe(260);
  });

  it('labels an engine layout at the size before crowded bands shrank it', () => {
    const upset = assembleCanvasXpress(toInput(genUpSetTests()[0], { width: 380, height: 260 })) as any;
    const onco = assembleCanvasXpress(toInput(genOncoprintTests()[0], { width: 380, height: 260 })) as any;
    expect(upset.config.smpTextFontSize).toBe(onco.config.smpTextFontSize);
  });
});
