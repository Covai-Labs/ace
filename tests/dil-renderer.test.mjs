import test from 'node:test';
import assert from 'node:assert/strict';
import { HtmlFormatter, markdownToHtml } from '../content/formatters/html.js';
import { evalSafeExpr } from '../content/formatters/dil.js';

test('HtmlFormatter renders DIL grid, box, badge, and inline SVG with JSX attributes', async () => {
  const md = [
    '# Circuit Comparison',
    '',
    '<grid columns={2} gap={3}>',
    '  <grid-item>',
    '    <box border radius="lg" padding={3} gap={2}>',
    '      <badge color="info">Series RLC</badge>',
    '      **Single current path**',
    '      <svg viewBox="0 0 320 170" width="100%" xmlns="http://www.w3.org/2000/svg">',
    '        <g fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3">',
    '          <path d="M30 55 H65" markerEnd="url(#arrow)" fillOpacity=".14"/>',
    '        </g>',
    '        <text x="84" y="30" fontSize="12" textAnchor="middle">R</text>',
    '      </svg>',
    '      \\[',
    '      Z=R+j\\left(\\omega L-\\frac1{\\omega C}\\right)',
    '      \\]',
    '    </box>',
    '  </grid-item>',
    '</grid>',
  ].join('\n');

  const formatter = new HtmlFormatter();
  const html = await formatter.format(
    { title: 'RLC', platform: 'ChatGPT', messages: [{ role: 'assistant', content: md }] },
    { theme: 'modern-light' },
  );

  assert.ok(html.includes('<div class="dil-grid" style="--dil-cols: 2; gap: 0.75rem;">'));
  assert.ok(html.includes('<span class="dil-badge dil-color-info">Series RLC</span>'));
  assert.ok(html.includes('<strong>Single current path</strong>'));
  assert.ok(html.includes('<svg viewBox="0 0 320 170" width="100%"'));
  assert.ok(html.includes('stroke-width="2"'));
  assert.ok(html.includes('stroke-dasharray="4 3"'));
  assert.ok(html.includes('marker-end="url(#arrow)"'));
  assert.ok(html.includes('fill-opacity=".14"'));
  assert.ok(html.includes('font-size="12"'));
  assert.ok(html.includes('text-anchor="middle"'));
  assert.ok(html.includes('<span class="math-block">$$Z=R+j'));
  assert.equal(html.includes('&lt;grid'), false);
  assert.equal(html.includes('&lt;svg'), false);
});

test('markdownToHtml evaluates @body state, #if/#else, #each, slider, and button', () => {
  const md = [
    '{@body const [r,setR]=DIL.useState(10)}',
    '{@body const [l,setL]=DIL.useState(0.01)}',
    '{@body const [c,setC]=DIL.useState(0.0001)}',
    '{@body const [f,setF]=DIL.useState(159)}',
    '{@body const f0=1/(2*Math.PI*Math.sqrt(l*c))}',
    '{@body const bars=[{label:"Solar",pct:80},{label:"Wind",pct:65}]}',
    '<box border padding={3}>',
    '  <row justify="between">',
    '    <label>Resistance</label>',
    '    **{r} Ω**',
    '  </row>',
    '  <slider min={1} max={100} step={1} value={r} onChange={setR}/>',
    '  <title size="xl" tabularNums>{f0.toFixed(2)} Hz</title>',
    '  <button onClick={()=>setF(Math.round(f0))}>Set to resonance ({f0.toFixed(1)} Hz)</button>',
    '  {#if Math.abs(f-f0)/f0<0.015}',
    '    <badge color="success">Approximately at resonance</badge>',
    '  {:else}',
    '    <badge color="warning">Off resonance</badge>',
    '  {/if}',
    '  {#each bars as item, idx}',
    '    <text size="sm">{idx + 1}. {item.label}: {item.pct}%</text>',
    '  {/each}',
    '</box>',
  ].join('\n');

  const html = markdownToHtml(md);
  assert.ok(html.includes('<strong>10 Ω</strong>'));
  assert.ok(html.includes('class="dil-slider"'));
  assert.ok(html.includes('159.15 Hz'));
  assert.ok(html.includes('Set to resonance (159.2 Hz)'));
  assert.ok(html.includes('Approximately at resonance'));
  assert.equal(html.includes('Off resonance'), false);
  assert.ok(html.includes('1. Solar: 80%'));
  assert.ok(html.includes('2. Wind: 65%'));
  assert.equal(html.includes('{@body'), false);
});

test('markdownToHtml preserves code blocks containing DIL/SVG and strips unsafe SVG scripts', () => {
  const md = [
    '```jsx',
    '<grid columns={2}><svg><rect/></svg></grid>',
    '```',
    '',
    '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><rect width="10" height="10"/></svg>',
  ].join('\n');

  const html = markdownToHtml(md);
  assert.ok(
    html.includes('&lt;grid columns={2}&gt;&lt;svg&gt;&lt;rect/&gt;&lt;/svg&gt;&lt;/grid&gt;'),
  );
  assert.ok(
    html.includes(
      '<div class="dil-svg-wrap"><svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg></div>',
    ),
  );
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('onload='), false);
});

test('evalSafeExpr blocks prototype pollution and arrow functions', () => {
  assert.equal(evalSafeExpr('({}).__proto__', {}), undefined);
  assert.equal(evalSafeExpr('({}).constructor', {}), undefined);
  assert.equal(evalSafeExpr('v => v * 2', {}), undefined);
  assert.equal(evalSafeExpr('Math.round(3.6)', {}), 4);
});

test('dil handles malformed expressions, LaTeX braced args, label, className, and script variants safely', () => {
  assert.equal(evalSafeExpr('Math.round(1 2)', {}), undefined);
  assert.equal(evalSafeExpr('[1 2]', {}), undefined);

  const md = [
    '{@body const [r,setR]=DIL.useState(10)}',
    '<box border>',
    '  <label>Value</label>',
    '  \\[ \\frac{r}{2} \\]',
    '  <svg className="chart" viewBox="0 0 10 10"><script>bad()</script ><foreignObject><div/></foreignObject><rect width="10" height="10"/></svg>',
    '</box>',
  ].join('\n');

  const html = markdownToHtml(md);
  assert.ok(html.includes('<span class="dil-label">Value</span>'));
  assert.ok(html.includes('\\frac{r}{2}'));
  assert.ok(
    html.includes('<svg class="chart" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'),
  );
  assert.equal(html.includes('<script'), false);
  assert.equal(html.includes('<foreignObject'), false);
});
