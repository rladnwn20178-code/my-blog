'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SIZE, PALETTE, emptyDrawing, isEmpty, drawLine, commit, undo,
  serialize, parse, toPixels, fileName, inkOn,
} = require('./art.js');

const at = (row, col) => ({ row, col });
const line = (from, to) => drawLine(emptyDrawing(), from, to, 1);
const painted = (drawing) => drawing.flatMap((value, index) => (value ? [[Math.floor(index / SIZE), index % SIZE]] : []));

test('모든 방향의 선이 양방향으로 빈틈없이 이어진다', () => {
  for (const [from, to] of [
    [at(3, 0), at(3, 15)],
    [at(0, 7), at(15, 7)],
    [at(0, 0), at(15, 15)],
    [at(15, 0), at(0, 15)],
    [at(2, 1), at(6, 14)],
    [at(1, 2), at(14, 6)],
    [at(14, 2), at(1, 6)],
  ]) {
    for (const [a, b] of [[from, to], [to, from]]) {
      const drawing = line(a, b);
      const cells = painted(drawing);
      const rows = Math.abs(a.row - b.row);
      const cols = Math.abs(a.col - b.col);
      assert.equal(cells.length, Math.max(rows, cols) + 1);
      assert.equal(drawing[a.row * SIZE + a.col], 1);
      assert.equal(drawing[b.row * SIZE + b.col], 1);
      // 긴 축을 따라 정렬하면 이웃한 칸끼리 한 칸 넘게 떨어지지 않는다.
      const axis = rows > cols ? 0 : 1;
      cells.sort((p, q) => p[axis] - q[axis]);
      cells.slice(1).forEach((cell, i) => {
        assert.equal(cell[axis] - cells[i][axis], 1);
        assert.ok(Math.abs(cell[1 - axis] - cells[i][1 - axis]) <= 1);
      });
    }
  }
});

test('시작과 끝이 같으면 한 칸만 칠하고 원본은 바꾸지 않는다', () => {
  const before = emptyDrawing();
  assert.deepEqual(painted(drawLine(before, at(4, 5), at(4, 5), 1)), [[4, 5]]);
  assert.ok(isEmpty(before));
});

test('격자 밖을 지나는 선은 안쪽 칸만 칠한다', () => {
  assert.deepEqual(painted(line(at(5, 13), at(5, 20))), [[5, 13], [5, 14], [5, 15]]);
  assert.deepEqual(painted(line(at(5, -4), at(5, 1))), [[5, 0], [5, 1]]);
  assert.deepEqual(painted(line(at(-3, 2), at(1, 2))), [[0, 2], [1, 2]]);
  assert.deepEqual(painted(line(at(14, 2), at(19, 2))), [[14, 2], [15, 2]]);
  assert.deepEqual(painted(line(at(-1, -5), at(-1, 20))), []);
  assert.deepEqual(painted(line(at(2, 16), at(12, 16))), []);
});

test('선과 전체 지우기를 한 단계씩 되돌린다', () => {
  const start = { drawing: emptyDrawing(), history: [] };
  const first = commit(start, line(at(0, 0), at(0, 5)));
  const cleared = commit(first, emptyDrawing());
  assert.equal(cleared.history.length, 2);
  assert.deepEqual(undo(cleared), first);
  assert.deepEqual(undo(undo(cleared)), start);
  assert.equal(undo(start), start);
});

test('변화가 없으면 기록하지 않고 100단계까지만 남긴다', () => {
  let state = { drawing: emptyDrawing(), history: [] };
  assert.equal(commit(state, emptyDrawing()), state);
  const drawings = Array.from({ length: 105 }, (_, i) => drawLine(emptyDrawing(), at(0, 0), at(0, i % 16), 1 + (i % 18)));
  for (const drawing of drawings) state = commit(state, drawing);
  assert.equal(state.history.length, 100);
  assert.deepEqual(state.history[0], drawings[4]);
  assert.deepEqual(state.history.at(-1), drawings[103]);
});

test('그림을 문자열로 바꿨다가 그대로 읽는다', () => {
  const drawing = emptyDrawing().map((_, index) => index % PALETTE.length);
  const text = serialize(drawing);
  assert.equal(text.length, 256);
  assert.ok(text.startsWith('.abcdefghijklmnopqr.'));
  assert.deepEqual(parse(text), drawing);
});

test('형식이 잘못된 문자열은 빈 그림이 된다', () => {
  for (const text of [null, undefined, '', 'abc', 'a'.repeat(255), 'a'.repeat(257), `${'a'.repeat(255)}s`, `${'a'.repeat(256)}\n`]) {
    assert.deepEqual(parse(text), emptyDrawing());
  }
});

test('저장용 픽셀값은 칸마다 32×32px이 같은 색이고 빈칸은 투명하다', () => {
  const drawing = emptyDrawing().map((_, index) => index % PALETTE.length);
  const { size, data } = toPixels(drawing);
  assert.equal(size, 512);
  assert.equal(data.length, 512 * 512 * 4);
  const pixels = new Uint32Array(data.buffer);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const { hex } = PALETTE[drawing[Math.floor(y / 32) * SIZE + Math.floor(x / 32)]];
      const [r, g, b] = hex ? hex.match(/\w\w/g).map((part) => parseInt(part, 16)) : [0, 0, 0];
      const expected = hex ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0 : 0;
      if (pixels[y * size + x] !== expected) assert.fail(`x=${x}, y=${y}`);
    }
  }
});

test('파일 이름의 날짜와 시각을 두 자리로 맞춘다', () => {
  assert.equal(fileName(new Date(2026, 0, 2, 3, 4, 5)), 'pixel-art-20260102-030405.png');
  assert.equal(fileName(new Date(2026, 11, 26, 15, 30, 0)), 'pixel-art-20261226-153000.png');
});

test('체크 표시는 대비가 큰 색을 쓴다', () => {
  for (const [hex, ink] of [['#000000', '#ffffff'], ['#1b2a78', '#ffffff'], ['#ffffff', '#000000'], ['#f4ff52', '#000000']]) {
    assert.equal(inkOn(hex), ink);
  }
});
