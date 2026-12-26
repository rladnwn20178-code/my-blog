'use strict';

const {
  SIZE, PALETTE, emptyDrawing, isEmpty, isInside, drawLine, commit, undo,
  serialize, parse, toPixels, fileName, inkOn,
} = PixelArt;
const STORAGE_KEY = 'my-blog.pixel-art.drawing';
const FIRST_COLOR = '민트';
const EMPTY_COLORS = ['#2b3a33', '#3d5047'];
const LINE_COLOR = '#6f8a7c';
const CHECKS = 4; // 빈칸 하나에 넣는 바둑판무늬의 한 줄 개수
const ARROWS = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const paletteEl = $('palette');
const undoEl = $('undo');
const messageEl = $('message');
const resultEl = $('result');
const context = boardEl.getContext('2d');

let selected = PALETTE.findIndex(({ name }) => name === FIRST_COLOR);
let state = { drawing: parse(readSaved()), history: [] };
let stroke = null; // 긋는 중인 선: { pointerId, value, last, drawing }
let cursor = { row: 0, col: 0 };
let cursorVisible = false;

/** 같은 글을 다시 넣어도 스크린 리더가 읽도록 끝에 공백을 번갈아 붙인다. */
function say(element, text) {
  element.textContent = text && element.textContent === text ? `${text}\u00a0` : text;
}

function warnStorage() {
  const text = '이 브라우저에서는 새로고침하면 그림이 사라집니다';
  if (!$('storage-warning').textContent) $('storage-warning').textContent = text;
}

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    warnStorage();
    return null;
  }
}

function writeSaved() {
  try {
    localStorage.setItem(STORAGE_KEY, serialize(state.drawing));
  } catch {
    warnStorage();
  }
}

function drawBoard() {
  const drawing = stroke?.drawing ?? state.drawing;
  const size = boardEl.width;
  const edge = (index) => Math.round((index * size) / SIZE);
  const fill = (color, x, y, right, bottom) => {
    context.fillStyle = color;
    context.fillRect(x, y, right - x, bottom - y);
  };

  drawing.forEach((value, index) => {
    const row = Math.floor(index / SIZE);
    const col = index % SIZE;
    if (value) return fill(PALETTE[value].hex, edge(col), edge(row), edge(col + 1), edge(row + 1));
    for (let y = 0; y < CHECKS; y++) {
      for (let x = 0; x < CHECKS; x++) {
        const [left, right] = [x, x + 1].map((step) => edge(col + step / CHECKS));
        const [top, bottom] = [y, y + 1].map((step) => edge(row + step / CHECKS));
        fill(EMPTY_COLORS[(x + y) % 2], left, top, right, bottom);
      }
    }
  });

  const line = Math.max(1, Math.round(size / boardEl.clientWidth));
  for (let i = 0; i <= SIZE; i++) {
    const start = Math.min(edge(i), size - line);
    fill(LINE_COLOR, start, 0, start + line, size);
    fill(LINE_COLOR, 0, start, size, start + line);
  }

  if (!cursorVisible) return;
  const [x, y] = [edge(cursor.col), edge(cursor.row)];
  const side = edge(cursor.col + 1) - x;
  context.lineWidth = line * 2;
  for (const [color, inset] of [['#000000', line], ['#f4ff52', line * 3]]) {
    context.strokeStyle = color;
    context.strokeRect(x + inset, y + inset, side - inset * 2, side - inset * 2);
  }
}

function resizeBoard() {
  const size = Math.round(boardEl.clientWidth * devicePixelRatio);
  if (boardEl.width !== size) boardEl.width = boardEl.height = size;
  drawBoard();
}

function updateUndo() {
  const focused = document.activeElement === undoEl;
  undoEl.disabled = !state.history.length;
  // 비활성화된 버튼에 있던 키보드 포커스를 잃지 않게 한다.
  if (undoEl.disabled && focused) boardEl.focus({ preventScroll: true });
}

/** 바뀐 상태를 화면과 저장소에 반영한다. 바뀐 것이 없으면 false를 돌려준다. */
function apply(next) {
  const changed = next !== state;
  if (changed) {
    state = next;
    writeSaved();
    resultEl.hidden = true;
    resultEl.removeAttribute('src');
    say(messageEl, '');
    updateUndo();
  }
  drawBoard();
  return changed;
}

function undoLast() {
  if (!stroke && apply(undo(state))) say(messageEl, '되돌렸습니다');
}

function clearAll() {
  if (stroke) return;
  const cleared = apply(commit(state, emptyDrawing()));
  say(messageEl, cleared ? '전체 지웠습니다. 되돌리기로 복구할 수 있습니다' : '이미 비어 있습니다');
}

function makePng() {
  const { size, data } = toPixels(state.drawing);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
  const url = canvas.toDataURL('image/png');
  if (!url.startsWith('data:image/png;base64,')) throw new Error('PNG를 만들 수 없음');
  // 보여줄 이미지와 내려받을 파일이 같도록 한 번만 만들어 함께 쓴다.
  const bytes = Uint8Array.from(atob(url.split(',')[1]), (char) => char.charCodeAt(0));
  return { url, blob: new Blob([bytes], { type: 'image/png' }) };
}

function savePng() {
  if (stroke) return;
  if (isEmpty(state.drawing)) return say(messageEl, '먼저 그림을 그려 주세요');

  let png;
  try {
    png = makePng();
  } catch {
    return say(messageEl, 'PNG를 만들지 못했습니다');
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(png.blob);
  link.download = fileName(new Date());
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);

  resultEl.src = png.url;
  resultEl.hidden = false;
  say(messageEl, '파일이 저장되지 않았다면 그림을 길게 눌러 저장하세요. 컴퓨터에서는 오른쪽 클릭하세요.');
  // 둘 다 들어가지 않는 화면에서는 안내 글을 우선한다.
  resultEl.scrollIntoView({ block: 'nearest' });
  messageEl.scrollIntoView({ block: 'nearest' });
}

