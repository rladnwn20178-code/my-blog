'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { slide, newGame, move, keepPlaying } = require('./game.js');

const DIRECTIONS = ['left', 'right', 'up', 'down'];
const STUCK = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
const count = (board) => board.filter(Boolean).length;
const row = (line) => [...line, ...Array(12).fill(0)];
const column = (line) => line.flatMap((value) => [value, 0, 0, 0]);
const playing = (board, extra) => ({ board, score: 0, reached: false, status: 'playing', ...extra });

/** 정해 둔 값을 차례로 돌려주고, 다 쓰면 0을 돌려준다. */
const sequence = (...values) => () => values.shift() ?? 0;

test('한 줄을 밀고 합치는 규칙', () => {
  const cases = [
    [[2, 2, 2, 2], [4, 4, 0, 0], [0, 0, 4, 4], 8],
    [[4, 2, 2, 0], [4, 4, 0, 0], [0, 0, 4, 4], 4],
    [[2, 2, 2, 0], [4, 2, 0, 0], [0, 0, 2, 4], 4],
    [[2, 0, 0, 2], [4, 0, 0, 0], [0, 0, 0, 4], 4],
    [[2, 4, 8, 16], [2, 4, 8, 16], [2, 4, 8, 16], 0],
  ];
  for (const [line, toStart, toEnd, gained] of cases) {
    const changed = gained > 0;
    for (const [direction, place, expected] of [
      ['left', row, toStart],
      ['right', row, toEnd],
      ['up', column, toStart],
      ['down', column, toEnd],
    ]) {
      const result = slide(place(line), direction);
      assert.deepEqual(result.board, place(expected), `${line} ${direction}`);
      assert.equal(result.gained, gained);
      assert.equal(result.changed, changed);
    }
  }
});

test('타일이 어디서 어디로 움직였는지 알려 준다', () => {
  const { moves, merged } = slide(row([2, 0, 2, 4]), 'left');
  assert.deepEqual(moves, [{ from: 0, to: 0 }, { from: 2, to: 0 }, { from: 3, to: 1 }]);
  assert.deepEqual(merged, [0]);
});

test('시작할 때 타일은 2개이고 점수는 0이다', () => {
  for (const value of [0, 0.5, 0.999]) {
    const state = newGame(() => value);
    assert.equal(count(state.board), 2);
    assert.equal(state.score, 0);
    assert.equal(state.status, 'playing');
  }
});

test('새 타일은 보드가 바뀐 이동에서만 1개 나온다', () => {
  const before = playing(row([2, 2, 4, 0]), { score: 10 });
  const { state, added } = move(before, 'left', sequence(0.999, 0));
  assert.deepEqual(state.board, [4, 4, ...Array(13).fill(0), 2]);
  assert.equal(added, 15);
  assert.equal(state.score, 14);
  assert.deepEqual(before.board, row([2, 2, 4, 0]));

  assert.equal(move(playing(row([2, 4, 0, 0])), 'left', () => 0), null);
});

test('새 타일은 90%가 2, 10%가 4이다', () => {
  let fours = 0;
  for (let i = 0; i < 100; i++) {
    const { state, added } = move(playing(row([0, 2, 0, 0])), 'left', sequence(0.5, i / 100));
    if (state.board[added] === 4) fours++;
    else assert.equal(state.board[added], 2);
  }
  assert.equal(fours, 10);
});

test('2048을 처음 만들면 멈추고, 계속하면 다시 묻지 않는다', () => {
  const won = move(playing(row([1024, 1024, 0, 0])), 'left', () => 0).state;
  assert.equal(won.status, 'won');
  assert.equal(won.score, 2048);
  assert.equal(move(won, 'right', () => 0), null);

  const resumed = keepPlaying(won);
  assert.equal(resumed.status, 'playing');
  const next = move({ ...resumed, board: row([1024, 1024, 2048, 2048]) }, 'left', () => 0).state;
  assert.deepEqual(next.board.slice(0, 2), [2048, 4096]);
  assert.equal(next.status, 'playing');
});

test('더 움직일 수 없으면 게임 오버다', () => {
  // 왼쪽으로 밀면 마지막 줄 끝이 비고, 그 자리에 새 타일이 나온다.
  const board = [...STUCK.slice(0, 12), 0, 4, 8, 16];
  const over = move(playing(board), 'left', sequence(0, 0)).state;
  assert.deepEqual(over.board, [...STUCK.slice(0, 12), 4, 8, 16, 2]);
  assert.equal(over.status, 'over');
  for (const direction of DIRECTIONS) assert.equal(move(over, direction, () => 0), null);
});

test('가득 차도 합칠 타일이 있으면 게임 오버가 아니다', () => {
  // 새 타일 4가 바로 위의 4와 이웃한다.
  const board = [...STUCK.slice(0, 12), 0, 4, 8, 16];
  const { state } = move(playing(board), 'left', sequence(0, 0.95));
  assert.equal(count(state.board), 16);
  assert.equal(state.status, 'playing');
});

test('2048을 만들며 막히면 달성을 먼저, 계속하면 게임 오버를 알린다', () => {
  const board = [...STUCK.slice(0, 12), 1024, 1024, 8, 16];
  const won = move(playing(board), 'left', () => 0).state;
  assert.equal(won.status, 'won');
  assert.equal(keepPlaying(won).status, 'over');
});
