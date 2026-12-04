/**
 * Safe preprocessor and HTML renderer for ChatGPT DIL / GenUI (`model_dil_v2`)
 * layout components, dynamic directives, and inline JSX-style `<svg>` blocks.
 */

const BLOCKED_PROPS = new Set(['__proto__', 'constructor', 'prototype']);

const SAFE_MATH = Object.freeze({
  PI: Math.PI,
  E: Math.E,
  LN2: Math.LN2,
  LN10: Math.LN10,
  SQRT2: Math.SQRT2,
  abs: Math.abs,
  ceil: Math.ceil,
  floor: Math.floor,
  round: Math.round,
  trunc: Math.trunc,
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  exp: Math.exp,
  log: Math.log,
  log10: Math.log10,
  log2: Math.log2,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  atan2: Math.atan2,
  sign: Math.sign,
});

const DIL_TOP_TAGS = new Set([
  'grid',
  'grid-item',
  'box',
  'card',
  'row',
  'badge',
  'title',
  'text',
  'caption',
  'label',
  'divider',
  'spacer',
  'slider',
  'button',
  'svg',
  'asyncimage',
]);

const DIL_BLOCK_PLACEHOLDER_TAGS = new Set([
  'grid',
  'grid-item',
  'box',
  'card',
  'row',
  'title',
  'text',
  'caption',
  'divider',
  'spacer',
  'slider',
  'svg',
  'asyncimage',
]);
const DIL_INLINE_TEXT_TAGS = new Set(['badge', 'title', 'text', 'caption', 'label', 'button']);
const DIL_VOID_TAGS = new Set(['divider', 'spacer', 'slider', 'asyncimage', 'icon']);

const MAX_DIRECTIVE_DEPTH = 16;
const MAX_EACH_ITEMS = 500;
const MAX_EXPANDED_CHARS = 500_000;

export const DIL_STYLES = `
    .dil-grid {
      display: grid;
      grid-template-columns: repeat(var(--dil-cols, 1), minmax(0, 1fr));
      gap: 0.75rem;
      margin: 0.75rem 0;
    }

    @media (max-width: 640px) {
      .dil-grid {
        grid-template-columns: 1fr;
      }
    }

    .dil-grid-item {
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .dil-box {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      min-width: 0;
      border-radius: 0.5rem;
    }

    .dil-box-border {
      border: 1px solid var(--border, #e2e8f0);
    }

    .dil-box > :first-child,
    .dil-grid-item > :first-child {
      margin-top: 0;
    }

    .dil-box > :last-child,
    .dil-grid-item > :last-child {
      margin-bottom: 0;
    }

    .dil-row {
      display: flex;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }

    .dil-badge {
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      width: fit-content;
      padding: 0.15rem 0.55rem;
      border-radius: 9999px;
      font-size: 0.75rem;
      font-weight: 600;
      line-height: 1.4;
      background-color: var(--accent-light, #e0e7ff);
      color: var(--accent, #4f46e5);
    }

    .dil-badge.dil-color-success {
      background-color: rgba(22, 163, 74, 0.14);
      color: #16a34a;
    }

    .dil-badge.dil-color-warning {
      background-color: rgba(217, 119, 6, 0.14);
      color: #d97706;
    }

    .dil-badge.dil-color-error {
      background-color: rgba(220, 38, 38, 0.14);
      color: #dc2626;
    }

    .dil-badge.dil-color-discovery {
      background-color: rgba(147, 51, 234, 0.14);
      color: #9333ea;
    }

    .dil-title {
      font-family: 'Outfit', sans-serif;
      font-weight: 700;
      line-height: 1.25;
    }

    .dil-size-xs { font-size: 0.75rem; }
    .dil-size-sm { font-size: 0.875rem; }
    .dil-size-md { font-size: 1rem; }
    .dil-size-lg { font-size: 1.125rem; }
    .dil-size-xl { font-size: 1.25rem; }
    .dil-size-2xl { font-size: 1.5rem; }

    .dil-weight-medium { font-weight: 500; }
    .dil-weight-semibold { font-weight: 600; }
    .dil-weight-bold { font-weight: 700; }

    .dil-color-secondary { color: var(--text-secondary, #475569); }
    .dil-color-success { color: #16a34a; }
    .dil-color-warning { color: #d97706; }
    .dil-color-error { color: #dc2626; }
    .dil-color-info { color: var(--accent, #4f46e5); }

    .dil-tabular { font-variant-numeric: tabular-nums; }

    .dil-caption {
      font-size: 0.78rem;
      color: var(--text-secondary, #475569);
    }

    .dil-label {
      font-size: 0.875rem;
      font-weight: 500;
    }

    .dil-divider {
      border: none;
      border-top: 1px solid var(--border, #e2e8f0);
      margin: 0.35rem 0;
      width: 100%;
    }

    .dil-slider {
      padding: 0.35rem 0;
      width: 100%;
    }

    .dil-slider-track {
      position: relative;
      height: 0.35rem;
      border-radius: 9999px;
      background-color: var(--border, #e2e8f0);
    }

    .dil-slider-fill {
      height: 100%;
      border-radius: 9999px;
      background-color: var(--accent, #4f46e5);
    }

    .dil-slider-thumb {
      position: absolute;
      top: 50%;
      width: 0.85rem;
      height: 0.85rem;
      border-radius: 9999px;
      background-color: var(--accent, #4f46e5);
      border: 2px solid var(--bg-card, #ffffff);
      transform: translate(-50%, -50%);
    }

    .dil-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0.35rem 0.75rem;
      border-radius: 0.375rem;
      border: 1px solid var(--border, #e2e8f0);
      font-size: 0.8rem;
      font-weight: 500;
      color: var(--text-primary, #0f172a);
      background-color: var(--bg-card, #ffffff);
    }

    .dil-svg-wrap {
      width: 100%;
      margin: 0.5rem 0;
      overflow-x: auto;
    }

    .dil-svg-wrap svg {
      max-width: 100%;
      height: auto;
      display: block;
    }
`;

