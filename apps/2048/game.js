'use strict';

/** 2048 규칙. 보드는 길이 16인 배열이고, 0은 빈칸이다. 받은 값은 바꾸지 않는다. */
(() => {
  const SIZE = 4;
  const GOAL = 2048;
  const RANGE = [...Array(SIZE).keys()];

  // n번째 줄의 칸 번호를 미는 방향의 끝에서부터 늘어놓는다.
  const LINES = {
    left: (n) => RANGE.map((i) => n * SIZE + i),
    right: (n) => LINES.left(n).reverse(),
    up: (n) => RANGE.map((i) => i * SIZE + n),
    down: (n) => LINES.up(n).reverse(),
  };

  function slide(board, direction) {
    const next = Array(SIZE * SIZE).fill(0);
    const moves = [];
    const merged = [];
    let gained = 0;

    for (const n of RANGE) {
      const line = LINES[direction](n);
      let count = 0;
      let mergeable = 0;
      for (const from of line) {
        const value = board[from];
        if (!value) continue;
        if (value === mergeable) {
          const to = line[count - 1];
          next[to] = value * 2;
          gained += value * 2;
          mergeable = 0;
          moves.push({ from, to });
          merged.push(to);
        } else {
          const to = line[count++];
          next[to] = value;
          mergeable = value;
          moves.push({ from, to });
        }
      }
    }
    return { board: next, gained, moves, merged, changed: moves.some(({ from, to }) => from !== to) };
  }

  function addTile(board, random) {
    const empty = [...board.keys()].filter((index) => !board[index]);
    const added = empty[Math.floor(random() * empty.length)];
    const next = board.slice();
    next[added] = random() < 0.9 ? 2 : 4;
    return { board: next, added };
  }

  const isStuck = (board) => Object.keys(LINES).every((direction) => !slide(board, direction).changed);

  /** status는 playing(진행 중), won(달성 안내 중), over(게임 오버) 중 하나다. */
  function newGame(random) {
    const first = addTile(Array(SIZE * SIZE).fill(0), random);
    return { board: addTile(first.board, random).board, score: 0, reached: false, status: 'playing' };
  }

  /** 움직일 수 없으면 null을 돌려준다. */
  function move(state, direction, random) {
    if (state.status !== 'playing') return null;
    const { board: slid, gained, moves, merged, changed } = slide(state.board, direction);
    if (!changed) return null;

    const { board, added } = addTile(slid, random);
    const wins = !state.reached && board.includes(GOAL);
    const status = wins ? 'won' : isStuck(board) ? 'over' : 'playing';
    return {
      state: { board, score: state.score + gained, reached: state.reached || wins, status },
      moves,
      merged,
      added,
    };
  }

  function keepPlaying(state) {
    if (state.status !== 'won') return state;
    return { ...state, status: isStuck(state.board) ? 'over' : 'playing' };
  }

  const api = { SIZE, slide, newGame, move, keepPlaying };
  if (typeof module === 'object') module.exports = api;
  else globalThis.Game2048 = api;
})();
