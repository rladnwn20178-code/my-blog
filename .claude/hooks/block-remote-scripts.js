'use strict';

// 인터넷에서 받은 스크립트를 바로 실행하는 명령을 막는 PreToolUse 훅.

const DOWNLOAD = '\\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)(?:\\.exe)?\\b';
const SHELL = '(?:bash|sh|zsh|dash|ksh|fish|pwsh|powershell|cmd)(?:\\.exe)?';
const RUNTIME = '(?:python[\\d.]*|node|perl|ruby|php)(?:\\.exe)?';
const EVALUATE = '(?:iex|invoke-expression)';
const PREFIX = '(?:(?:sudo|env|command|exec)\\s+(?:-\\S+\\s+)*)*(?:[\\w./:\\\\-]*[/\\\\])?';
const START = '(?:^|[\\s;&|(\'"`])';
const END = '\\s*(?:$|[;&|)\\n"\'`<>]';

const PATTERNS = [
  // curl ... | bash (bash -c "코드"처럼 직접 쓴 코드를 실행하는 경우는 제외)
  `${DOWNLOAD}[\\s\\S]*\\|\\s*${PREFIX}${SHELL}${END}|-(?!c\\b)|/dev/stdin)`,
  `${DOWNLOAD}[\\s\\S]*\\|\\s*${PREFIX}${RUNTIME}${END}|-(?:\\s|$)|/dev/stdin)`,
  `${DOWNLOAD}[\\s\\S]*\\|\\s*${EVALUATE}\\b`,
  // curl ... | xargs bash -c
  `${DOWNLOAD}[\\s\\S]*\\|\\s*xargs\\b[^|;\\n]*\\b${SHELL}\\s+-c\\b`,
  // bash <(curl ...), source <(curl ...)
  `${START}(?:${PREFIX}(?:${SHELL}|${RUNTIME})|source|\\.)\\s[^|;\\n]*<\\(\\s*${DOWNLOAD}`,
  // bash -c "$(curl ...)", eval "$(curl ...)"
  `${START}(?:eval|${PREFIX}(?:${SHELL}|${RUNTIME})\\s+-\\w*[ce])\\s[^|;\\n]*(?:\\$\\(|\`)\\s*${DOWNLOAD}`,
  // iex (irm ...), [scriptblock]::Create((irm ...))
  `(?:${START}${EVALUATE}\\b|\\[scriptblock\\]::create)[\\s\\S]*(?:${DOWNLOAD}|downloadstring)`,
  `downloadstring[\\s\\S]*\\|\\s*${EVALUATE}\\b`,
].map((pattern) => new RegExp(pattern, 'i'));

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** curl -o a.sh ... && bash a.sh처럼 저장한 파일을 같은 명령에서 실행하는지 확인한다. */
function runsSavedFile(command) {
  const start = command.search(new RegExp(DOWNLOAD, 'i'));
  if (start === -1) return false;
  const rest = command.slice(start);
  const saved = [
    ...rest.matchAll(/(?:\s-\w*o\s*|\s--output(?:-document)?[\s=]+|\s-outfile\s+|>\s*)["']?([^\s"';&|]+)/gi),
    ...rest.matchAll(/https?:\/\/[^\s"';&|]*\/([^\s"';&|/?#]+)/gi),
  ].map((match) => match[1].split(/[\\/]/).at(-1));

  return saved.filter(Boolean).some((name) => {
    const file = `["']?(?:[^\\s"';&|]*[\\\\/])?${escapeRegExp(name)}(?=$|[\\s"';&|)])`;
    const run = `(?:${PREFIX}(?:${SHELL}|${RUNTIME})\\s+(?:-\\S+\\s+)*|source\\s+|\\.\\s+|&\\s*)?`;
    return new RegExp(`(?:&&|\\|\\||[;&|\\n])\\s*(?:sudo\\s+)?${run}${file}`, 'i').test(rest);
  });
}

function isRemoteScript(command) {
  return PATTERNS.some((pattern) => pattern.test(command)) || runsSavedFile(command);
}

if (require.main === module) {
  const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
  if (isRemoteScript(input.tool_input?.command ?? '')) {
    console.error('차단됨: 인터넷에서 받은 스크립트를 바로 실행할 수 없습니다.');
    process.exitCode = 2;
  }
}

module.exports = { isRemoteScript };
