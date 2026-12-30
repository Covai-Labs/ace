import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

async function importFormatter() {
  return import('../content/formatters/html.js');
}

test('HTML page breaks start at the second prompt', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();
  const messages = ['Assistant', 'User', 'Assistant', 'User'].map((role) => ({
    role,
    content: role,
  }));
  const enabled = formatter.format({ messages }, { pageBreakPerPrompt: true });
  assert.match(enabled, /id="msg-card-3"[^>]*page-break-before/);
  assert.doesNotMatch(enabled, /id="msg-card-1"[^>]*page-break-before/);
  assert.doesNotMatch(formatter.format({ messages }), /id="msg-card-3"[^>]*page-break-before/);
});

test('HTML formatter returns correct file extension and MIME type', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  assert.equal(formatter.getFileExtension(), 'html');
  assert.equal(formatter.getMimeType(), 'text/html');
});

test('HTML formatter converts parsed conversation into structured HTML document', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Self-Consistency Test',
    messages: [
      { role: 'User', content: 'What is 2+2? Answer in code.\n\n```python\nprint(2+2)\n```' },
      {
        role: 'Assistant',
        content:
          'The answer is 4. Let us look at a table:\n\n| Expression | Value |\n|---|---|\n| 2+2 | 4 |\n\nAnd some math:\n$$x^2 + y^2 = z^2$$\n\nGood luck!',
      },
    ],
    metadata: {
      Source: 'ChatGPT',
      Model: 'GPT-4',
      Method: 'API',
    },
  };

  const output = formatter.format(conversation);

  // Check document header / metadata
  assert.ok(output.includes('<!DOCTYPE html>'));
  assert.ok(output.includes('<title>Self-Consistency Test</title>'));
  assert.ok(output.includes('<span class="badge">ChatGPT</span>'));
  assert.ok(output.includes('href="https://ace.covai.org/"'));
  assert.ok(output.includes('Model: GPT-4'));
  assert.ok(output.includes('Method: API'));
  assert.ok(output.includes('Self-Consistency Test</h1>'));
  assert.ok(output.includes('data-theme="modern-dark"'));
  assert.ok(output.includes('data-theme="nord"'));

  // Check message cards and styling
  assert.ok(output.includes('message-card role-user'));
  assert.ok(output.includes('message-card role-assistant'));

  // Check custom markdown block parsing (code blocks)
  assert.ok(output.includes('code-card'));
  assert.ok(output.includes('<span class="code-lang">python</span>'));
  assert.ok(output.includes('<code class="language-python">print(2+2)'));

  // Check custom table parsing
  assert.ok(output.includes('table-wrapper'));
  assert.ok(output.includes('<table>'));
  assert.ok(output.includes('<th style="text-align: left;">Expression</th>'));
  assert.ok(output.includes('<td style="text-align: left;">2+2</td>'));

  // Check math rendering wrapper
  assert.ok(output.includes('<span class="math-block">$$x^2 + y^2 = z^2$$</span>'));
});

test('HTML formatter unescapes backslash escapes inside headers and paragraphs', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Escape Test',
    messages: [
      {
        role: 'User',
        content:
          '### 1\\. Heading\n\nThis contains \\*\\*bold\\*\\* and \\*italic\\* and \\[link\\](https://example.com) and 2\\. item.',
      },
    ],
  };

  const output = formatter.format(conversation);

  assert.ok(output.includes('<h3>1. Heading</h3>'));
  assert.ok(
    output.includes(
      '<p>This contains **bold** and *italic* and [link](https://example.com) and 2. item.</p>',
    ),
  );
});

test('HTML formatter renders markdown images as img tags', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Image Test',
    messages: [
      {
        role: 'User',
        content:
          'Check out this image: ![Football Shoe](https://example.com/shoe.png) and another ![Chart](https://example.com/chart.jpg?param=1&val=2)',
      },
    ],
  };

  const output = formatter.format(conversation);

  assert.ok(output.includes('<img src="https://example.com/shoe.png" alt="Football Shoe"'));
  assert.ok(output.includes('<img src="https://example.com/chart.jpg?param=1&val=2" alt="Chart"'));
});

