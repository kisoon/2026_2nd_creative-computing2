/* =====================================================================
   patterns.js — 펜 패턴(점묘/줄무늬) 정의 및 렌더링
   8×8 픽셀 타일을 CanvasPattern 으로 만들어 현재 색상에 입힌다.
   ===================================================================== */
(function (global) {
  'use strict';

  const SIZE = 8;

  // 각 패턴의 픽셀 판정 함수: (x, y) => boolean
  const MATRICES = {
    solid:      function () { return true; },                       // 실선
    dither:     function (x, y) { return (x + y) % 2 === 0; },      // 50% 점묘(체커)
    vertical:   function (x) { return x % 2 === 0; },               // 세로줄
    horizontal: function (x, y) { return y % 2 === 0; },            // 가로줄
    diagonal:   function (x, y) { return (x + y) % 4 === 0; },      // 사선
    dots:       function (x, y) { return x % 4 === 0 && y % 4 === 0; }, // 점묘(도트)
  };

  const LIST = [
    { id: 'solid',      label: '실선' },
    { id: 'dither',     label: '반투명' },
    { id: 'vertical',   label: '세로줄' },
    { id: 'horizontal', label: '가로줄' },
    { id: 'diagonal',   label: '사선' },
    { id: 'dots',       label: '점묘' },
  ];

  const cache = {};

  /** 주어진 색상으로 8×8 패턴 타일 캔버스를 생성(캐시) */
  function createPatternCanvas(id, color) {
    const key = id + '|' + color;
    if (cache[key]) return cache[key];

    const c = document.createElement('canvas');
    c.width = SIZE;
    c.height = SIZE;
    const ctx = c.getContext('2d');
    ctx.fillStyle = color;

    const test = MATRICES[id] || MATRICES.solid;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (test(x, y)) ctx.fillRect(x, y, 1, 1);
      }
    }
    cache[key] = c;
    return c;
  }

  /**
   * 캔버스 컨텍스트에 쓸 strokeStyle/fillStyle 값을 반환.
   * solid 는 색상 문자열, 나머지는 CanvasPattern.
   */
  function getStyle(ctx, id, color) {
    if (!id || id === 'solid') return color;
    return ctx.createPattern(createPatternCanvas(id, color), 'repeat');
  }

  /** 픽셀 (x,y)가 해당 패턴에서 칠해지는지 여부 (플러드 필용) */
  function test(id, x, y) {
    return (MATRICES[id] || MATRICES.solid)(x, y);
  }

  /** 패턴 선택 UI 렌더링 (미리보기는 검정 기준) */
  function renderPatterns(container, activeId, onSelect) {
    container.innerHTML = '';
    LIST.forEach(function (def) {
      const btn = document.createElement('button');
      btn.className = 'pattern';
      btn.title = def.label;
      btn.dataset.pattern = def.id;
      if (def.id === activeId) btn.classList.add('is-active');

      const prev = document.createElement('canvas');
      prev.width = 16;
      prev.height = 16;
      const pctx = prev.getContext('2d');
      pctx.fillStyle = '#ffffff';
      pctx.fillRect(0, 0, 16, 16);
      pctx.fillStyle = pctx.createPattern(createPatternCanvas(def.id, '#000000'), 'repeat');
      pctx.fillRect(0, 0, 16, 16);
      btn.appendChild(prev);

      btn.addEventListener('click', function () {
        container.querySelectorAll('.pattern').forEach(function (b) {
          b.classList.remove('is-active');
        });
        btn.classList.add('is-active');
        onSelect(def.id);
      });
      container.appendChild(btn);
    });
  }

  global.VP = global.VP || {};
  global.VP.patterns = { SIZE, LIST, createPatternCanvas, getStyle, test, renderPatterns };
})(window);
