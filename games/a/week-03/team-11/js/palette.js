/* =====================================================================
   palette.js — 그레이디언트 색상 선택기 (색상 바 + 네이티브 피커)
   ===================================================================== */
(function (global) {
  'use strict';

  function hslToHex(h, s, l) {
    s /= 100;
    l /= 100;
    const k = function (n) { return (n + h / 30) % 12; };
    const a = s * Math.min(l, 1 - l);
    const f = function (n) {
      return l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    };
    const to = function (x) {
      return Math.round(255 * x).toString(16).padStart(2, '0');
    };
    return '#' + to(f(0)) + to(f(8)) + to(f(4));
  }

  function hexToHue(hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3
      ? h.split('').map(function (c) { return c + c; }).join('')
      : h, 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d === 0) return 0;
    let hue;
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
    return Math.round(hue);
  }

  function render(container, initial, onSelect, onUserInput) {
    container.innerHTML = '';

    const bar = document.createElement('div');
    bar.className = 'hue-bar';
    const knob = document.createElement('div');
    knob.className = 'hue-knob';
    bar.appendChild(knob);

    const row = document.createElement('div');
    row.className = 'color-row';

    const input = document.createElement('input');
    input.type = 'color';
    input.className = 'color-input';
    input.title = '직접 색 고르기';

    const preview = document.createElement('span');
    preview.className = 'color-preview';

    const code = document.createElement('span');
    code.className = 'color-code';

    row.appendChild(input);
    row.appendChild(preview);
    row.appendChild(code);

    container.appendChild(bar);
    container.appendChild(row);

    function positionKnob(hex) {
      const h = hexToHue(hex);
      knob.style.left = (h / 360 * 100) + '%';
    }

    function set(hex, fromBar) {
      input.value = hex;
      preview.style.background = hex;
      code.textContent = hex.toUpperCase();
      if (!fromBar) positionKnob(hex);
      onSelect(hex);
    }

    function pick(e) {
      const r = bar.getBoundingClientRect();
      let t = (e.clientX - r.left) / r.width;
      t = Math.min(1, Math.max(0, t));
      knob.style.left = (t * 100) + '%';
      set(hslToHex(Math.round(t * 360), 100, 50), true);
    }

    // 애니메이션용: 0~1 비율로 색상(색조)을 설정
    function setFromRatio(r) {
      r = Math.min(1, Math.max(0, r));
      knob.style.left = (r * 100) + '%';
      set(hslToHex(Math.round(r * 360), 100, 50), true);
    }

    let dragging = false;
    bar.addEventListener('pointerdown', function (e) {
      dragging = true;
      try { bar.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      pick(e);
      onUserInput && onUserInput();
    });
    bar.addEventListener('pointermove', function (e) { if (dragging) pick(e); });
    window.addEventListener('pointerup', function () { dragging = false; });
    input.addEventListener('input', function () { set(input.value, false); onUserInput && onUserInput(); });

    set(initial, false);
    return {
      setFromRatio: setFromRatio,
      setColor: function (hex) { set(hex, false); }
    };
  }

  global.VP = global.VP || {};
  global.VP.palette = { render, hslToHex, hexToHue };
})(window);