test('HTML formatter renders task list checkboxes, collapsible thinking blocks, per-message copy, syntax highlighting, and footer link', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Advanced Features Test',
    messages: [
      {
        role: 'User',
        content: '- [ ] Pending task\n- [x] Completed task',
      },
      {
        role: 'Assistant',
        content: '<think>Analyzing the user query...</think>\n\nHere is your solution.',
      },
    ],
  };

  const output = formatter.format(conversation);

  // Check task checkboxes
  assert.ok(output.includes('class="task-list"'));
  assert.ok(output.includes('<input type="checkbox" class="task-checkbox" disabled>'));
  assert.ok(output.includes('<input type="checkbox" class="task-checkbox" disabled checked>'));

  // Check collapsible thinking block
  assert.ok(output.includes('<details class="thinking-block">'));
  assert.ok(output.includes('Thinking Process</summary>'));
  assert.ok(output.includes('class="thinking-content"'));
  assert.ok(output.includes('Analyzing the user query...'));
  // Closing tags must stay raw elements, not escaped paragraph text
  assert.ok(output.includes('</div>\n</details>'));
  assert.ok(!output.includes('&lt;/div&gt;'));
  assert.ok(!output.includes('&lt;/details&gt;'));

  // Check per-message copy button
  assert.ok(output.includes('copy-msg-btn'));

  // Check Prism syntax highlighting script & offline tokens
  assert.ok(output.includes('prism') || output.includes('Prism'));
  assert.ok(output.includes('.token.keyword'));

  // Check export footer branding link
  assert.ok(output.includes('<footer class="export-footer">'));
  assert.ok(
    output.includes('href="https://ai-chat-exporter.org/"') ||
      output.includes('href="https://ace.covai.org/"'),
  );
});

test('HTML formatter omits export footer when includeAttribution is false', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'No Footer Test',
    messages: [{ role: 'User', content: 'Hello' }],
    metadata: { Source: 'Claude' },
  };

  const withFooter = formatter.format(conversation);
  assert.ok(withFooter.includes('<footer class="export-footer">'));

  const withoutFooter = formatter.format(conversation, { includeAttribution: false });
  assert.ok(!withoutFooter.includes('<footer class="export-footer">'));
  assert.ok(!withoutFooter.includes('href="https://ace.covai.org/"'));
  assert.ok(withoutFooter.includes('<title>No Footer Test</title>'));
});

test('HTML formatter omits Original Link when includeLink is false', async () => {
  const { HtmlFormatter } = await importFormatter();
  const html = new HtmlFormatter().format(
    {
      title: 'Private HTML Chat',
      url: 'https://gemini.google.com/app/abc',
      messages: [{ role: 'Assistant', content: 'Hi there' }],
      metadata: { Source: 'Gemini', Link: 'https://gemini.google.com/app/abc', Model: '2.5 Pro' },
    },
    { includeLink: false },
  );
  assert.ok(!html.includes('Original Link'));
  assert.ok(!html.includes('gemini.google.com/app/abc'));
  assert.ok(html.includes('Model: 2.5 Pro'));
});

test('HTML formatter formats LaTeX math equations with bracket and dollar delimiters', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'LaTeX Math Test',
    messages: [
      {
        role: 'Assistant',
        content:
          "Euler's identity is \\[ e^{i\\pi} + 1 = 0 \\] and inline equation is \\( e^{ix} = \\cos x + i\\sin x \\).",
      },
    ],
  };

  const output = formatter.format(conversation);

  assert.ok(output.includes('<span class="math-block">$$ e^{i\\pi} + 1 = 0 $$</span>'));
  assert.ok(output.includes('<span class="math-inline">$e^{ix} = \\cos x + i\\sin x$</span>'));
});

test('HTML formatter formats multi-line LaTeX math blocks without stripping slashes or injecting line breaks', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Multi-line Math Test',
    messages: [
      {
        role: 'Assistant',
        content:
          '### Average Treatment Effect (ATE)\n\n' +
          '\\[\n\\boxed{\\operatorname{ATE}=\\mathbb{E}[Y(1)-Y(0)]}\n\\]\n\n' +
          'Multi-line dollar math:\n\n' +
          '$$\n\\tau = \\mathbb{E}[Y(1)] - \\mathbb{E}[Y(0)]\n$$\n\n' +
          'where $Y(1)$ is treated.',
      },
    ],
  };

  const output = formatter.format(conversation);

  assert.ok(
    output.includes(
      '<span class="math-block">$$\\boxed{\\operatorname{ATE}=\\mathbb{E}[Y(1)-Y(0)]}$$</span>',
    ),
  );
  assert.ok(
    output.includes(
      '<span class="math-block">$$\\tau = \\mathbb{E}[Y(1)] - \\mathbb{E}[Y(0)]$$</span>',
    ),
  );
  assert.ok(output.includes('<span class="math-inline">$Y(1)$</span>'));
  // Ensure square brackets are NOT stripped to literal unescaped [ or ]
  assert.ok(!output.includes('<p>[<br>'));
  assert.ok(!output.includes('<br>]<br>'));
});

