import { readFileSync } from 'fs';
import { assembleVegaLite } from '/Users/chenwang/research/flint-chart/packages/flint-js/src/index';
const all = JSON.parse(readFileSync('/tmp/box.json', 'utf8'));
const run = (type: string, enc: any, n: number, label: string) => {
  const rows = all.slice(0, n);
  const input: any = { data: { values: rows }, semantic_types: { avg_rating: 'Score', primary_area: 'Category', num_reviews: 'Count' },
    chart_spec: { chartType: type, encodings: enc, title: 'Rating distribution by primary area, small multiples',
      baseSize: { width: 400, height: 320 }, canvasSize: { width: 600, height: 480 }, chartProperties: { whiskerMethod: 'iqr', showOutliers: true } },
    options: { addTooltips: true, maxStretch: 1.5 }, theme_spec: 'datawrapper' };
  assembleVegaLite(input);
  const t = performance.now(); for (let i = 0; i < 3; i++) assembleVegaLite(input);
  console.log(label.padEnd(10), type.padEnd(14), String(n).padStart(6), ((performance.now() - t) / 3).toFixed(0), 'ms');
};
const label = process.argv[2] || '';
for (const n of [1000, 10000, 40777]) {
  run('Boxplot', { x: { field: 'avg_rating' }, y: { field: 'primary_area' } }, n, label);
  run('Strip Plot', { x: { field: 'avg_rating' }, y: { field: 'primary_area' } }, n, label);
  run('Histogram', { x: { field: 'avg_rating' }, color: { field: 'num_reviews' } }, n, label);
  run('Scatter Plot', { x: { field: 'avg_rating' }, y: { field: 'num_reviews' } }, n, label);
  run('Bar Chart', { y: { field: 'primary_area' }, x: { field: 'avg_rating' } }, n, label);
}