const SVG_ATTR_MAP = Object.freeze({
  className: 'class',
  accentHeight: 'accent-height',
  alignmentBaseline: 'alignment-baseline',
  arabicForm: 'arabic-form',
  baselineShift: 'baseline-shift',
  capHeight: 'cap-height',
  clipPath: 'clip-path',
  clipRule: 'clip-rule',
  colorInterpolation: 'color-interpolation',
  colorInterpolationFilters: 'color-interpolation-filters',
  colorProfile: 'color-profile',
  colorRendering: 'color-rendering',
  dominantBaseline: 'dominant-baseline',
  enableBackground: 'enable-background',
  fillOpacity: 'fill-opacity',
  fillRule: 'fill-rule',
  floodColor: 'flood-color',
  floodOpacity: 'flood-opacity',
  fontFamily: 'font-family',
  fontSize: 'font-size',
  fontSizeAdjust: 'font-size-adjust',
  fontStretch: 'font-stretch',
  fontStyle: 'font-style',
  fontVariant: 'font-variant',
  fontWeight: 'font-weight',
  glyphOrientationHorizontal: 'glyph-orientation-horizontal',
  glyphOrientationVertical: 'glyph-orientation-vertical',
  horizAdvX: 'horiz-adv-x',
  horizOriginX: 'horiz-origin-x',
  imageRendering: 'image-rendering',
  letterSpacing: 'letter-spacing',
  lightingColor: 'lighting-color',
  markerEnd: 'marker-end',
  markerMid: 'marker-mid',
  markerStart: 'marker-start',
  overlinePosition: 'overline-position',
  overlineThickness: 'overline-thickness',
  paintOrder: 'paint-order',
  panose1: 'panose-1',
  pointerEvents: 'pointer-events',
  renderingIntent: 'rendering-intent',
  shapeRendering: 'shape-rendering',
  stopColor: 'stop-color',
  stopOpacity: 'stop-opacity',
  strikethroughPosition: 'strikethrough-position',
  strikethroughThickness: 'strikethrough-thickness',
  strokeDasharray: 'stroke-dasharray',
  strokeDashoffset: 'stroke-dashoffset',
  strokeLinecap: 'stroke-linecap',
  strokeLinejoin: 'stroke-linejoin',
  strokeMiterlimit: 'stroke-miterlimit',
  strokeOpacity: 'stroke-opacity',
  strokeWidth: 'stroke-width',
  textAnchor: 'text-anchor',
  textDecoration: 'text-decoration',
  textRendering: 'text-rendering',
  underlinePosition: 'underline-position',
  underlineThickness: 'underline-thickness',
  unicodeBidi: 'unicode-bidi',
  unicodeRange: 'unicode-range',
  unitsPerEm: 'units-per-em',
  vAlphabetic: 'v-alphabetic',
  vHanging: 'v-hanging',
  vIdeographic: 'v-ideographic',
  vMathematical: 'v-mathematical',
  vectorEffect: 'vector-effect',
  vertAdvY: 'vert-adv-y',
  vertOriginX: 'vert-origin-x',
  vertOriginY: 'vert-origin-y',
  wordSpacing: 'word-spacing',
  writingMode: 'writing-mode',
  xHeight: 'x-height',
  xlinkActuate: 'xlink:actuate',
  xlinkArcrole: 'xlink:arcrole',
  xlinkHref: 'xlink:href',
  xlinkRole: 'xlink:role',
  xlinkShow: 'xlink:show',
  xlinkTitle: 'xlink:title',
  xlinkType: 'xlink:type',
  xmlBase: 'xml:base',
  xmlLang: 'xml:lang',
  xmlSpace: 'xml:space',
});

function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ---------------------------------------------------------------------------
// Restricted Expression Evaluator (no eval / new Function)
// ---------------------------------------------------------------------------

function tokenizeExpr(input) {
  const tokens = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let val = '';
      i++;
      while (i < len && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < len) {
          const next = input[i + 1];
          const escapes = { n: '\n', r: '\r', t: '\t', '\\': '\\', "'": "'", '"': '"', '`': '`' };
          val += escapes[next] ?? next;
          i += 2;
        } else {
          val += input[i++];
        }
      }
      if (i < len) i++;
      tokens.push({ type: 'string', value: val });
      continue;
    }

    // Number literal
    if (/\d/.test(ch) || (ch === '.' && i + 1 < len && /\d/.test(input[i + 1]))) {
      let numStr = '';
      while (i < len && /[\d.]/.test(input[i])) numStr += input[i++];
      if (i < len && (input[i] === 'e' || input[i] === 'E')) {
        numStr += input[i++];
        if (i < len && (input[i] === '+' || input[i] === '-')) numStr += input[i++];
        while (i < len && /\d/.test(input[i])) numStr += input[i++];
      }
      tokens.push({ type: 'number', value: Number(numStr) });
      continue;
    }

    // 3-char operators
    const three = input.slice(i, i + 3);
    if (three === '===' || three === '!==') {
      tokens.push({ type: 'op', value: three });
      i += 3;
      continue;
    }

    // 2-char operators
    const two = input.slice(i, i + 2);
    if (
      two === '=>' ||
      two === '==' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '&&' ||
      two === '||' ||
      two === '??'
    ) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      let id = '';
      while (i < len && /[a-zA-Z0-9_$]/.test(input[i])) id += input[i++];
      tokens.push({ type: 'ident', value: id });
      continue;
    }

    // Punctuation & single-char operators
    if ('+-*/%<>!?:.,()[]{}'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch });
      i++;
      continue;
    }

    return null;
  }

  return tokens;
}