test('HTML formatter formats inline math without fragmenting list items or injecting extra lines (Issue #58)', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Inline Math List Test',
    messages: [
      {
        role: 'Assistant',
        content:
          "* Initial Symmetrical Short-Circuit Current ($$I''_k$$): The foundational RMS value used to size the breaking capacity of protective devices. It is calculated using the formula $$I''_k = c \\cdot U_n / (\\sqrt{3} \\cdot Z_k)$$, where c is a voltage factor,\n\n" +
          'Standalone formula should still be on its own line:\n\n' +
          '$$E = mc^2$$\n\n' +
          'Concluding note.',
      },
    ],
  };

  const output = formatter.format(conversation);

  // The bullet item must remain a single, intact list item with inline math
  assert.ok(
    output.includes(
      '<li>Initial Symmetrical Short-Circuit Current (<span class="math-inline">$I\'\'_k$</span>): The foundational RMS value used to size the breaking capacity of protective devices. It is calculated using the formula <span class="math-inline">$I\'\'_k = c \\cdot U_n / (\\sqrt{3} \\cdot Z_k)$</span>, where c is a voltage factor,</li>',
    ),
  );

  // Standalone math block must still be isolated on its own line in a math-block
  assert.ok(output.includes('<p><span class="math-block">$$E = mc^2$$</span></p>'));
  assert.ok(output.includes('<p>Standalone formula should still be on its own line:</p>'));
  assert.ok(output.includes('<p>Concluding note.</p>'));
});

test('HTML formatter escapes malicious codeLang tags and untrusted details tags', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Security Sanity Test',
    messages: [
      {
        role: 'User',
        content:
          '```html"><script>alert(1)</script>\nconsole.log("XSS");\n```\n\n<details><script>alert(2)</script></details>',
      },
    ],
  };

  const output = formatter.format(conversation);

  // Assert codeLang is HTML-escaped
  assert.ok(!output.includes('<span class="code-lang">html"><script>alert(1)</script></span>'));
  assert.ok(output.includes('html&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'));

  // Assert untrusted details/script tags are HTML-escaped
  assert.ok(!output.includes('<details><script>alert(2)</script></details>'));
  assert.ok(
    output.includes('&lt;details&gt;&lt;script&gt;alert(2)&lt;/script&gt;&lt;/details&gt;'),
  );
});

test('HTML formatter preserves multi-line user inputs and paragraph line breaks with br tags', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Multi-line Prompt Test',
    messages: [
      {
        role: 'User',
        content: 'this\nis\na\nsentence\n\nSecond paragraph line 1\nSecond paragraph line 2',
      },
    ],
  };

  const output = formatter.format(conversation);

  assert.ok(output.includes('<p>this<br>\nis<br>\na<br>\nsentence</p>'));
  assert.ok(output.includes('<p>Second paragraph line 1<br>\nSecond paragraph line 2</p>'));
});

test('HTML formatter resolves reference-style images with bottom definitions', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Reference Images Test',
    messages: [
      {
        role: 'Assistant',
        content:
          'Here is a diagram:\n\n![my diagram][image-1]\n\n<!-- Image References -->\n\n[image-1]: data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      },
    ],
  };
  const output = formatter.format(conversation);

  assert.ok(
    output.includes(
      '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" alt="my diagram"',
    ),
  );
  // Definition lines should not appear as raw text
  assert.ok(!output.includes('[image-1]: data:image'));
});

