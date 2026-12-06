/* =====================================================================
   menu.js — 상단 메뉴바 드롭다운
   ===================================================================== */
(function (global) {
  'use strict';

  const MENU = [
    { label: '파일', items: [
      { label: '새로 만들기', action: 'new', key: 'Ctrl+N' },
      { label: '열기…', action: 'open', key: 'Ctrl+O' },
      { sep: true },
      { label: 'PNG로 저장', action: 'save-png', key: 'Ctrl+S' },
    ] },
    { label: '편집', items: [
      { label: '실행 취소', action: 'undo', key: 'Ctrl+Z' },
      { label: '다시 실행', action: 'redo', key: 'Ctrl+Shift+Z' },
      { sep: true },
      { label: '잘라내기', action: 'cut', key: 'Ctrl+X' },
      { label: '복사', action: 'copy', key: 'Ctrl+C' },
      { label: '붙여넣기', action: 'paste', key: 'Ctrl+V' },
      { label: '삭제', action: 'delete', key: 'Delete' },
      { sep: true },
      { label: '전체 선택', action: 'select-all', key: 'Ctrl+A' },
      { label: '선택 해제', action: 'deselect', key: 'Esc' },
    ] },
    { label: '보기', items: [
      { label: '확대', action: 'zoom-in', key: '+' },
      { label: '축소', action: 'zoom-out', key: '-' },
      { label: '실제 크기', action: 'zoom-reset' },
      { sep: true },
      { label: '격자 표시', action: 'toggle-grid', check: 'showGrid' },
    ] },
  ];

  function build(container, getState, dispatch) {
    container.innerHTML = '';
    const wraps = [];

    MENU.forEach(function (m) {
      const wrap = document.createElement('div');
      wrap.className = 'menu-wrap';

      const btn = document.createElement('button');
      btn.className = 'menu-item';
      btn.textContent = m.label;

      const dd = document.createElement('div');
      dd.className = 'dropdown';

      m.items.forEach(function (it) {
        if (it.sep) {
          const sep = document.createElement('div');
          sep.className = 'menu-sep';
          dd.appendChild(sep);
          return;
        }
        const entry = document.createElement('button');
        entry.className = 'menu-entry';
        entry.dataset.action = it.action;
        if (it.check) entry.dataset.check = it.check;

        const label = document.createElement('span');
        label.className = 'menu-label';
        label.textContent = it.label;

        const check = document.createElement('span');
        check.className = 'menu-check';

        const key = document.createElement('span');
        key.className = 'menu-key';
        key.textContent = it.key || '';

        entry.appendChild(label);
        entry.appendChild(check);
        entry.appendChild(key);

        entry.addEventListener('click', function (e) {
          e.stopPropagation();
          closeAll();
          dispatch(it.action);
        });
        dd.appendChild(entry);
      });

      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        const isOpen = wrap.classList.contains('open');
        closeAll();
        if (!isOpen) { wrap.classList.add('open'); refresh(); }
      });
      wrap.addEventListener('mouseenter', function () {
        if (container.querySelector('.menu-wrap.open')) {
          closeAll();
          wrap.classList.add('open');
          refresh();
        }
      });

      wrap.appendChild(btn);
      wrap.appendChild(dd);
      container.appendChild(wrap);
      wraps.push(wrap);
    });

    function closeAll() {
      wraps.forEach(function (w) { w.classList.remove('open'); });
    }

    function refresh() {
      const state = getState();
      container.querySelectorAll('.menu-entry').forEach(function (entry) {
        if (entry.dataset.check) {
          entry.classList.toggle('is-checked', !!state[entry.dataset.check]);
        }
      });
    }

    document.addEventListener('click', closeAll);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeAll();
    });

    return { refresh, close: closeAll };
  }

  global.VP = global.VP || {};
  global.VP.menu = { MENU, build };
})(window);