function callSafeMethod(target, prop, args) {
  if (target === SAFE_MATH && typeof SAFE_MATH[prop] === 'function') {
    return SAFE_MATH[prop](...args);
  }
  if (typeof target === 'number') {
    if (prop === 'toFixed') return target.toFixed(args[0] ?? 0);
    if (prop === 'toPrecision') return target.toPrecision(args[0]);
    if (prop === 'toString') return target.toString(args[0]);
    if (prop === 'toLocaleString') return target.toLocaleString();
  }
  if (typeof target === 'string') {
    const allowed = {
      trim: () => target.trim(),
      toLowerCase: () => target.toLowerCase(),
      toUpperCase: () => target.toUpperCase(),
      slice: () => target.slice(...args),
      includes: () => target.includes(args[0]),
      startsWith: () => target.startsWith(args[0]),
      endsWith: () => target.endsWith(args[0]),
      split: () => target.split(args[0]),
    };
    if (allowed[prop]) return allowed[prop]();
  }
  if (Array.isArray(target)) {
    const allowed = {
      slice: () => target.slice(...args),
      join: () => target.join(args[0] ?? ','),
      includes: () => target.includes(args[0]),
      indexOf: () => target.indexOf(args[0]),
      concat: () => target.concat(...args),
    };
    if (allowed[prop]) return allowed[prop]();
  }
  if (target === String) return String(args[0] ?? '');
  if (target === Number) return Number(args[0]);
  if (target === Boolean) return Boolean(args[0]);
  return undefined;
}

/**
 * Safely evaluate a restricted JS-like expression against a plain scope object.
 * Returns `undefined` for unsupported constructs (e.g. arrow event handlers)
 * without throwing or executing arbitrary code.
 */