test('HTML formatter sanitizes and escapes malicious reference URLs to prevent attribute injection', async () => {
  const { HtmlFormatter, sanitizeUrl } = await importFormatter();
  const formatter = new HtmlFormatter();

  // Test sanitizeUrl unit logic
  assert.equal(sanitizeUrl('javascript:alert(1)', false), '');
  assert.equal(sanitizeUrl('javascript:alert(1)', true), '');
  assert.equal(sanitizeUrl('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==', true), '');
  assert.equal(
    sanitizeUrl('https://example.com/img.png" onerror="alert(1)', true),
    'https://example.com/img.png&quot; onerror=&quot;alert(1)',
  );

  const conversation = {
    title: 'Security Injection Test',
    messages: [
      {
        role: 'Assistant',
        content: [
          '[Click me][xss-link]',
          '',
          '![Image XSS][xss-img]',
          '',
          '[xss-link]: javascript:alert(document.domain)',
          '[xss-img]: https://example.com/pic.png"onerror="alert(1)',
        ].join('\n'),
      },
    ],
  };

  const output = formatter.format(conversation);

  // javascript: link must not be rendered as an active href link
  assert.ok(!output.includes('href="javascript:'));
  // attribute injection quotes must be escaped as &quot;
  assert.ok(!output.includes('onerror="alert(1)"'));
  assert.ok(output.includes('&quot;onerror=&quot;'));
});

test('HTML formatter keeps underscores inside words instead of italicising them', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Underscore Test',
    messages: [
      {
        role: 'User',
        content:
          'Open relatorio_final_v2.pdf, _.html - Search (09_10_2026).html and file__v2__final.txt, then rename snake_case_name.\n\n' +
          'This is _emphasis_ and __strong__ text, and (_also_) here.\n\n' +
          'Same line: _.html - Report (09_10_2026).html and _word_ and __bold__.\n\n' +
          'Nested: __outer _inner_ outer__ and __.cache and __last__.',
      },
    ],
  };

  const output = formatter.format(conversation);

  assert.ok(output.includes('relatorio_final_v2.pdf'));
  assert.ok(output.includes('_.html - Search (09_10_2026).html'));
  assert.ok(output.includes('file__v2__final.txt'));
  assert.ok(output.includes('snake_case_name'));
  assert.ok(output.includes('<em>emphasis</em>'));
  assert.ok(output.includes('<strong>strong</strong>'));
  assert.ok(output.includes('(<em>also</em>)'));
  assert.ok(output.includes('_.html - Report (09_10_2026).html and <em>word</em>'));
  assert.ok(output.includes('<strong>bold</strong>'));
  assert.ok(output.includes('<strong>outer <em>inner</em> outer</strong>'));
  assert.ok(output.includes('__.cache and <strong>last</strong>'));
});

test('HTML formatter handles an unclosed underscore run without slowing down', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const text = '__' + 'a_'.repeat(30) + 'z';
  const conversation = { title: 'Unclosed', messages: [{ role: 'User', content: text }] };

  const start = performance.now();
  const output = formatter.format(conversation);
  assert.ok(performance.now() - start < 1000, 'an unclosed __ should fail fast, not backtrack');
  assert.ok(output.includes(text));
});

test('HTML formatter still renders ___bold italic___ with underscores', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Bold italic',
    messages: [{ role: 'User', content: 'A ___bold italic___ phrase and a ___name_v2___ too.' }],
  };

  const output = formatter.format(conversation);
  assert.ok(output.includes('<strong><em>bold italic</em></strong>'));
  assert.ok(output.includes('<strong><em>name_v2</em></strong>'));
});

test('HTML formatter closes emphasis before trailing underscores and keeps inner runs', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Underscore runs',
    messages: [{ role: 'User', content: 'See __bold___ and _word__ here, then _name__v2_ too.' }],
  };

  const output = formatter.format(conversation);
  assert.ok(output.includes('<strong>bold</strong>_ and <em>word</em>_ here'));
  assert.ok(output.includes('<em>name__v2</em>'));
});

