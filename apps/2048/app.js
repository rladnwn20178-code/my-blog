'use strict';

const { SIZE, newGame, move, keepPlaying } = Game2048;
const BEST_KEY = 'my-blog.2048.best';
const SLIDE_MS = 120;
const SWIPE_PX = 24;
const DIRECTIONS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

const $ = (id) => document.getElementById(id);
const boardEl = $('board');
const tilesEl = $('tiles');
const noticeEl = $('notice');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let state;
let best = readBest();
let tiles = []; // 칸 번호로 찾는 타일 요소
let slideTimer = 0;
let swipeStart = null;

function readBest() {
  try {
    const saved = localStorage.getItem(BEST_KEY) ?? '';
    return /^\d+$/.test(saved) && Number.isSafeInteger(Number(saved)) ? Number(saved) : 0;
  } catch {
    return 0;
  }
}

function updateBest() {
  if (state.score <= best) return;
  // 다른 탭에서 세운 더 높은 기록을 덮어쓰지 않는다.
  best = Math.max(state.score, readBest());
  try {
    localStorage.setItem(BEST_KEY, String(best));
  } catch {
    // 저장할 수 없으면 페이지를 닫을 때까지만 유지한다.
  }
}

function place(tile, index) {
  tile.style.setProperty('--row', Math.floor(index / SIZE));
  tile.style.setProperty('--col', index % SIZE);
}

/** 진행 중인 움직임을 끝내고 현재 상태를 그대로 그린다. popped는 튀어나오게 보일 칸이다. */
function drawBoard(popped = []) {
  clearTimeout(slideTimer);
  slideTimer = 0;
  tiles = state.board.map((value, index) => {
    if (!value) return null;
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.classList.toggle('huge', value >= 4096);
    tile.classList.toggle('pop', popped.includes(index));
    tile.dataset.value = value;
    tile.style.setProperty('--digits', String(value).length);
    tile.textContent = value;
    place(tile, index);
    return tile;
  });
  tilesEl.replaceChildren(...tiles.filter(Boolean));
}

function drawInfo(message = '') {
  updateBest();
  $('score').textContent = state.score;
  $('best').textContent = best;
  $('live').textContent = `${message}점수 ${state.score}`;
  $('rows').replaceChildren(...Array.from({ length: SIZE }, (_, row) => {
    const item = document.createElement('li');
    const values = state.board.slice(row * SIZE, (row + 1) * SIZE).map((value) => value || '빈칸');
    item.textContent = `${row + 1}행: ${values.join(', ')}`;
    return item;
  }));
}

function drawNotice() {
  if (state.status === 'playing') {
    if (noticeEl.hidden) return;
    noticeEl.hidden = true;
    boardEl.focus({ preventScroll: true });
    return;
  }
  const won = state.status === 'won';
  $('notice-title').textContent = won ? '2048 달성!' : '게임 오버';
  $('continue').hidden = !won;
  noticeEl.hidden = false;
  $(won ? 'continue' : 'restart').focus({ preventScroll: true });
}

const resultMessage = () => ({ playing: '', won: '2048 달성! ', over: '게임 오버. ' })[state.status];

function play(direction) {
  const result = move(state, direction, Math.random);
  if (!result) return;

  // 앞선 움직임이 덜 끝났으면 바로 마무리해, 입력을 버리지 않고 이어서 움직인다.
  if (slideTimer) drawBoard();
  state = result.state;
  drawInfo(resultMessage());

  const finish = () => {
    drawBoard([...result.merged, result.added]);
    drawNotice();
  };
  if (reducedMotion.matches) return finish();

  tilesEl.getBoundingClientRect(); // 방금 다시 그린 타일도 출발 위치부터 움직이게 한다.
  for (const { from, to } of result.moves) place(tiles[from], to);
  slideTimer = setTimeout(finish, SLIDE_MS);
}

function start() {
  state = newGame(Math.random);
  drawBoard([...state.board.keys()]);
  drawInfo('새 게임. ');
  drawNotice();
}

document.addEventListener('keydown', (event) => {
  const direction = DIRECTIONS[event.key];
  if (!direction || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
  event.preventDefault();
  play(direction);
});

boardEl.addEventListener('pointerdown', (event) => {
  // 안내가 떠 있을 때 포인터를 붙잡으면 안내의 버튼을 누를 수 없다.
  if (!event.isPrimary || event.button !== 0 || state.status !== 'playing') return;
  swipeStart = { x: event.clientX, y: event.clientY };
  boardEl.setPointerCapture(event.pointerId);
});

function swipe(event) {
  if (!swipeStart || !event.isPrimary) return;
  const x = event.clientX - swipeStart.x;
  const y = event.clientY - swipeStart.y;
  if (Math.hypot(x, y) < SWIPE_PX) return;
  swipeStart = null; // 한 번 밀 때 한 번만 움직인다.
  if (Math.abs(x) > Math.abs(y)) play(x < 0 ? 'left' : 'right');
  else play(y < 0 ? 'up' : 'down');
}

function endSwipe(event) {
  if (event.isPrimary) swipeStart = null;
}

boardEl.addEventListener('pointermove', swipe);
boardEl.addEventListener('pointerup', (event) => {
  swipe(event);
  endSwipe(event);
});
boardEl.addEventListener('pointercancel', endSwipe);

$('new-game').addEventListener('click', start);
$('restart').addEventListener('click', start);
$('continue').addEventListener('click', () => {
  state = keepPlaying(state);
  $('live').textContent = `${resultMessage()}점수 ${state.score}`;
  drawNotice();
});

start();