export function evalSafeExpr(expr, scope = {}) {
  if (typeof expr !== 'string') return undefined;
  const trimmed = expr.trim();
  if (!trimmed) return undefined;

  const tokens = tokenizeExpr(trimmed);
  if (!tokens || tokens.length === 0) return undefined;

  // Event handler / arrow function expressions like `()=>...` or `v=>...`
  if (tokens.some((t) => t.type === 'op' && t.value === '=>')) {
    return undefined;
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseTernary() {
    const cond = parseNullish();
    if (peek()?.value === '?') {
      consume();
      const truthy = parseTernary();
      if (peek()?.value === ':') consume();
      const falsy = parseTernary();
      return cond ? truthy : falsy;
    }
    return cond;
  }

  function parseNullish() {
    let left = parseOr();
    while (peek()?.value === '??') {
      consume();
      const right = parseOr();
      left = left ?? right;
    }
    return left;
  }

  function parseOr() {
    let left = parseAnd();
    while (peek()?.value === '||') {
      consume();
      const right = parseAnd();
      left = left || right;
    }
    return left;
  }

  function parseAnd() {
    let left = parseEquality();
    while (peek()?.value === '&&') {
      consume();
      const right = parseEquality();
      left = left && right;
    }
    return left;
  }

  function parseEquality() {
    let left = parseRelational();
    while (['===', '!==', '==', '!='].includes(peek()?.value)) {
      const op = consume().value;
      const right = parseRelational();
      if (op === '===') left = left === right;
      else if (op === '!==') left = left !== right;
      else if (op === '==') left = left == right;
      else left = left != right;
    }
    return left;
  }

  function parseRelational() {
    let left = parseAdditive();
    while (['<', '<=', '>', '>='].includes(peek()?.value)) {
      const op = consume().value;
      const right = parseAdditive();
      if (op === '<') left = left < right;
      else if (op === '<=') left = left <= right;
      else if (op === '>') left = left > right;
      else left = left >= right;
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (peek()?.value === '+' || peek()?.value === '-') {
      const op = consume().value;
      const right = parseMultiplicative();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (['*', '/', '%'].includes(peek()?.value)) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '*') left = left * right;
      else if (op === '/') left = left / right;
      else left = left % right;
    }
    return left;
  }

  function parseUnary() {
    const t = peek();
    if (t?.value === '!') {
      consume();
      return !parseUnary();
    }
    if (t?.value === '-') {
      consume();
      return -parseUnary();
    }
    if (t?.value === '+') {
      consume();
      return +parseUnary();
    }
    if (t?.type === 'ident' && t.value === 'typeof') {
      consume();
      return typeof parseUnary();
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let val = parsePrimary();
    while (pos < tokens.length) {
      const t = peek();
      if (t?.value === '.') {
        consume();
        const propTok = consume();
        if (!propTok || propTok.type !== 'ident' || BLOCKED_PROPS.has(propTok.value)) {
          return undefined;
        }
        if (peek()?.value === '(') {
          const args = parseArgList();
          val = callSafeMethod(val, propTok.value, args);
        } else if (val !== null && val !== undefined) {
          val =
            Object.hasOwn(val, propTok.value) || Array.isArray(val) || typeof val === 'string'
              ? val[propTok.value]
              : undefined;
        } else {
          val = undefined;
        }
      } else if (t?.value === '[') {
        consume();
        const idx = parseTernary();
        if (peek()?.value === ']') consume();
        if (val !== null && val !== undefined && !BLOCKED_PROPS.has(String(idx))) {
          val = val[idx];
        } else {
          val = undefined;
        }
      } else if (
        t?.value === '(' &&
        (val === String ||
          val === Number ||
          val === Boolean ||
          val === parseInt ||
          val === parseFloat)
      ) {
        const args = parseArgList();
        val = val(...args);
      } else {
        break;
      }
    }
    return val;
  }

  function parseArgList() {
    consume(); // '('
    const args = [];
    while (pos < tokens.length && peek()?.value !== ')') {
      const before = pos;
      args.push(parseTernary());
      if (pos === before) throw new Error('Unexpected token in argument list');
      if (peek()?.value === ',') {
        consume();
      } else if (peek()?.value !== ')') {
        throw new Error('Expected comma in argument list');
      }
    }
    if (peek()?.value !== ')') throw new Error('Expected closing paren');
    consume();
    return args;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) return undefined;

    if (t.type === 'number' || t.type === 'string') {
      consume();
      return t.value;
    }

    if (t.type === 'ident') {
      consume();
      if (t.value === 'true') return true;
      if (t.value === 'false') return false;
      if (t.value === 'null') return null;
      if (t.value === 'undefined') return undefined;
      if (t.value === 'Math') return SAFE_MATH;
      if (t.value === 'Number') return Number;
      if (t.value === 'String') return String;
      if (t.value === 'Boolean') return Boolean;
      if (t.value === 'parseInt') return parseInt;
      if (t.value === 'parseFloat') return parseFloat;
      if (Object.hasOwn(scope, t.value)) return scope[t.value];
      return undefined;
    }

    if (t.value === '(') {
      consume();
      const val = parseTernary();
      if (peek()?.value === ')') consume();
      return val;
    }

    if (t.value === '[') {
      consume();
      const arr = [];
      while (pos < tokens.length && peek()?.value !== ']') {
        const before = pos;
        arr.push(parseTernary());
        if (pos === before) throw new Error('Unexpected token in array');
        if (peek()?.value === ',') {
          consume();
        } else if (peek()?.value !== ']') {
          throw new Error('Expected comma in array');
        }
      }
      if (peek()?.value !== ']') throw new Error('Expected closing bracket');
      consume();
      return arr;
    }

    if (t.value === '{') {
      consume();
      const obj = {};
      while (pos < tokens.length && peek()?.value !== '}') {
        const before = pos;
        const keyTok = consume();
        if (!keyTok) break;
        const key = keyTok.value;
        let val;
        if (peek()?.value === ':') {
          consume();
          val = parseTernary();
        } else {
          val = Object.hasOwn(scope, key) ? scope[key] : undefined;
        }
        if (!BLOCKED_PROPS.has(String(key))) {
          obj[key] = val;
        }
        if (peek()?.value === ',') consume();
        if (pos === before) break;
      }
      if (peek()?.value === '}') consume();
      return obj;
    }

    return undefined;
  }

  try {
    const result = parseTernary();
    return pos === tokens.length ? result : undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Directive Expansion: {@body ...}, {#if ...}, {#each ...}, {expr}
// ---------------------------------------------------------------------------

function findMatchingBrace(str, openIdx) {
  let depth = 0;
  let inQuote = null;
  for (let i = openIdx; i < str.length; i++) {
    const ch = str[i];
    if (inQuote) {
      if (ch === '\\') {
        i++;
      } else if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inQuote = ch;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function applyBodyDirective(stmt, scope) {
  const clean = stmt.trim().replace(/^(?:const|let|var)\s+/, '');
  // Handle `const [r, setR] = DIL.useState(10)`
  const useStateMatch = clean.match(
    /^\[\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*(?:,\s*[a-zA-Z_$][a-zA-Z0-9_$]*)?\s*\]\s*=\s*DIL\.useState\(([\s\S]*)\)\s*;?$/,
  );
  if (useStateMatch) {
    const [, varName, initExpr] = useStateMatch;
    if (!BLOCKED_PROPS.has(varName)) {
      scope[varName] = evalSafeExpr(initExpr, scope);
    }
    return;
  }

  // Handle `name = expr`
  const assignMatch = clean.match(/^([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=\s*([\s\S]+?);?$/);
  if (assignMatch) {
    const [, varName, rhsExpr] = assignMatch;
    if (!BLOCKED_PROPS.has(varName)) {
      scope[varName] = evalSafeExpr(rhsExpr, scope);
    }
  }
}

function findMatchingBlockEnd(str, startIdx, openPrefix, closeTag) {
  let depth = 1;
  let i = startIdx;
  const branches = [];
  let branchStart = startIdx;

  while (i < str.length) {
    const open = str.indexOf('{', i);
    if (open === -1) break;
    const close = findMatchingBrace(str, open);
    if (close === -1) break;
    const tag = str.slice(open + 1, close).trim();

    if (tag.startsWith(openPrefix)) {
      depth++;
    } else if (tag === closeTag) {
      depth--;
      if (depth === 0) {
        branches.push({ body: str.slice(branchStart, open) });
        return { branches, endIdx: close + 1 };
      }
    } else if (
      depth === 1 &&
      openPrefix === '#if' &&
      (tag.startsWith(':else if ') || tag === ':else')
    ) {
      branches.push({ body: str.slice(branchStart, open), nextTag: tag });
      branchStart = close + 1;
    }
    i = close + 1;
  }
  return null;
}

function expandDirectives(input, scope, depth = 0) {
  if (depth > MAX_DIRECTIVE_DEPTH || input.length > MAX_EXPANDED_CHARS) {
    return input;
  }

  let out = '';
  let i = 0;

  while (i < input.length) {
    if (out.length > MAX_EXPANDED_CHARS) {
      return out;
    }

    const open = input.indexOf('{', i);
    if (open === -1) {
      out += input.slice(i);
      break;
    }

    // Preserve LaTeX math commands or braces preceded by backslash (e.g. \frac{r}{2}, \{)
    const beforeCtx = input.slice(Math.max(0, open - 64), open);
    if (
      (open > 0 && input[open - 1] === '\\') ||
      /\\[a-zA-Z]+(?:\s*\{[^{}]*\})*\s*$/.test(beforeCtx)
    ) {
      out += input.slice(i, open + 1);
      i = open + 1;
      continue;
    }

    out += input.slice(i, open);
    const close = findMatchingBrace(input, open);
    if (close === -1) {
      out += input.slice(open);
      break;
    }

    const inner = input.slice(open + 1, close).trim();

    if (inner.startsWith('@body ')) {
      applyBodyDirective(inner.slice(6), scope);
      // Swallow trailing newline after standalone {@body ...} line
      i = close + 1;
      if (input[i] === '\r') i++;
      if (input[i] === '\n') i++;
      continue;
    }

    if (inner.startsWith('#if ')) {
      const condExpr = inner.slice(4).trim();
      const block = findMatchingBlockEnd(input, close + 1, '#if', '/if');
      if (block) {
        const conds = [condExpr];
        for (const b of block.branches) {
          if (b.nextTag?.startsWith(':else if ')) {
            conds.push(b.nextTag.slice(9).trim());
          } else if (b.nextTag === ':else') {
            conds.push('true');
          }
        }
        for (let bi = 0; bi < block.branches.length; bi++) {
          if (evalSafeExpr(conds[bi], scope)) {
            out += expandDirectives(block.branches[bi].body, scope, depth + 1);
            break;
          }
        }
        i = block.endIdx;
        continue;
      }
    }

    if (inner.startsWith('#each ')) {
      const eachMatch = inner
        .slice(6)
        .trim()
        .match(
          /^([\s\S]+?)\s+as\s+([a-zA-Z_$][a-zA-Z0-9_$]*)(?:\s*,\s*([a-zA-Z_$][a-zA-Z0-9_$]*))?$/,
        );
      const block = findMatchingBlockEnd(input, close + 1, '#each', '/each');
      if (eachMatch && block) {
        const [, listExpr, itemVar, idxVar] = eachMatch;
        const list = evalSafeExpr(listExpr, scope);
        if (Array.isArray(list)) {
          const limit = Math.min(list.length, MAX_EACH_ITEMS);
          for (let idx = 0; idx < limit; idx++) {
            if (out.length > MAX_EXPANDED_CHARS) break;
            const childScope = { ...scope };
            if (!BLOCKED_PROPS.has(itemVar)) childScope[itemVar] = list[idx];
            if (idxVar && !BLOCKED_PROPS.has(idxVar)) childScope[idxVar] = idx;
            out += expandDirectives(block.branches[0].body, childScope, depth + 1);
          }
        }
        i = block.endIdx;
        continue;
      }
    }

    // Inline expression {expr}
    const val = evalSafeExpr(inner, scope);
    if (val === false || val === null) {
      // JSX omits false/null in child position
    } else if (val !== undefined && typeof val !== 'object' && typeof val !== 'function') {
      out += String(val);
    } else {
      out += input.slice(open, close + 1);
    }
    i = close + 1;
  }

  return out;
}

// ---------------------------------------------------------------------------
// Tag Parsing & HTML/SVG Rendering
// ---------------------------------------------------------------------------

function parseTagAttributes(attrStr, scope) {
  const attrs = {};
  let i = 0;
  const len = attrStr.length;

  while (i < len) {
    while (i < len && /\s/.test(attrStr[i])) i++;
    if (i >= len) break;

    let name = '';
    while (i < len && /[a-zA-Z0-9_:-]/.test(attrStr[i])) name += attrStr[i++];
    if (!name) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(attrStr[i])) i++;
    if (attrStr[i] !== '=') {
      attrs[name] = true;
      continue;
    }
    i++; // '='
    while (i < len && /\s/.test(attrStr[i])) i++;

    if (attrStr[i] === '"' || attrStr[i] === "'") {
      const q = attrStr[i++];
      let val = '';
      while (i < len && attrStr[i] !== q) val += attrStr[i++];
      if (i < len) i++;
      attrs[name] = val;
    } else if (attrStr[i] === '{') {
      const close = findMatchingBrace(attrStr, i);
      if (close !== -1) {
        const expr = attrStr.slice(i + 1, close);
        attrs[name] = evalSafeExpr(expr, scope);
        i = close + 1;
      } else {
        i++;
      }
    } else {
      let val = '';
      while (i < len && !/\s/.test(attrStr[i])) val += attrStr[i++];
      attrs[name] = val;
    }
  }

  return attrs;
}

function findTagOpenEnd(str, startIdx) {
  let inQuote = null;
  let braceDepth = 0;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (inQuote) {
      if (ch === '\\') i++;
      else if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '{') {
      braceDepth++;
    } else if (ch === '}' && braceDepth > 0) {
      braceDepth--;
    } else if (ch === '>' && braceDepth === 0) {
      const selfClosing = i > startIdx && str[i - 1] === '/';
      return { endIdx: i, selfClosing };
    }
  }
  return null;
}

function findMatchingCloseTag(str, tagName, searchStart) {
  const lowerTag = tagName.toLowerCase();
  let depth = 1;
  let i = searchStart;

  while (i < str.length) {
    const lt = str.indexOf('<', i);
    if (lt === -1) break;
    const match = str.slice(lt).match(/^<(\/)?([a-zA-Z][a-zA-Z0-9-]*)(?=[\s>/])/);
    if (!match || match[2].toLowerCase() !== lowerTag) {
      i = lt + 1;
      continue;
    }
    const isClosing = Boolean(match[1]);
    const openEnd = findTagOpenEnd(str, lt + match[0].length);
    if (!openEnd) break;
    if (isClosing) {
      depth--;
      if (depth === 0) {
        return {
          innerEnd: lt,
          outerEnd: openEnd.endIdx + 1,
        };
      }
    } else if (!openEnd.selfClosing) {
      depth++;
    }
    i = openEnd.endIdx + 1;
  }
  return null;
}

function sanitizeCssValue(val) {
  const str = String(val ?? '').trim();
  if (!str || /expression\s*\(|javascript:|url\s*\(/i.test(str)) return '';
  return str.replace(/[;"<>]/g, '');
}

function resolveDilBackground(bg) {
  const val = sanitizeCssValue(bg);
  if (!val) return '';
  if (val === 'surface-secondary') return 'var(--code-header-bg)';
  if (val === 'surface-primary') return 'var(--bg-card)';
  return val;
}

function resolveDilRadius(radius) {
  const map = { sm: '0.25rem', md: '0.375rem', lg: '0.75rem', xl: '1rem', full: '9999px' };
  return map[radius] || '';
}

const DANGEROUS_SVG_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed']);

function stripDangerousSvgTags(svg) {
  let out = '';
  let i = 0;

  while (i < svg.length) {
    const lt = svg.indexOf('<', i);
    if (lt === -1) {
      out += svg.slice(i);
      break;
    }

    const match = svg.slice(lt).match(/^<(\/)?([a-zA-Z][a-zA-Z0-9-]*)(?=[\s>/])/);
    if (!match || !DANGEROUS_SVG_TAGS.has(match[2].toLowerCase())) {
      out += svg.slice(i, lt + 1);
      i = lt + 1;
      continue;
    }

    const isClosing = Boolean(match[1]);
    const tagName = match[2];
    const openEnd = findTagOpenEnd(svg, lt + match[0].length);
    out += svg.slice(i, lt);

    if (!openEnd) {
      // Malformed dangerous tag; drop the '<' to prevent element injection
      i = lt + 1;
      continue;
    }

    if (isClosing || openEnd.selfClosing) {
      i = openEnd.endIdx + 1;
      continue;
    }

    const closeInfo = findMatchingCloseTag(svg, tagName, openEnd.endIdx + 1);
    i = closeInfo ? closeInfo.outerEnd : openEnd.endIdx + 1;
  }

  return out;
}

function renderSvgElement(rawSvg, scope) {
  // Expand any remaining {expr} inside SVG attributes/text
  const expanded = expandDirectives(rawSvg, scope);

  // Strip any <script>, <foreignObject>, <iframe>, <object>, <embed> elements
  let safe = stripDangerousSvgTags(expanded);

  // Normalize tag attributes: convert JSX camelCase SVG attrs and strip on* / javascript:
  safe = safe.replace(
    /<([a-zA-Z][a-zA-Z0-9-]*)(\s+[^>]*?)?(\/?)>/g,
    (m, tag, attrPart, selfClose) => {
      if (!attrPart) return `<${tag}${selfClose}>`;
      const parsed = parseTagAttributes(attrPart, scope);
      const outAttrs = [];
      for (const [k, v] of Object.entries(parsed)) {
        if (v === undefined || v === null || v === false) continue;
        if (/^on[a-z]/i.test(k)) continue;
        const mappedKey = SVG_ATTR_MAP[k] || k;
        if (typeof v === 'string' && /^\s*javascript:/i.test(v)) continue;
        if (v === true) {
          outAttrs.push(mappedKey);
        } else {
          outAttrs.push(`${mappedKey}="${escapeAttr(v)}"`);
        }
      }
      const attrStr = outAttrs.length ? ' ' + outAttrs.join(' ') : '';
      return `<${tag}${attrStr}${selfClose}>`;
    },
  );

  return `<div class="dil-svg-wrap">${safe}</div>`;
}

function dedentLines(text) {
  const lines = text.split(/\r?\n/);
  let minIndent = Infinity;
  for (const line of lines) {
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)/);
    if (m && m[1].length < minIndent) minIndent = m[1].length;
  }
  if (!Number.isFinite(minIndent) || minIndent === 0) return text.trim();
  return lines
    .map((l) => (l.length >= minIndent ? l.slice(minIndent) : l.trimStart()))
    .join('\n')
    .trim();
}

function renderDilTag(
  tagName,
  attrs,
  innerRaw,
  scope,
  renderMarkdownFn,
  renderInlineFn,
  renderToken,
) {
  const tag = tagName.toLowerCase();

  if (tag === 'grid') {
    const cols = Number(attrs.columns) > 0 ? Number(attrs.columns) : 1;
    const gap = Number(attrs.gap) >= 0 ? `gap: ${Number(attrs.gap) * 0.25}rem;` : '';
    const style = `--dil-cols: ${cols}; ${gap}`.trim();
    const innerHtml = renderDilChildren(
      innerRaw,
      scope,
      renderMarkdownFn,
      renderInlineFn,
      renderToken,
    );
    return `<div class="dil-grid" style="${escapeAttr(style)}">${innerHtml}</div>`;
  }

  if (tag === 'grid-item') {
    const styles = [];
    if (Number(attrs.colSpan) > 1) styles.push(`grid-column: span ${Number(attrs.colSpan)}`);
    if (Number(attrs.rowSpan) > 1) styles.push(`grid-row: span ${Number(attrs.rowSpan)}`);
    const styleAttr = styles.length ? ` style="${escapeAttr(styles.join('; '))}"` : '';
    const innerHtml = renderDilChildren(
      innerRaw,
      scope,
      renderMarkdownFn,
      renderInlineFn,
      renderToken,
    );
    return `<div class="dil-grid-item"${styleAttr}>${innerHtml}</div>`;
  }

  if (tag === 'box' || tag === 'card') {
    const classes = ['dil-box'];
    if (tag === 'card') classes.push('dil-card');
    if (attrs.border) classes.push('dil-box-border');
    if (attrs.direction === 'row') classes.push('dil-row');

    const styles = [];
    const bg = resolveDilBackground(attrs.background);
    if (bg) styles.push(`background: ${bg}`);
    const rad = resolveDilRadius(attrs.radius);
    if (rad) styles.push(`border-radius: ${rad}`);
    if (Number(attrs.padding) >= 0) styles.push(`padding: ${Number(attrs.padding) * 0.25}rem`);
    if (Number(attrs.gap) >= 0) styles.push(`gap: ${Number(attrs.gap) * 0.25}rem`);

    const styleAttr = styles.length ? ` style="${escapeAttr(styles.join('; '))}"` : '';
    const innerHtml = renderDilChildren(
      innerRaw,
      scope,
      renderMarkdownFn,
      renderInlineFn,
      renderToken,
    );
    return `<div class="${classes.join(' ')}"${styleAttr}>${innerHtml}</div>`;
  }

  if (tag === 'row') {
    const styles = [];
    if (attrs.justify === 'between') styles.push('justify-content: space-between');
    else if (attrs.justify === 'center') styles.push('justify-content: center');
    else if (attrs.justify === 'end') styles.push('justify-content: flex-end');
    if (attrs.align) styles.push(`align-items: ${sanitizeCssValue(attrs.align)}`);
    if (Number(attrs.gap) >= 0) styles.push(`gap: ${Number(attrs.gap) * 0.25}rem`);
    const styleAttr = styles.length ? ` style="${escapeAttr(styles.join('; '))}"` : '';
    const innerHtml = renderDilChildren(
      innerRaw,
      scope,
      renderMarkdownFn,
      renderInlineFn,
      renderToken,
    );
    return `<div class="dil-row"${styleAttr}>${innerHtml}</div>`;
  }

  if (DIL_INLINE_TEXT_TAGS.has(tag)) {
    const classes = [`dil-${tag}`];
    if (attrs.color)
      classes.push(`dil-color-${sanitizeCssValue(attrs.color).replace(/[^a-zA-Z0-9-]/g, '')}`);
    if (attrs.size)
      classes.push(`dil-size-${sanitizeCssValue(attrs.size).replace(/[^a-zA-Z0-9-]/g, '')}`);
    if (attrs.weight)
      classes.push(`dil-weight-${sanitizeCssValue(attrs.weight).replace(/[^a-zA-Z0-9-]/g, '')}`);
    if (attrs.tabularNums) classes.push('dil-tabular');
    const inlineRenderer = renderInlineFn || renderMarkdownFn;
    let innerHtml = inlineRenderer(dedentLines(innerRaw)).trim();
    innerHtml = innerHtml.replace(/^<p>([\s\S]*)<\/p>$/i, '$1');
    const el = tag === 'badge' || tag === 'label' || tag === 'button' ? 'span' : 'div';
    return `<${el} class="${classes.join(' ')}">${innerHtml}</${el}>`;
  }

  if (tag === 'divider') {
    return '<hr class="dil-divider" />';
  }

  if (tag === 'spacer') {
    const size = Number(attrs.size) > 0 ? Number(attrs.size) * 0.25 : 0.5;
    return `<div class="dil-spacer" style="height: ${size}rem;"></div>`;
  }

  if (tag === 'slider') {
    const min = Number.isFinite(Number(attrs.min)) ? Number(attrs.min) : 0;
    const max = Number.isFinite(Number(attrs.max)) ? Number(attrs.max) : 100;
    const val = Number.isFinite(Number(attrs.value)) ? Number(attrs.value) : min;
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    return `<div class="dil-slider" aria-label="Slider (${escapeAttr(val)})"><div class="dil-slider-track"><div class="dil-slider-fill" style="width: ${pct.toFixed(1)}%"></div><div class="dil-slider-thumb" style="left: ${pct.toFixed(1)}%"></div></div></div>`;
  }

  if (tag === 'asyncimage') {
    const label = attrs.alt || attrs.caption;
    return label ? `<div class="dil-caption">[Image: ${escapeText(label)}]</div>` : '';
  }

  return '';
}

function renderDilChildren(innerRaw, scope, renderMarkdownFn, renderInlineFn, renderToken) {
  const { text, placeholders } = extractDilBlocks(
    innerRaw,
    scope,
    renderMarkdownFn,
    renderInlineFn,
    renderToken,
  );
  const dedented = dedentLines(text);
  if (!dedented) return '';
  let rendered = renderMarkdownFn(dedented);
  for (const [id, html] of placeholders.entries()) {
    rendered = rendered.replace(`<p>${id}</p>`, () => html).replaceAll(id, () => html);
  }
  return rendered;
}

let dilPlaceholderCounter = 0;
let dilRenderSeq = 0;

function createDilRenderToken() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().slice(0, 8);
  }
  return `${Date.now().toString(36)}_${++dilRenderSeq}`;
}

function extractDilBlocks(
  input,
  scope,
  renderMarkdownFn,
  renderInlineFn,
  renderToken = createDilRenderToken(),
) {
  const placeholders = new Map();
  let out = '';
  let i = 0;

  while (i < input.length) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      out += input.slice(i);
      break;
    }

    const rest = input.slice(lt);
    const tagMatch = rest.match(/^<([a-zA-Z][a-zA-Z0-9-]*)(?=[\s>/])/);
    if (!tagMatch || !DIL_TOP_TAGS.has(tagMatch[1].toLowerCase())) {
      out += input.slice(i, lt + 1);
      i = lt + 1;
      continue;
    }

    const tagName = tagMatch[1];
    const lowerTag = tagName.toLowerCase();
    const openEnd = findTagOpenEnd(input, lt + tagMatch[0].length);
    if (!openEnd) {
      out += input.slice(i, lt + 1);
      i = lt + 1;
      continue;
    }

    const attrStr = input.slice(
      lt + tagMatch[0].length,
      openEnd.selfClosing ? openEnd.endIdx - 1 : openEnd.endIdx,
    );
    if (lowerTag === 'svg' && /\bclass\s*=\s*["']thinking-icon["']/.test(attrStr)) {
      out += input.slice(i, lt + 1);
      i = lt + 1;
      continue;
    }
    const attrs = parseTagAttributes(attrStr, scope);

    let outerEnd = openEnd.endIdx + 1;
    let innerRaw = '';

    if (!openEnd.selfClosing && !DIL_VOID_TAGS.has(lowerTag)) {
      const closeInfo = findMatchingCloseTag(input, tagName, outerEnd);
      if (!closeInfo) {
        out += input.slice(i, lt + 1);
        i = lt + 1;
        continue;
      }
      innerRaw = input.slice(outerEnd, closeInfo.innerEnd);
      outerEnd = closeInfo.outerEnd;
    }

    out += input.slice(i, lt);

    const renderedHtml =
      lowerTag === 'svg'
        ? renderSvgElement(input.slice(lt, outerEnd), scope)
        : renderDilTag(
            tagName,
            attrs,
            innerRaw,
            scope,
            renderMarkdownFn,
            renderInlineFn,
            renderToken,
          );

    const id = `@@HTML_DIL_${renderToken}_${dilPlaceholderCounter++}@@`;
    placeholders.set(id, renderedHtml);

    if (DIL_BLOCK_PLACEHOLDER_TAGS.has(lowerTag)) {
      out += `\n\n${id}\n\n`;
    } else {
      out += id;
    }

    i = outerEnd;
  }

  return { text: out, placeholders };
}

/**
 * Preprocess ChatGPT DIL / GenUI blocks and inline `<svg>` elements before
 * Markdown-to-HTML conversion.
 *
 * @param {string} mdText - Code-protected Markdown text.
 * @param {(text: string) => string} renderMarkdownFn - Markdown renderer for inner content.
 * @returns {{ text: string, placeholders: Map<string, string> }}
 */
export function preprocessDilMarkup(mdText, renderMarkdownFn, renderInlineFn = null) {
  const placeholders = new Map();
  if (!mdText) return { text: mdText, placeholders };

  const hasDilDirective = /\{(?:@body|#if|#each)\b/.test(mdText);
  const hasDilTag =
    /<(?:grid|grid-item|box|card|row|badge|title|text|caption|label|divider|spacer|slider|button|svg|AsyncImage)\b/i.test(
      mdText,
    );

  if (!hasDilDirective && !hasDilTag) {
    return { text: mdText, placeholders };
  }

  const scope = {};
  const expanded = hasDilDirective ? expandDirectives(mdText, scope) : mdText;
  return extractDilBlocks(expanded, scope, renderMarkdownFn, renderInlineFn);
}