test('HTML formatter preserves Gemini images and links in output', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Gemini Images and Links',
    messages: [
      {
        role: 'Model',
        content:
          'Here is the formula diagram:\n\n' +
          '![Euler Diagram](https://encrypted-tbn2.gstatic.com/licensed-image?q=tbn:12345)\n\n' +
          '<Image alt="Inline XML image" caption="Complex plane" src="https://lh3.googleusercontent.com/pic.png"/>\n\n' +
          'For details see [Nature Paper](https://nature.com/articles/123).',
      },
    ],
    metadata: { Source: 'Gemini' },
  };

  const output = formatter.format(conversation);
  assert.ok(
    output.includes('src="https://encrypted-tbn2.gstatic.com/licensed-image?q=tbn:12345"'),
    'Standard markdown image should render with gstatic URL',
  );
  assert.ok(
    output.includes('src="https://lh3.googleusercontent.com/pic.png"'),
    '<Image> XML tag fallback should render with googleusercontent URL',
  );
  assert.ok(
    output.includes('<a href="https://nature.com/articles/123"'),
    'Hyperlinked text should be preserved as clickable link',
  );
});

test('HTML formatter preserves code blocks containing JSX <Image> tags without modifying them', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'JSX Code Blocks',
    messages: [
      {
        role: 'Model',
        content:
          'Here is a Next.js component:\n\n' +
          '```jsx\n' +
          'import Image from "next/image";\n' +
          'export default function Avatar() {\n' +
          '  return <Image src="/avatar.png" alt="User avatar" width={50} height={50} />;\n' +
          '}\n' +
          '```\n\n' +
          'And inline: `<Image src="test" />` is JSX.',
      },
    ],
    metadata: { Source: 'Gemini' },
  };

  const output = formatter.format(conversation);
  assert.ok(
    output.includes(
      '&lt;Image src=&quot;/avatar.png&quot; alt=&quot;User avatar&quot; width={50} height={50} /&gt;',
    ) || output.includes('<Image src="/avatar.png" alt="User avatar" width={50} height={50} />'),
    'Code block containing JSX <Image> tag should be preserved in code block',
  );
  assert.ok(
    !output.includes('<img src="/avatar.png"'),
    'Code block JSX <Image> tag must not be converted into an <img> HTML tag',
  );
  assert.ok(
    output.includes('<code>&lt;Image src=&quot;test&quot; /&gt;</code>') ||
      output.includes('<code><Image src="test" /></code>'),
    'Inline code block should preserve <Image> tag',
  );
});

test('HTML formatter includes print media styles with @page background and aligned header/footer padding', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const conversation = {
    title: 'Print padding test',
    messages: [{ role: 'User', content: 'Testing print styles' }],
  };

  const output = formatter.format(conversation);

  const printMatch = output.match(/@media print\s*\{([\s\S]*?)\n\s*\}\s*<\/style>/);
  assert.ok(printMatch, 'Should contain @media print styles block');
  const printCss = printMatch[1];

  assert.ok(
    printCss.includes('background: var(--bg-app);'),
    '@page should set background to match theme for seamless full-bleed printing',
  );
  assert.ok(
    /header\s*\{[^}]*padding:\s*0\s+1\.5rem\s+1\.25rem\s+1\.5rem\s*!important;/.test(printCss),
    'header in print styles should have 1.5rem horizontal padding matching message-card content',
  );
  assert.ok(
    /\.article-card\s*\{[^}]*padding:\s*1\.25rem\s+1\.5rem\s*!important;/.test(printCss) &&
      /\.article-card\s*\{[^}]*box-sizing:\s*border-box\s*!important;/.test(printCss),
    'article-card in print styles should have matching padding and border-box sizing',
  );
  assert.ok(
    /\.export-footer\s*\{[^}]*padding:\s*0\s+1\.5rem\s*!important;/.test(printCss) &&
      /\.export-footer\s*\{[^}]*box-sizing:\s*border-box\s*!important;/.test(printCss),
    'export-footer in print styles should have 1.5rem horizontal padding and border-box sizing',
  );
});

