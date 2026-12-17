// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleCanvasXpress } from '../src';
import { genNetworkTests } from '../src/test-data';
import type { TestCase } from '../src/test-data/types';

function toInput(tc: TestCase) {
  const encodings: Record<string, string> = {};
  for (const [channel, item] of Object.entries(tc.encodingMap)) {
    const field = tc.fields.find((f) => f.id === (item as any).fieldID);
    if (field) encodings[channel] = field.name;
  }
  const semantic_types: Record<string, string> = {};
  for (const [name, meta] of Object.entries(tc.metadata)) semantic_types[name] = meta.semanticType;
  return { data: { values: tc.data }, semantic_types, chart_spec: { chartType: tc.chartType, encodings } } as any;
}

function network(rows: Record<string, unknown>[], encodings: Record<string, string>, semantic_types: Record<string, string>, chartProperties?: Record<string, unknown>) {
  return assembleCanvasXpress({
    data: { values: rows }, semantic_types,
    chart_spec: { chartType: 'Network Graph', encodings, ...(chartProperties ? { chartProperties } : {}) },
  } as any) as any;
}

describe('CanvasXpress Network', () => {
  it('draws network-33 from its own rows: every node, its label, size and colour', () => {
    const spec = assembleCanvasXpress(toInput(genNetworkTests()[0])) as any;
    const nodes = spec.data.nodes as Record<string, unknown>[];
    expect(nodes).toHaveLength(81);
    expect(spec.data.edges).toHaveLength(80);
    const root = nodes.find((n) => n.id === 'Id0')!;
    expect(root).toMatchObject({ name: 'root', color: 'rgb(247,118,109)', Size: 14 });
    expect(nodes.find((n) => n.id === 'Id5')).toMatchObject({ name: 'bootstrap.css', Size: 80.2 });
    expect(spec.config.sizeNodeBy).toBe('Size');
    expect(spec.config.networkLayoutType).toBeUndefined();
  });

  it('gives node values from the row where the node is the target, the first such row winning', () => {
    const spec = network(
      [
        { from: 'a', to: 'b', team: 'red' },
        { from: 'c', to: 'b', team: 'blue' },
        { from: 'b', to: 'c', team: 'green' },
      ],
      { x: 'from', y: 'to', color: 'team' },
      { from: 'Category', to: 'Category', team: 'Category' },
    );
    const byId = Object.fromEntries((spec.data.nodes as any[]).map((n) => [n.id, n]));
    expect(byId.b.team).toBe('red');
    expect(byId.c.team).toBe('green');
    expect(byId.a.team).toBeUndefined();
    expect(spec.config.colorNodeBy).toBe('team');
    expect(spec.config.showLegend).toBe(true);
  });

  it('sums the weight of repeated links and keeps it on the edge', () => {
    const spec = network(
      [{ s: 'a', t: 'b', w: 2 }, { s: 'a', t: 'b', w: 3 }],
      { x: 's', y: 't', size: 'w' },
      { s: 'Category', t: 'Category', w: 'Quantity' },
    );
    expect(spec.data.edges).toEqual([{ id1: 'a', id2: 'b', w: 5 }]);
    expect(spec.config.sizeEdgeBy).toBe('w');
    expect(spec.config.showLegend).toBe(false);
  });

  it('writes the planned palette under the node colour attribute', () => {
    const spec = network(
      [{ s: 'a', t: 'b', group: 'x' }, { s: 'b', t: 'c', group: 'y' }],
      { x: 's', y: 't', color: { field: 'group', scheme: 'tableau10' } } as any,
      { s: 'Category', t: 'Category', group: 'Category' },
    );
    expect(Object.keys(spec.config.colorKey?.group ?? {})).toEqual(['x', 'y']);
  });

  it('lets a Flint colour win over colours in the data', () => {
    const spec = network(
      [{ s: 'a', t: 'b', g: 'x', paint: '#123456' }],
      { x: 's', y: 't', color: 'g', nodeColor: 'paint' },
      { s: 'Category', t: 'Category', g: 'Category', paint: 'Category' },
    );
    const b = (spec.data.nodes as any[]).find((n) => n.id === 'b');
    expect(b.color).toBeUndefined();
    expect(b.g).toBe('x');
  });

  it('asks for a circular layout only when chosen', () => {
    const rows = [{ s: 'a', t: 'b' }];
    const types = { s: 'Category', t: 'Category' };
    expect(network(rows, { x: 's', y: 't' }, types, { layout: 'circular' }).config.networkLayoutType).toBe('circular');
    expect(network(rows, { x: 's', y: 't' }, types, { layout: 'force' }).config.networkLayoutType).toBeUndefined();
  });
});
