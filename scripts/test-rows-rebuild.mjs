// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

// Run with: node --test scripts/test-rows-rebuild.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const executablePath = process.env.CHROME_PATH ?? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
].find((path) => existsSync(path));

const bundled = build({
    absWorkingDir: root,
    stdin: {
        contents: `export { mountChart } from './packages/flint-js/src/interactive/vegalite.ts';
            export { FlintChart } from './packages/flint-js/src/react/vegalite.ts';
            export { createElement } from 'react';
            export { createRoot } from 'react-dom/client';`,
        resolveDir: root,
    },
    bundle: true,
    format: 'iife',
    globalName: 'flint',
    define: { 'process.env.NODE_ENV': '"production"' },
    write: false,
}).then((bundle) => bundle.outputFiles[0].text);

const JUMP = { transition: { duration: 0 } };

/** A page holding the bundle and the rows every case draws: seven countries over four years. */
async function open(t) {
    assert.ok(executablePath, 'Install Chrome/Chromium or set CHROME_PATH to its executable.');
    const browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: ['--disable-gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 900 });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setContent('<div id="host" style="position:fixed;left:0;top:0;background:white"></div>');
    await page.addScriptTag({ content: await bundled });
    await page.evaluate(() => {
        const nations = [['India', 'Asia', 12, 0.07], ['Vietnam', 'Asia', 8, 0.085], ['Japan', 'Asia', 40, 0.002],
            ['Poland', 'Europe', 18, 0.045], ['Spain', 'Europe', 30, 0.015], ['Chile', 'Americas', 22, 0.03], ['Peru', 'Americas', 9, 0.04]];
        const rows = [2000, 2008, 2016, 2024].flatMap((Year) => nations.map(([Country, Region, base, growth]) =>
            ({ Year, Country, Region, Output: Math.round(base * (1 + growth) ** (Year - 2000)) })));
        const year = (value) => rows.filter((row) => row.Year === value);
        window.probe = {
            rows,
            year: Object.fromEntries([2000, 2008, 2016, 2024].map((value) => [value, year(value)])),
            low: year(2000).map((row) => ({ ...row, Output: Math.round(row.Output / 4) })),
            input: (interactions) => ({
                data: { values: rows },
                semantic_types: { Year: 'Year', Country: 'Country', Region: 'Category', Output: 'Amount' },
                chart_spec: { chartType: 'Bar Chart', title: 'Output', encodings: { x: 'Country', y: 'Output', color: 'Region' }, baseSize: { width: 340, height: 210 } },
                theme_spec: 'economist',
                interaction_spec: { interactions },
            }),
            setRows: (rows) => ({ id: 'host-rows', ops: [{ op: 'set-data', source: 'main', value: { rows } }] }),
        };
    });
    const chart = {
        mount: (interactions, options = {}) => page.evaluate(async (interactions, options) => {
            const host = document.getElementById('host');
            window.probe.surface = window.flint.mountChart(host, window.probe.input(interactions), { backend: 'vegalite', renderer: 'svg', ...options });
            await window.probe.surface.ready;
        }, interactions, options),
        /** What is on screen: which chart element, how many, its bars as drawn, and the chart's state. */
        read: () => page.evaluate(() => {
            const host = document.getElementById('host');
            const charts = [...host.querySelectorAll('[data-flint-chart]')];
            window.probe.tags ??= new WeakMap();
            window.probe.count ??= 0;
            if (!window.probe.tags.has(charts[0])) window.probe.tags.set(charts[0], ++window.probe.count);
            const plot = host.querySelector('svg').getBoundingClientRect();
            const bars = [...host.querySelectorAll('svg g.mark-rect.role-mark path')].slice(1).map((path) => path.getBoundingClientRect());
            const state = window.probe.surface.getState?.() ?? {};
            return {
                chart: window.probe.tags.get(charts[0]),
                charts: charts.length,
                bars: bars.length,
                tallest: Math.round(Math.max(0, ...bars.map((bar) => bar.height))),
                width: Math.round(plot.width),
                viewport: state.viewport ?? null,
                selected: (state.selected ?? []).length,
                shown: (state.available ?? []).map((element) => element.value.Output).join(','),
            };
        }),
        run: (body, ...args) => page.evaluate(body, ...args),
        wheel: async (fraction, ticks) => {
            const box = await page.evaluate(() => {
                const plot = document.querySelector('#host svg g.mark-rect.role-mark').getBoundingClientRect();
                return { left: plot.left, top: plot.top, width: plot.width, height: plot.height };
            });
            await page.mouse.move(box.left + box.width / 2, box.top + box.height * fraction);
            for (let tick = 0; tick < ticks; tick += 1) {
                await page.mouse.wheel({ deltaY: -120 });
                await new Promise((resolve) => setTimeout(resolve, 60));
            }
            await new Promise((resolve) => setTimeout(resolve, 500));
        },
        click: async (index) => {
            const box = await page.evaluate((index) => {
                const bar = [...document.querySelectorAll('#host svg g.mark-rect.role-mark path')][index + 1].getBoundingClientRect();
                return { x: bar.left + bar.width / 2, y: bar.top + bar.height / 2 };
            }, index);
            await page.mouse.click(box.x, box.y);
            await new Promise((resolve) => setTimeout(resolve, 300));
        },
        errors,
    };
    return chart;
}

const applyRows = (chart, name) => chart.run(async (name, options) => {
    const rows = typeof name === 'number' ? window.probe.year[name] : window.probe[name];
    const result = await window.probe.surface.applyUpdate(window.probe.setRows(rows), options);
    return result.status;
}, name, JUMP);

test('rows the chart is built for draw in place, any others build it again', async (t) => {
    const chart = await open(t);
    await chart.mount([{ type: 'click-highlight' }]);
    const mounted = await chart.read();

    assert.equal(await applyRows(chart, 2000), 'applied');
    const first = await chart.read();
    assert.notEqual(first.chart, mounted.chart, 'one year of rows is another build');
    assert.deepEqual([first.charts, first.bars], [1, 7]);

    assert.equal(await applyRows(chart, 2008), 'applied');
    const second = await chart.read();
    assert.equal(second.chart, first.chart, 'another year is the same build');
    assert.equal(second.bars, 7);

    await chart.run((options) => window.probe.surface.clearUpdate('host-rows', options), JUMP);
    const cleared = await chart.read();
    assert.notEqual(cleared.chart, second.chart, 'clearing the rows returns to the input, another build');
    assert.equal(cleared.charts, 1);

    await chart.run((options) => window.probe.surface.setUpdates([window.probe.setRows(window.probe.year[2016])], options), JUMP);
    const replaced = await chart.read();
    assert.notEqual(replaced.chart, cleared.chart);
    assert.equal(replaced.bars, 7);

    await chart.run((options) => window.probe.surface.setUpdates([], options), JUMP);
    const emptied = await chart.read();
    assert.notEqual(emptied.chart, replaced.chart);
    assert.deepEqual(chart.errors, []);
});

test('a selection carries to the chart built again', async (t) => {
    const chart = await open(t);
    await chart.mount([{ type: 'click-highlight' }]);
    await applyRows(chart, 2000);
    await chart.click(2);
    const selected = await chart.read();
    assert.ok(selected.selected > 0, 'the click selects a bar');

    await chart.run((options) => window.probe.surface.clearUpdate('host-rows', options), JUMP);
    const rebuilt = await chart.read();
    assert.notEqual(rebuilt.chart, selected.chart);
    assert.equal(rebuilt.selected, selected.selected);
    assert.deepEqual(chart.errors, []);
});

test('a zoom carries while the rows reach into its window, and is released when none do', async (t) => {
    const chart = await open(t);
    await chart.mount([{ type: 'navigate' }]);
    await applyRows(chart, 2024);
    const built = await chart.read();

    await chart.wheel(0.9, 2);
    const low = await chart.read();
    assert.ok(low.viewport?.y, 'the wheel zooms the value axis');
    await applyRows(chart, 2016);
    const kept = await chart.read();
    assert.equal(kept.chart, built.chart);
    assert.deepEqual(kept.viewport.y, low.viewport.y, 'a window the rows still reach is the reader\'s');

    await chart.run((options) => window.probe.surface.applyUpdate({ id: 'navigate', ops: [{ op: 'set-viewport', axes: 'y', value: {} }] }, options), JUMP);
    await chart.wheel(0.05, 6);
    const high = await chart.read();
    assert.ok(high.viewport.y.start > 20, `the window sits above the low rows: ${JSON.stringify(high.viewport.y)}`);

    await applyRows(chart, 'low');
    const inPlace = await chart.read();
    assert.equal(inPlace.chart, built.chart, 'the low rows are the same build');
    assert.ok(inPlace.viewport.y.start <= 0 && inPlace.tallest > 20, `in place, the chart returns to its rows: ${JSON.stringify(inPlace)}`);

    await applyRows(chart, 2024);
    await chart.wheel(0.05, 6);
    await chart.run((options) => window.probe.surface.clearUpdate('host-rows', options), JUMP);
    await applyRows(chart, 'low');
    const again = await chart.read();
    assert.ok(again.viewport.y.start <= 0 && again.tallest > 20, `built again, the chart returns to its rows: ${JSON.stringify(again)}`);
    assert.deepEqual(chart.errors, []);
});

test('host rows and a filter show the same rows in place and built again', async (t) => {
    const filter = { type: 'filter-controls', options: { fields: [{ field: 'Year', all: false }], initial: { Year: { in: [2008] } } } };
    const shownFor = async (steps) => {
        const chart = await open(t);
        await chart.mount([filter]);
        for (const step of steps) await step(chart);
        assert.deepEqual(chart.errors, []);
        return (await chart.read()).shown;
    };
    const hostRows = (name) => (chart) => applyRows(chart, name);
    const filterTo = (Year) => (chart) => chart.run((Year, options) => {
        const id = window.probe.surface.interactions.find((interaction) => interaction.filterControls).id;
        return window.probe.surface.dispatch(id, { filters: { Year: { in: [Year] } } }, options);
    }, Year, JUMP);
    const year = { 2000: await shownFor([filterTo(2000)]), 2008: await shownFor([]), 2024: await shownFor([filterTo(2024)]) };
    assert.notEqual(year[2000], year[2024]);

    assert.equal(await shownFor([hostRows(2024)]), year[2024], 'in place, rows the host sets after the filter are the rows shown');
    assert.equal(await shownFor([hostRows(2024), filterTo(2000)]), year[2024], 'in place, they stay shown when the filter moves under them');
    assert.equal(await shownFor([hostRows(2024), filterTo(2000), hostRows('rows'), hostRows(2024)]), year[2024], 'built again and back, they are shown still');
    assert.equal(await shownFor([hostRows('rows'), filterTo(2000)]), await shownFor([hostRows('rows')]), 'built again for the host\'s rows, the filter moves under them');
});

test('a chart mounted for a filter\'s rows lays out again for a new room', async (t) => {
    const chart = await open(t);
    await chart.mount(
        [{ type: 'filter-controls', options: { fields: [{ field: 'Year', all: false }], initial: { Year: { in: [2008] } } } }],
        { availableSize: { width: 420, height: 320 } },
    );
    const mounted = await chart.read();
    assert.equal(mounted.bars, 7);
    const inPlace = await chart.run(() => window.probe.surface.relayout({ width: 620, height: 320 }));
    const wide = await chart.read();
    assert.equal(inPlace, true);
    assert.equal(wide.chart, mounted.chart);
    assert.equal(wide.bars, 7);
    assert.ok(wide.width > mounted.width, `the chart takes the wider room: ${mounted.width} -> ${wide.width}`);
    assert.deepEqual(chart.errors, []);
});

test('the React component draws the rows its updates name', async (t) => {
    const chart = await open(t);
    const bars = () => chart.run(() => document.querySelectorAll('#host svg g.mark-rect.role-mark path').length - 1);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 600));
    await chart.run(() => {
        const { createRoot, createElement, FlintChart } = window.flint;
        const root = createRoot(document.getElementById('host'));
        const spec = window.probe.input([{ type: 'click-highlight' }]);
        window.probe.render = (updates) => root.render(createElement(FlintChart, { spec, updates, renderer: 'svg', transition: false }));
        window.probe.render([]);
    });
    await settle();
    const all = await bars();
    await chart.run(() => window.probe.render([window.probe.setRows(window.probe.year[2000])]));
    await settle();
    assert.equal(await bars(), 7);
    assert.equal(await chart.run(() => document.querySelectorAll('#host [data-flint-chart]').length), 1);
    await chart.run(() => window.probe.render([]));
    await settle();
    assert.equal(await bars(), all);
    assert.deepEqual(chart.errors, []);
});