test('HTML formatter keeps light themes light, including code blocks and Prism tokens', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const output = formatter.format({
    title: 'Light theme test',
    messages: [{ role: 'User', content: 'Testing light styles' }],
  });

  assert.match(
    output,
    /:root, \[data-theme="modern-light"\]\s*\{[^}]*--code-bg:\s*#f6f8fa[^}]*--code-text:\s*#24292f/s,
    'Modern Light should use a light code surface',
  );
  assert.match(
    output,
    /\[data-theme="solarized-light"\]\s*\{[^}]*--code-bg:\s*#eee8d5[^}]*--code-text:\s*#586e75/s,
    'Solarized Light should use a light code surface',
  );
  assert.match(
    output,
    /:is\(\[data-theme='modern-light'\], \[data-theme='github-light'\], \[data-theme='solarized-light'\]\)\s+pre\[class\*='language-'\]/,
    'Light themes should neutralize the bundled dark Prism background',
  );
  assert.match(output, /background-color:\s*transparent\s*!important/);
  assert.match(
    output,
    /\.token\.keyword\s*\{\s*color:\s*#7c3aed/s,
    'Light themes should use a high-contrast light-palette keyword color',
  );
  assert.match(
    output,
    /\.token\.string[\s\S]*?color:\s*#0f766e/,
    'Light themes should use a distinct string token color',
  );
  assert.doesNotMatch(output, /data-export-light-mode/);
  assert.doesNotMatch(output, /export-light-mode-print-style/);
});

test('HTML formatter keeps HTML code blocks intact across </div> and template literals (Issue #242)', async () => {
  const { markdownToHtml } = await importFormatter();

  const md = [
    '```html',
    '<!DOCTYPE html>',
    '<html>',
    '<body>',
    '  <div id="app">Hello</div>',
    '</div>',
    '<script>',
    '  const name = `world`;',
    '  console.log(`Hi ${name}`);',
    '</script>',
    '</body>',
    '</html>',
    '```',
    '',
    'Usa el código con precaución.',
  ].join('\n');

  const html = markdownToHtml(md);
  const codeCards = html.match(/<div class="code-card">/g) || [];
  assert.equal(codeCards.length, 1, 'Expected a single code-card for the entire HTML snippet');
  assert.ok(html.includes('<code class="language-html">'));
  assert.ok(html.includes('&lt;/div&gt;'));
  assert.ok(html.includes('const name = `world`;'));
  assert.ok(html.includes('console.log(`Hi ${name}`);'));
  assert.ok(html.includes('&lt;/script&gt;'));
  assert.ok(html.includes('&lt;/html&gt;'));
  assert.ok(html.includes('<p>Usa el código con precaución.</p>'));
});

test('HTML formatter respects 4+ backtick and tilde fences without closing early', async () => {
  const { markdownToHtml } = await importFormatter();

  const md = [
    '````markdown',
    'Example:',
    '```js',
    'const x = 1;',
    '```',
    '````',
    '',
    '~~~python',
    'print("hello")',
    '~~~',
  ].join('\n');

  const html = markdownToHtml(md);
  const codeCards = html.match(/<div class="code-card">/g) || [];
  assert.equal(codeCards.length, 2, 'Expected two intact code-cards');
  assert.ok(html.includes('<code class="language-markdown">'));
  assert.ok(html.includes('```js\nconst x = 1;\n```'));
  assert.ok(html.includes('<code class="language-python">print(&quot;hello&quot;)</code>'));
});

test('HTML formatter keeps currency amounts as text instead of inline math', async () => {
  const { markdownToHtml } = await importFormatter();

  const currency =
    'desde $15 hasta $200+ y **Claude Opus 5.5** ($4,00), rango $0.30-$0.75/1M y **$20** / mes';
  const html = markdownToHtml(currency);

  assert.ok(!html.includes('<span class="math-inline">$15'));
  assert.ok(!html.includes('<span class="math-inline">$20'));
  assert.ok(html.includes('desde $15 hasta $200+'));
  assert.ok(html.includes('<strong>Claude Opus 5.5</strong>'));
  assert.ok(html.includes('<strong>$20</strong> / mes'));

  // Real inline math is still extracted
  const mathHtml = markdownToHtml('For $x^2$ and $\\frac{1}{2}$ it works');
  assert.ok(mathHtml.includes('<span class="math-inline">$x^2$</span>'));
  assert.ok(mathHtml.includes('<span class="math-inline">$\\frac{1}{2}$</span>'));

  // Explicit \(...\) math remains math even when followed by a digit
  const explicit = markdownToHtml('Value \\(x\\)2 and \\(a*b*c\\)2');
  assert.ok(explicit.includes('<span class="math-inline">$x$</span>'));
  assert.ok(explicit.includes('<span class="math-inline">$a*b*c$</span>'));
  assert.ok(!explicit.includes('<em>b</em>'));

  // Embedded $$...$$ inline math stays protected
  const embedded = markdownToHtml('For $$ a*b*c $$, continue');
  assert.ok(embedded.includes('class="math-inline"'));
  assert.ok(!embedded.includes('<em>b</em>'));
});