function select(value) {
  selected = value;
  $('selected').textContent = `선택: ${value ? PALETTE[value].name : '지우개'}`;
}

function addOption(value) {
  const { name, hex } = PALETTE[value];
  const label = document.createElement('label');
  const input = document.createElement('input');
  const check = document.createElement('span');
  label.className = 'option';
  // 뒤로 가기로 돌아올 때 브라우저가 체크 표시만 되살려 실제 색과 달라지는 것을 막는다.
  Object.assign(input, { type: 'radio', name: 'color', value, checked: value === selected, autocomplete: 'off' });
  input.addEventListener('change', () => select(value));
  check.className = 'check';
  check.textContent = '✓';
  check.setAttribute('aria-hidden', 'true');
  if (value) {
    input.setAttribute('aria-label', name);
    label.style.background = hex;
    label.style.color = inkOn(hex);
    label.append(input, check);
  } else {
    const text = document.createElement('span');
    check.textContent = '✓ ';
    text.append(check, '지우개');
    label.classList.add('eraser');
    label.append(input, text);
  }
  paletteEl.append(label);
}

function cellAt({ clientX, clientY }) {
  const { left, top, width, height } = boardEl.getBoundingClientRect();
  return {
    row: Math.floor(((clientY - top) / height) * SIZE),
    col: Math.floor(((clientX - left) / width) * SIZE),
  };
}

function extendStroke(event) {
  const cell = cellAt(event);
  stroke.drawing = drawLine(stroke.drawing, stroke.last, cell, stroke.value);
  stroke.last = cell;
  if (isInside(cell)) cursor = cell;
}

function endStroke() {
  const { drawing } = stroke;
  stroke = null;
  apply(commit(state, drawing));
}

boardEl.addEventListener('pointerdown', (event) => {
  if (stroke || !event.isPrimary || event.button !== 0) return;
  boardEl.setPointerCapture(event.pointerId);
  stroke = { pointerId: event.pointerId, value: selected, last: cellAt(event), drawing: state.drawing };
  cursorVisible = false;
  extendStroke(event);
  drawBoard();
});

boardEl.addEventListener('pointermove', (event) => {
  if (event.pointerId !== stroke?.pointerId) return;
  // 다른 마우스 버튼을 누른 채 왼쪽 버튼만 떼면 pointerup이 오지 않는다.
  if (!(event.buttons & 1)) return endStroke();
  const points = event.getCoalescedEvents?.() ?? [];
  (points.length ? points : [event]).forEach(extendStroke);
  drawBoard();
});

boardEl.addEventListener('pointerup', (event) => {
  if (event.pointerId !== stroke?.pointerId) return;
  extendStroke(event);
  endStroke();
});

// 입력이 끊겼을 때의 좌표는 믿을 수 없으므로 그때까지 그린 부분만 남긴다.
for (const type of ['pointercancel', 'lostpointercapture']) {
  boardEl.addEventListener(type, (event) => {
    if (event.pointerId === stroke?.pointerId) endStroke();
  });
}

// iOS에서 격자를 길게 누를 때 주변 글자가 선택되는 것을 막는다.
boardEl.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
boardEl.addEventListener('contextmenu', (event) => event.preventDefault());

/** 커서가 있는 칸이 화면 밖이면 보일 만큼만 스크롤한다. */
function scrollToCursor() {
  const margin = 8;
  const { top, height } = boardEl.getBoundingClientRect();
  const cellTop = top + (cursor.row * height) / SIZE - margin;
  const cellBottom = top + ((cursor.row + 1) * height) / SIZE + margin;
  if (cellTop < 0) scrollBy(0, cellTop);
  else if (cellBottom > innerHeight) scrollBy(0, cellBottom - innerHeight);
}

function showCursor() {
  cursorVisible = true;
  drawBoard();
  scrollToCursor();
  const { name } = PALETTE[state.drawing[cursor.row * SIZE + cursor.col]];
  say($('cell-live'), `${cursor.row + 1}행 ${cursor.col + 1}열, ${name}`);
}

boardEl.addEventListener('keydown', (event) => {
  const arrow = ARROWS[event.key];
  const paints = event.key === ' ' || event.key === 'Enter';
  if ((!arrow && !paints) || event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  if (stroke) return;
  if (arrow) {
    const moved = { row: cursor.row + arrow[0], col: cursor.col + arrow[1] };
    if (isInside(moved)) cursor = moved;
  } else {
    apply(commit(state, drawLine(state.drawing, cursor, cursor, selected)));
  }
  showCursor();
});

boardEl.addEventListener('focus', () => {
  if (boardEl.matches(':focus-visible')) showCursor();
});

boardEl.addEventListener('blur', () => {
  cursorVisible = false;
  drawBoard();
});

document.addEventListener('keydown', (event) => {
  // 한글 입력 상태에서는 Z 키가 'ㅋ'으로 들어올 수 있다.
  if (!['z', 'Z', 'ㅋ'].includes(event.key) || event.shiftKey || event.altKey) return;
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  undoLast();
});

undoEl.addEventListener('click', undoLast);
$('clear').addEventListener('click', clearAll);
$('save').addEventListener('click', savePng);

for (let value = 1; value < PALETTE.length; value++) addOption(value);
addOption(0);
select(selected);
new ResizeObserver(resizeBoard).observe(boardEl);
// 화면 배율만 바뀌면 격자의 CSS 크기가 그대로여서 따로 확인한다.
addEventListener('resize', resizeBoard);
