'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFrontMatter, renderMarkdown } = require('../scripts/markdown.js');

function check(name, cases) {
  test(name, () => {
    for (const [source, expected] of cases) assert.equal(renderMarkdown(source), expected, source);
  });
}

check('제목', [
  ['# 하나', '<h1>하나</h1>'],
  ['###### 여섯 ##', '<h6>여섯</h6>'],
  ['## C# 언어', '<h2>C# 언어</h2>'],
  ['##', '<h2></h2>'],
  ['#태그', '<p>#태그</p>'],
]);

check('문단과 줄바꿈', [
  ['가\n나\n\n다', '<p>가\n나</p>\n<p>다</p>'],
  ['가  \n나', '<p>가<br>\n나</p>'],
  ['가\\\n나', '<p>가<br>\n나</p>'],
  ['가\r\n나\r\n\r\n다', '<p>가\n나</p>\n<p>다</p>'],
  ['\uFEFF# 가', '<h1>가</h1>'],
  ['그해는\n2026. 1월이었다', '<p>그해는\n2026. 1월이었다</p>'],
]);

check('강조', [
  ['**굵게** *기울임*', '<p><strong>굵게</strong> <em>기울임</em></p>'],
  ['__굵게__ _기울임_', '<p><strong>굵게</strong> <em>기울임</em></p>'],
  ['***둘 다***', '<p><em><strong>둘 다</strong></em></p>'],
  ['**"강조"**는', '<p><strong>&quot;강조&quot;</strong>는</p>'],
  ['**가 *나* 다**', '<p><strong>가 <em>나</em> 다</strong></p>'],
  ['**가 *나***', '<p><strong>가 <em>나</em></strong></p>'],
  ['***가** 나*', '<p><em><strong>가</strong> 나</em></p>'],
  ['***가* 나**', '<p><strong><em>가</em> 나</strong></p>'],
  ['snake_case_name', '<p>snake_case_name</p>'],
  ['2 * 3 * 4', '<p>2 * 3 * 4</p>'],
  ['**안 닫힘', '<p>**안 닫힘</p>'],
  ['\\*별표\\*', '<p>*별표*</p>'],
]);

check('인라인 코드', [
  ['`**a** <b>`', '<p><code>**a** &lt;b&gt;</code></p>'],
  ['`` a`b ``', '<p><code>a`b</code></p>'],
  ['*가 `*` 나*', '<p><em>가 <code>*</code> 나</em></p>'],
  ['`안 닫힘', '<p>`안 닫힘</p>'],
]);

check('링크와 이미지', [
  ['[가](a.html)', '<p><a href="a.html">가</a></p>'],
  ['[가](a.html "제목")', '<p><a href="a.html" title="제목">가</a></p>'],
  ['[**가**](https://a.com/x_(y)?a=1&b=2)', '<p><a href="https://a.com/x_(y)?a=1&amp;b=2"><strong>가</strong></a></p>'],
  ['![그림](a.png)', '<p><img src="a.png" alt="그림"></p>'],
  ['[![그림](a.png)](b.html)', '<p><a href="b.html"><img src="a.png" alt="그림"></a></p>'],
  ['[가] (나)', '<p>[가] (나)</p>'],
]);

check('위험한 입력', [
  ['<script>alert(1)</script>', '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>'],
  ['[가](javascript:alert)', '<p>가</p>'],
  ['[가](JaVaScRiPt:alert)', '<p>가</p>'],
  ['[가](<java\tscript:alert>)', '<p>가</p>'],
  ['![가](data:text/html,x)', '<p>가</p>'],
  ['[가](<" onclick="x>)', '<p><a href="&quot; onclick=&quot;x">가</a></p>'],
]);

check('목록', [
  ['- 가\n- 나', '<ul>\n<li>가</li>\n<li>나</li>\n</ul>'],
  ['3. 가\n4. 나', '<ol start="3">\n<li>가</li>\n<li>나</li>\n</ol>'],
  ['- 가\n  - 나\n    - 다\n- 라', '<ul>\n<li>가\n<ul>\n<li>나\n<ul>\n<li>다</li>\n</ul></li>\n</ul></li>\n<li>라</li>\n</ul>'],
  ['1. 가\n  - 나\n    - 다\n2. 라', '<ol>\n<li>가\n<ul>\n<li>나\n<ul>\n<li>다</li>\n</ul></li>\n</ul></li>\n<li>라</li>\n</ol>'],
  ['- 가\n\t- 나', '<ul>\n<li>가\n<ul>\n<li>나</li>\n</ul></li>\n</ul>'],
  ['- 가\n\n- 나', '<ul>\n<li><p>가</p></li>\n<li><p>나</p></li>\n</ul>'],
  ['- 가\n\n  나', '<ul>\n<li><p>가</p>\n<p>나</p></li>\n</ul>'],
  ['- 가\n\n나', '<ul>\n<li>가</li>\n</ul>\n<p>나</p>'],
  ['- 가\n\n1. 나', '<ul>\n<li>가</li>\n</ul>\n<ol>\n<li>나</li>\n</ol>'],
  ['- 가\n  ```\n  a\n\n    b\n  ```', '<ul>\n<li>가\n<pre tabindex="0"><code>a\n\n  b\n</code></pre></li>\n</ul>'],
  ['가\n- 나', '<p>가</p>\n<ul>\n<li>나</li>\n</ul>'],
  ['-\n- 가', '<ul>\n<li></li>\n<li>가</li>\n</ul>'],
]);

check('인용문', [
  ['> 가\n나\n>\n> - 다', '<blockquote>\n<p>가\n나</p>\n<ul>\n<li>다</li>\n</ul>\n</blockquote>'],
  ['> 가\n> > 나', '<blockquote>\n<p>가</p>\n<blockquote>\n<p>나</p>\n</blockquote>\n</blockquote>'],
]);

check('코드 블록', [
  ['```js\n# <b> **a**\n\n- x\n```\n끝', '<pre tabindex="0"><code class="language-js"># &lt;b&gt; **a**\n\n- x\n</code></pre>\n<p>끝</p>'],
  ['~~~\n```\n~~~', '<pre tabindex="0"><code>```\n</code></pre>'],
  ['```\n안 닫힘', '<pre tabindex="0"><code>안 닫힘\n</code></pre>'],
]);

check('구분선', [
  ['---', '<hr>'],
  ['* * *', '<hr>'],
]);

test('표', () => {
  const html = renderMarkdown('| 가 | 나 | 다 |\n|---|:-:|--:|\n| `a\\|b` | <i> |\n\n끝');
  assert.match(html, /^<div class="table-wrap"/);
  assert.match(html, /<th>가<\/th><th class="align-center">나<\/th><th class="align-right">다<\/th>/);
  assert.match(html, /<td><code>a\|b<\/code><\/td><td class="align-center">&lt;i&gt;<\/td><td class="align-right"><\/td>/);
  assert.match(html, /<\/table><\/div>\n<p>끝<\/p>$/);
  assert.equal(renderMarkdown('가 | 나\n다'), '<p>가 | 나\n다</p>');
});

test('front matter', () => {
  assert.deepEqual(parseFrontMatter('\uFEFF---\r\ntitle: "가: 나"\r\ndate: 2026-01-15\r\n---\r\n본문\r\n---'), {
    data: { title: '가: 나', date: '2026-01-15' },
    body: '본문\n---',
  });
  assert.throws(() => parseFrontMatter('본문'), /front matter가 없습니다/);
  assert.throws(() => parseFrontMatter('---\ntitle: 가'), /닫는/);
  assert.throws(() => parseFrontMatter('---\n- 가\n---'), /key: value/);
});