test('exported HTML never treats currency as math and renders math spans explicitly', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const output = formatter.format({
    title: 'Currency',
    messages: [{ role: 'Assistant', content: 'desde $15 hasta $200+ and $x^2$\n\n$$E=mc^2$$' }],
  });

  const fnSource = output.match(/function renderMath\(\) \{[\s\S]*?\n {4}\}\n/);
  assert.ok(fnSource, 'expected the exported renderMath() function');

  const { document } = parseHTML(output);

  const calls = [];
  const mockRenderMath = (el, options) => {
    calls.push({
      tag: String(el.tagName || '').toLowerCase(),
      cls: String(el.className || ''),
      delimiters: Array.from(options.delimiters, (d) => d.left),
    });
  };

  // Execute the generated script exactly as the exported page does on load.
  // A vm sandbox keeps the evaluation isolated from the test process.
  vm.runInNewContext(`${fnSource[0]}\nrenderMath();`, {
    window: { renderMathInElement: mockRenderMath },
    document,
    renderMathInElement: mockRenderMath,
  });

  // Currency stays plain text, and no page-wide pass uses bare $ delimiters.
  assert.ok(document.body.textContent.includes('desde $15 hasta $200+'));
  const bodyCall = calls.find((call) => call.tag === 'body');
  assert.ok(bodyCall, 'expected the page-wide KaTeX pass');
  assert.deepEqual(bodyCall.delimiters, ['\\[', '\\(']);

  // Both math span types are rendered explicitly.
  const inlineCall = calls.find((call) => call.cls.includes('math-inline'));
  assert.ok(inlineCall, 'expected math-inline to be rendered');
  assert.deepEqual(inlineCall.delimiters, ['$']);
  const blockCall = calls.find((call) => call.cls.includes('math-block'));
  assert.ok(blockCall, 'expected math-block to be rendered');
  assert.deepEqual(blockCall.delimiters, ['$$']);
});

test('HTML formatter renders nested unordered and mixed lists without literal asterisks (Issue #259)', async () => {
  const { markdownToHtml } = await importFormatter();

  const md = [
    '* Parent one',
    '    * Child A',
    '        * Grandchild i',
    '    * Child B',
    '* Parent two',
    '  * Two-space child',
    '',
    '1. Ordered parent',
    '    * Nested bullet',
    '2. Second ordered',
  ].join('\n');

  const html = markdownToHtml(md);

  assert.equal(
    html,
    [
      '<ul>',
      '<li>Parent one',
      '<ul>',
      '<li>Child A',
      '<ul>',
      '<li>Grandchild i</li>',
      '</ul>',
      '</li>',
      '<li>Child B</li>',
      '</ul>',
      '</li>',
      '<li>Parent two',
      '<ul>',
      '<li>Two-space child</li>',
      '</ul>',
      '</li>',
      '</ul>',
      '<ol>',
      '<li>Ordered parent',
      '<ul>',
      '<li>Nested bullet</li>',
      '</ul>',
      '</li>',
      '<li>Second ordered</li>',
      '</ol>',
      '',
    ].join('\n'),
  );
  assert.ok(!html.includes('<p>*'));
});

test('HTML formatter switches list type at the same indentation level', async () => {
  const { markdownToHtml } = await importFormatter();

  const html = markdownToHtml('* Bullet item\n1. Ordered item');

  assert.equal(html, '<ul>\n<li>Bullet item</li>\n</ul>\n<ol>\n<li>Ordered item</li>\n</ol>\n');
});

test('HTML formatter does not import external Google Fonts (Issue #258)', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();

  const output = formatter.format({
    title: 'Offline Export',
    messages: [{ role: 'User', content: 'Hello' }],
  });

  assert.ok(!output.includes('fonts.googleapis.com'));
  assert.ok(!output.includes('fonts.gstatic.com'));
});

