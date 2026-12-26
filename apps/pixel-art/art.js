'use strict';

/** 그림은 길이 256인 배열이고, 값은 PALETTE의 번호다. 0은 빈칸이다. 받은 값은 바꾸지 않는다. */
(() => {
  const SIZE = 16;
  const SCALE = 32;
  const MAX_UNDO = 100;
  const CODES = '.abcdefghijklmnopqr';
  const PALETTE = [
    { name: '빈칸', hex: null },
    { name: '검정', hex: '#000000' },
    { name: '진회색', hex: '#555555' },
    { name: '회색', hex: '#aaaaaa' },
    { name: '흰색', hex: '#ffffff' },
    { name: '갈색', hex: '#8b4a2b' },
    { name: '살구', hex: '#ffc89a' },
    { name: '빨강', hex: '#e6283c' },
    { name: '주황', hex: '#ff8a1f' },
    { name: '노랑', hex: '#f4ff52' },
    { name: '연두', hex: '#8bdc3c' },
    { name: '초록', hex: '#16803c' },
    { name: '민트', hex: '#8dffc0' },
    { name: '하늘', hex: '#35e4ff' },
    { name: '파랑', hex: '#2f6bff' },
    { name: '남색', hex: '#1b2a78' },
    { name: '보라', hex: '#8a3ffc' },
    { name: '분홍', hex: '#ff5cd6' },
    { name: '자주', hex: '#9c1458' },
  ];

  const emptyDrawing = () => Array(SIZE * SIZE).fill(0);
  const isEmpty = (drawing) => drawing.every((value) => value === 0);
  const isInside = ({ row, col }) => row >= 0 && row < SIZE && col >= 0 && col < SIZE;
  const toRgb = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

  /** 두 칸을 브레젠험 직선으로 잇는다. 격자 밖의 칸은 건너뛴다. */
  function drawLine(drawing, from, to, value) {
    const next = drawing.slice();
    const rows = Math.abs(to.row - from.row);
    const cols = Math.abs(to.col - from.col);
    const rowStep = Math.sign(to.row - from.row);
    const colStep = Math.sign(to.col - from.col);
    let { row, col } = from;
    let error = cols - rows;

    for (let left = Math.max(rows, cols); left >= 0; left--) {
      if (isInside({ row, col })) next[row * SIZE + col] = value;
      const doubled = error * 2;
      if (doubled > -rows) {
        error -= rows;
        col += colStep;
      }
      if (doubled < cols) {
        error += cols;
        row += rowStep;
      }
    }
    return next;
  }

  /** 새 그림을 한 단계로 기록한다. 바뀐 칸이 없으면 받은 상태를 그대로 돌려준다. */
  function commit(state, drawing) {
    if (drawing.every((value, index) => value === state.drawing[index])) return state;
    return { drawing, history: [...state.history, state.drawing].slice(-MAX_UNDO) };
  }

  function undo(state) {
    if (!state.history.length) return state;
    return { drawing: state.history.at(-1), history: state.history.slice(0, -1) };
  }

  const serialize = (drawing) => drawing.map((value) => CODES[value]).join('');

  /** 형식에 맞지 않으면 빈 그림을 돌려준다. */
  function parse(text) {
    if (typeof text !== 'string' || !/^[.a-r]{256}$/.test(text)) return emptyDrawing();
    return [...text].map((code) => CODES.indexOf(code));
  }

  /** 저장할 PNG의 RGBA 픽셀값을 만든다. 빈칸은 투명하다. */
  function toPixels(drawing) {
    const size = SIZE * SCALE;
    const data = new Uint8ClampedArray(size * size * 4);
    const colors = PALETTE.map(({ hex }) => (hex ? [...toRgb(hex), 255] : [0, 0, 0, 0]));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const value = drawing[Math.floor(y / SCALE) * SIZE + Math.floor(x / SCALE)];
        data.set(colors[value], (y * size + x) * 4);
      }
    }
    return { size, data };
  }

  function fileName(date) {
    const pad = (number) => String(number).padStart(2, '0');
    const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('');
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join('');
    return `pixel-art-${day}-${time}.png`;
  }

  /** 검정과 흰색 중 배경색과 대비가 더 큰 쪽을 고른다. */
  function inkOn(hex) {
    const [r, g, b] = toRgb(hex).map((channel) => {
      const c = channel / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff';
  }

  const api = {
    SIZE, PALETTE, emptyDrawing, isEmpty, isInside, drawLine, commit, undo,
    serialize, parse, toPixels, fileName, inkOn,
  };
  if (typeof module === 'object') module.exports = api;
  else globalThis.PixelArt = api;
})();
