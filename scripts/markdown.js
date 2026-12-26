'use strict';

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function normalize(source) {
  return source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

// ---------------------------------------------------------------- front matter

function parseFrontMatter(source) {
  const lines = normalize(source).split('\n');
  if (lines[0].trimEnd() !== '---') {
    throw new Error('front matter가 없습니다. 첫 줄은 "---"이어야 합니다.');
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---');
  if (end === -1) throw new Error('front matter를 닫는 "---"가 없습니다.');

  const data = {};
  for (const line of lines.slice(1, end)) {
    if (!line.trim()) continue;
    const match = line.match(/^([A-Za-z][\w-]*)\s*:(.*)$/);
    if (!match) throw new Error(`front matter는 "key: value" 형식이어야 합니다: ${line}`);
    const value = match[2].trim();
    const quoted = value.match(/^(["'])(.*)\1$/);
    data[match[1]] = quoted ? quoted[2] : value;
  }
  return { data, body: lines.slice(end + 1).join('\n') };
}

// ---------------------------------------------------------------------- inline

function isSafeUrl(url) {
  // 브라우저는 URL 안의 제어 문자를 무시하므로 제거한 뒤 스킴을 검사한다.
  const scheme = url.replace(/[\u0000-\u0020]/g, '').match(/^([a-z][a-z0-9+.-]*):/i);
  return !scheme || SAFE_SCHEMES.has(scheme[1].toLowerCase());
}

function unescapeMarkdown(text) {
  return text.replace(/\\([!-/:-@[-`{-~])/g, '$1');
}

function runLength(text, start) {
  let end = start;
  while (text[end] === text[start]) end++;
  return end - start;
}

/** start의 백틱과 짝이 맞는 코드 구간. 짝이 없으면 null. */
function readCode(text, start) {
  const length = runLength(text, start);
  for (let i = start + length; i < text.length; i++) {
    if (text[i] !== '`') continue;
    const closing = runLength(text, i);
    if (closing === length) {
      let content = text.slice(start + length, i).replace(/\n/g, ' ');
      if (/^ .* $/.test(content) && content.trim()) content = content.slice(1, -1);
      return { content, end: i + closing };
    }
    i += closing - 1;
  }
  return null;
}

const DESTINATION =
  /\(\s*(?:<([^<>\n]*)>|((?:\\.|[^\s()\\]|\((?:\\.|[^\s()\\])*\))*))(?:\s+(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'))?\s*\)/y;

/** start의 "["에서 시작하는 [텍스트](주소 "제목"). 링크가 아니면 null. */
function readLink(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
    } else if (text[i] === '`') {
      const code = readCode(text, i);
      i = (code ? code.end : i + runLength(text, i)) - 1;
    } else if (text[i] === '[') {
      depth++;
    } else if (text[i] === ']' && --depth === 0) {
      DESTINATION.lastIndex = i + 1;
      const match = DESTINATION.exec(text);
      if (!match) return null;
      return {
        label: text.slice(start + 1, i),
        url: unescapeMarkdown(match[1] ?? match[2]),
        title: unescapeMarkdown(match[3] ?? match[4] ?? ''),
        end: DESTINATION.lastIndex,
      };
    }
  }
  return null;
}

/** 강조를 닫는 기호의 시작 위치. 없으면 -1. */
function findEmphasisEnd(text, from, marker, length) {
  for (let i = from; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
    } else if (text[i] === '`') {
      const code = readCode(text, i);
      i = (code ? code.end : i + runLength(text, i)) - 1;
    } else if (text[i] === '[') {
      const link = readLink(text, i);
      if (link) i = link.end - 1;
    } else if (text[i] === marker) {
      const run = runLength(text, i);
      const end = i + run;
      const lengthMatches = run === length || (length < 3 && run === 3);
      const canClose =
        i > from && !/\s/.test(text[i - 1]) && (marker === '*' || !/\w/.test(text[end] ?? ''));
      if (lengthMatches && canClose) return end - length;
      i = end - 1;
    }
  }
  return -1;
}

function readEmphasis(text, start) {
  const marker = text[start];
  const run = runLength(text, start);
  if (run > 3 || /\s/.test(text[start + run] ?? ' ')) return null;
  if (marker === '_' && /\w/.test(text[start - 1] ?? '')) return null;

  let best = null;
  for (const length of run === 3 ? [3, 2, 1] : [run]) {
    const close = findEmphasisEnd(text, start + length, marker, length);
    // ***가** 나*처럼 섞이면 더 멀리서 닫히는 쪽이 바깥 강조다.
    if (close !== -1 && (!best || close + length > best.end)) {
      best = { length, content: text.slice(start + length, close), end: close + length };
    }
  }
  return best;
}

function renderInline(text, insideLink = false) {
  let html = '';
  let i = 0;
  while (i < text.length) {
    const char = text[i];

    if (char === ' ' || char === '\\') {
      const lineBreak = text.slice(i).match(/^(?: {2,}|\\)\n/);
      if (lineBreak) {
        html += '<br>\n';
        i += lineBreak[0].length;
        continue;
      }
    }
    if (char === '\\' && /[!-/:-@[-`{-~]/.test(text[i + 1] ?? '')) {
      html += escapeHtml(text[i + 1]);
      i += 2;
      continue;
    }
    if (char === '`') {
      const code = readCode(text, i);
      const end = code ? code.end : i + runLength(text, i);
      html += code ? `<code>${escapeHtml(code.content)}</code>` : text.slice(i, end);
      i = end;
      continue;
    }
    if (char === '!' && text[i + 1] === '[') {
      const image = readLink(text, i + 1);
      if (image) {
        const alt = escapeHtml(unescapeMarkdown(image.label));
        const title = image.title ? ` title="${escapeHtml(image.title)}"` : '';
        html += isSafeUrl(image.url)
          ? `<img src="${escapeHtml(image.url)}" alt="${alt}"${title}>`
          : alt;
        i = image.end;
        continue;
      }
    }
    if (char === '[') {
      const link = readLink(text, i);
      if (link) {
        const label = renderInline(link.label, true);
        const title = link.title ? ` title="${escapeHtml(link.title)}"` : '';
        html += !insideLink && isSafeUrl(link.url)
          ? `<a href="${escapeHtml(link.url)}"${title}>${label}</a>`
          : label;
        i = link.end;
        continue;
      }
    }
    if (char === '*' || char === '_') {
      const emphasis = readEmphasis(text, i);
      if (emphasis) {
        const content = renderInline(emphasis.content, insideLink);
        html += {
          1: `<em>${content}</em>`,
          2: `<strong>${content}</strong>`,
          3: `<em><strong>${content}</strong></em>`,
        }[emphasis.length];
        i = emphasis.end;
      } else {
        const end = i + runLength(text, i);
        html += text.slice(i, end);
        i = end;
      }
      continue;
    }
    html += escapeHtml(char);
    i++;
  }
  return html;
}

// ---------------------------------------------------------------------- blocks

const FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^`]*)$/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))??(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}> ?/;
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:( +)(.*)|)$/;

const isBlank = (line) => !line.trim();
const indentOf = (line) => line.match(/^ */)[0].length;

function readListItem(line) {
  if (RULE.test(line)) return null;
  const match = line.match(LIST_ITEM);
  if (!match) return null;
  const [, indent, marker, gap = ' ', text = ''] = match;
  return {
    indent: indent.length,
    kind: marker.at(-1).replace(/\d/, ''),
    ordered: /\d/.test(marker),
    start: parseInt(marker, 10),
    offset: indent.length + marker.length + (gap.length > 4 ? 1 : gap.length),
    text,
  };
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function isTableStart(lines, i) {
  const next = lines[i + 1];
  if (!lines[i].includes('|') || !next || !next.includes('-')) return false;
  const delimiters = splitRow(next);
  return (
    delimiters.every((cell) => /^:?-+:?$/.test(cell)) &&
    delimiters.length === splitRow(lines[i]).length
  );
}

/** 문단 도중에 빈 줄 없이 새 블록이 시작되는지 확인한다. */
function interruptsParagraph(lines, i) {
  const line = lines[i];
  if (FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line)) return true;
  // "2026. 1월"처럼 숫자로 시작하는 문장이 목록이 되지 않도록 1만 허용한다.
  const item = readListItem(line);
  if (item && item.text && (!item.ordered || item.start === 1)) return true;
  return isTableStart(lines, i);
}

function readFence(lines, start) {
  const [, indent, fence, info] = lines[start].match(FENCE);
  const closing = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`);
  const content = [];
  let i = start + 1;
  while (i < lines.length && !closing.test(lines[i])) {
    content.push(lines[i].slice(Math.min(indentOf(lines[i]), indent.length)));
    i++;
  }
  const language = info.trim().split(/\s+/)[0];
  const attribute = language ? ` class="language-${escapeHtml(language)}"` : '';
  const code = content.map((line) => `${escapeHtml(line)}\n`).join('');
  return {
    type: 'code',
    html: `<pre tabindex="0"><code${attribute}>${code}</code></pre>`,
    end: Math.min(i + 1, lines.length),
  };
}

function readQuote(lines, start) {
  const content = [];
  let i = start;
  while (i < lines.length && !isBlank(lines[i])) {
    if (!QUOTE.test(lines[i]) && interruptsParagraph(lines, i)) break;
    content.push(lines[i].replace(QUOTE, ''));
    i++;
  }
  return { type: 'quote', html: `<blockquote>\n${renderBlocks(content)}\n</blockquote>`, end: i };
}

function readTable(lines, start) {
  const header = splitRow(lines[start]);
  const alignments = splitRow(lines[start + 1]).map((cell) => {
    if (/^:.*:$/.test(cell)) return ' class="align-center"';
    if (cell.endsWith(':')) return ' class="align-right"';
    return '';
  });
  const renderRow = (cells, tag) => {
    const columns = header.map(
      (_, column) => `<${tag}${alignments[column]}>${renderInline(cells[column] ?? '')}</${tag}>`
    );
    return `<tr>${columns.join('')}</tr>`;
  };

  const rows = [];
  let i = start + 2;
  while (i < lines.length && lines[i].includes('|') && !isBlank(lines[i])) {
    rows.push(renderRow(splitRow(lines[i]), 'td'));
    i++;
  }
  const body = rows.length ? `\n<tbody>\n${rows.join('\n')}\n</tbody>` : '';
  return {
    type: 'table',
    html:
      '<div class="table-wrap" role="region" aria-label="표" tabindex="0"><table>\n' +
      `<thead>${renderRow(header, 'th')}</thead>${body}\n</table></div>`,
    end: i,
  };
}

function readList(lines, start) {
  const first = readListItem(lines[start]);
  const items = [];
  let loose = false;
  let i = start;

  while (i < lines.length) {
    const item = readListItem(lines[i]);
    if (!item || item.kind !== first.kind || item.indent >= first.indent + 2) break;
    const content = [item.text];
    let contentIndent = null;
    i++;

    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        content.push('');
      } else if (indentOf(line) >= first.indent + 2) {
        // 표준보다 얕은 들여쓰기(번호 목록 아래 2칸 등)도 하위 내용으로 받아들인다.
        contentIndent ??= Math.min(indentOf(line), item.offset);
        content.push(line.slice(Math.min(indentOf(line), contentIndent)));
      } else if (
        content.at(-1) === '' ||
        readListItem(line) ||
        interruptsParagraph(lines, i)
      ) {
        break;
      } else {
        content.push(line);
      }
      i++;
    }

    const next = i < lines.length ? readListItem(lines[i]) : null;
    if (content.length > 1 && content.at(-1) === '' && next?.kind === first.kind) loose = true;
    const blocks = parseBlocks(content);
    if (blocks.filter((block) => block.type === 'paragraph').length > 1) loose = true;
    items.push(blocks);
  }

  const tag = first.ordered ? 'ol' : 'ul';
  const startAttribute = first.ordered && first.start !== 1 ? ` start="${first.start}"` : '';
  const html = items.map((blocks) => {
    const content = blocks.map((block) =>
      block.type === 'paragraph' && !loose ? block.inline : block.html
    );
    return `<li>${content.join('\n')}</li>`;
  });
  return {
    type: 'list',
    html: `<${tag}${startAttribute}>\n${html.join('\n')}\n</${tag}>`,
    end: i,
  };
}

function readParagraph(lines, start) {
  let i = start + 1;
  while (i < lines.length && !isBlank(lines[i]) && !interruptsParagraph(lines, i)) i++;
  const text = lines.slice(start, i).map((line) => line.trimStart()).join('\n').trimEnd();
  const inline = renderInline(text);
  return { type: 'paragraph', inline, html: `<p>${inline}</p>`, end: i };
}

function parseBlocks(lines) {
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }

    let block;
    const heading = line.match(HEADING);
    if (FENCE.test(line)) {
      block = readFence(lines, i);
    } else if (heading) {
      const level = heading[1].length;
      const content = renderInline(heading[2] ?? '');
      block = { type: 'heading', html: `<h${level}>${content}</h${level}>`, end: i + 1 };
    } else if (RULE.test(line)) {
      block = { type: 'rule', html: '<hr>', end: i + 1 };
    } else if (QUOTE.test(line)) {
      block = readQuote(lines, i);
    } else if (readListItem(line)) {
      block = readList(lines, i);
    } else if (isTableStart(lines, i)) {
      block = readTable(lines, i);
    } else {
      block = readParagraph(lines, i);
    }
    blocks.push(block);
    i = block.end;
  }
  return blocks;
}

function renderBlocks(lines) {
  return parseBlocks(lines).map((block) => block.html).join('\n');
}

function renderMarkdown(source) {
  const lines = normalize(source)
    .split('\n')
    .map((line) => line.replace(/^[ \t]+/, (space) => space.replace(/\t/g, '    ')));
  return renderBlocks(lines);
}

module.exports = { escapeHtml, parseFrontMatter, renderMarkdown };