test('markdownToHtml decodes &#x20; and &#32; space entities outside code', async () => {
  const { markdownToHtml } = await importFormatter();
  const md = [
    'What u say ? &#x20;',
    '',
    '&#x20;   Hi Mozilla Curation Team,',
    '',
    'Inline `&#x20;` and &#32;text.',
    '',
    '```html',
    '<span>&#x20;</span>',
    '```',
  ].join('\n');

  const html = markdownToHtml(md);
  assert.ok(html.includes('Hi Mozilla Curation Team,'));
  assert.ok(html.includes('<code>&amp;#x20;</code>'));
  assert.ok(html.includes('&lt;span&gt;&amp;#x20;&lt;/span&gt;'));
  assert.ok(!html.includes('What u say ? &amp;#x20;'));
  assert.ok(!html.includes('&amp;#x20;   Hi'));
  assert.ok(!html.includes('&amp;#32;text'));
});

test('markdownToHtml preserves escaped pipes in table cells and code spans', async () => {
  const { markdownToHtml } = await importFormatter();
  const md = [
    '| Parameter | Description |',
    '| --- | --- |',
    '| `/d [p\\|u:]xx:yy` | Option A \\| Option B |',
    '| `-protectors -delete <unidad:> [-type <tipo> \\| -ID <guid>]` | Single cell |',
  ].join('\n');

  const html = markdownToHtml(md);
  assert.ok(html.includes('<code>/d [p|u:]xx:yy</code>'), html);
  assert.ok(html.includes('Option A | Option B</td>'), html);
  assert.ok(
    html.includes(
      '<code>-protectors -delete &lt;unidad:&gt; [-type &lt;tipo&gt; | -ID &lt;guid&gt;]</code>',
    ),
    html,
  );
  // Each row must have exactly 2 cells (2 <th>, 4 <td>)
  assert.equal((html.match(/<th\b/g) || []).length, 2, html);
  assert.equal((html.match(/<td\b/g) || []).length, 4, html);
});

test('HTML formatter keeps escaped literal bracketed prose inline instead of display math (#310)', async () => {
  const { HtmlFormatter, markdownToHtml } = await importFormatter();
  const prose =
    'It displays \\[source unavailable\\] (for example \\[Bug\\] or \\[read-only\\]) inline.';
  const html = markdownToHtml(prose);

  assert.ok(!html.includes('math-block'), html);
  assert.ok(html.includes('[source unavailable]'), html);
  assert.ok(html.includes('[Bug]'), html);
  assert.ok(html.includes('[read-only]'), html);
  assert.equal((html.match(/<p>/g) || []).length, 1, html);

  const formatter = new HtmlFormatter();
  const output = formatter.format({
    title: 'Bracketed Prose Test',
    messages: [
      {
        role: 'Assistant',
        content: `${prose}\n\nAnd real math: \\[ a - b \\] plus \\[ e^{i\\pi} + 1 = 0 \\].`,
      },
    ],
  });
  assert.ok(
    output.includes('It displays [source unavailable] (for example [Bug] or [read-only]) inline.'),
  );
  assert.ok(output.includes('<span class="math-block">$$ a - b $$</span>'));
  assert.ok(output.includes('<span class="math-block">$$ e^{i\\pi} + 1 = 0 $$</span>'));

  const multilineSimple = formatter.format({
    title: 'Multiline Simple Math Test',
    messages: [{ role: 'Assistant', content: '\\[\nx\n\\]' }],
  });
  assert.ok(multilineSimple.includes('<span class="math-block">$$x$$</span>'), multilineSimple);
});

test('HTML formatter wraps long unspaced URLs in screen and print stylesheets (#310)', async () => {
  const { HtmlFormatter } = await importFormatter();
  const formatter = new HtmlFormatter();
  const output = formatter.format({
    title: 'Long URL Wrapping Test',
    messages: [
      {
        role: 'Assistant',
        content: `https://copilot.cloud.microsoft/chat/share/${'eyJ'.repeat(30)}`,
      },
    ],
  });

  assert.match(output, /\.message-content\s*\{[^}]*overflow-wrap:\s*anywhere;/s);
  assert.match(
    output,
    /\.message-content a,\s*\.article-card a\s*\{[^}]*overflow-wrap:\s*anywhere;/s,
  );
  assert.match(
    output,
    /@media print\s*\{[\s\S]*\.message-content,\s*\.message-content a,\s*\.article-card,\s*\.article-card a\s*\{[^}]*overflow-wrap:\s*anywhere\s*!important;/,
  );
});
