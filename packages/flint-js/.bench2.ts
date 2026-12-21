import { readFileSync } from 'fs';
import { assembleVegaLite } from './src/index';
const rows = JSON.parse(readFileSync('/tmp/box.json', 'utf8'));
const mk = (type: string, enc: any): any => ({ data: { values: rows }, semantic_types: { avg_rating: 'Score', primary_area: 'Category', num_reviews: 'Count' },
  chart_spec: { chartType: type, encodings: enc, title: 'Rating distribution by primary area, small multiples', baseSize: { width: 400, height: 320 }, canvasSize: { width: 600, height: 480 }, chartProperties: { whiskerMethod: 'iqr', showOutliers: true } },
  options: { addTooltips: true, maxStretch: 1.5 }, theme_spec: 'datawrapper' });
for (let i = 0; i < 3; i++) { assembleVegaLite(mk('Boxplot', { x: { field: 'avg_rating' }, y: { field: 'primary_area' } })); assembleVegaLite(mk('Bar Chart', { y: { field: 'primary_area' }, x: { field: 'avg_rating' } })); }
