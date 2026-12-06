/* picopaint — 팔레트 / 메뉴 / 상태 동기화 */
window.PP = window.PP || {};

PP.UI = (function () {
  var TOOLS = [
    {
      id: 'select', label: '선택', key: 'V',
      icon: '<rect x="3.5" y="3.5" width="17" height="17" stroke-dasharray="3 2.5"/>' +
            '<path d="M11 11l5.5 2.2-2.2.9-1 2.2z" style="fill:currentColor;stroke:none"/>',
    },
    {
      id: 'hand', label: '손', key: 'H',
      icon: '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V12M11 12V4.5a1.5 1.5 0 0 1 3 0V12' +
            'M14 12V6a1.5 1.5 0 0 1 3 0v6M17 12V8.5a1.5 1.5 0 0 1 3 0V16c0 3-2.2 5-5.2 5h-1.6' +
            'C10.5 21 9 19.4 9 17v-5.5a1.5 1.5 0 0 1 3 0"/>',
    },
    {
      id: 'bucket', label: '페인트', key: 'G',
      icon: '<path d="M4.5 11.8 11 5.3l6.7 6.7-6.5 6.5z"/>' +
            '<path d="M8.2 8.6l3 3"/>' +
            '<path d="M19.2 14.4c1.2 1.6 1.9 2.6 1.9 3.5a1.9 1.9 0 1 1-3.8 0c0-.9.7-1.9 1.9-3.5z"/>',
    },
    {
      id: 'pencil', label: '펜', key: 'B',
      icon: '<path d="M4 20l1.1-4.2L16.4 4.5a2.2 2.2 0 0 1 3.1 3.1L8.2 18.9z"/>' +
            '<path d="M14.6 6.3l3.1 3.1"/>',
    },
    {
      id: 'eraser', label: '지우개', key: 'E',
      icon: '<path d="M4.2 16.3 12 8.5l5.8 5.8-4.7 4.7H7z"/>' +
            '<path d="M9.2 11.5l4.8 4.8"/><path d="M4 20h15"/>',
    },
    {
      id: 'line', label: '직선', key: 'L',
      icon: '<path d="M6 18 18 6"/>' +
            '<rect x="3.6" y="16.4" width="3.8" height="3.8" style="fill:currentColor;stroke:none"/>' +
            '<rect x="16.6" y="3.8" width="3.8" height="3.8" style="fill:currentColor;stroke:none"/>',
    },
    {
      id: 'rect', label: '사각형', key: 'R',
      icon: '<rect x="4" y="6" width="16" height="12"/>',
    },
    {
      id: 'oval', label: '타원', key: 'O',
      icon: '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
    },
    {
      id: 'roundRect', label: '둥근 사각형', key: 'U',
      icon: '<rect x="4" y="6" width="16" height="12" rx="4"/>',
    },
    {
      id: 'heart', label: '하트', key: 'K',
      icon: '<path d="M12 20S4 14.6 4 9.7A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.7C20 14.6 12 20 12 20z"/>',
    },
    {
      id: 'pattern', label: '패턴 채우기', key: 'P', wide: true,
      icon: '<rect x="4" y="4" width="16" height="16"/>' +
            '<rect x="4" y="4" width="4" height="4" style="fill:currentColor;stroke:none"/>' +
            '<rect x="12" y="4" width="4" height="4" style="fill:currentColor;stroke:none"/>' +
            '<rect x="8" y="8" width="4" height="4" style="fill:currentColor;stroke:none"/>' +
            '<rect x="16" y="8" width="4" height="4" style="fill:currentColor;stroke:none"/>' +
            '<rect x="4" y="12" width="4" height="4" style="fill:currentColor;stroke:none"/>' +
            '<rect x="12" y="12" width="4" height="4" style="fill:currentColor;stroke:none"/>',
    },
  ];

  var WIDTHS = [1, 2, 4, 8];

  var COLORS = [
    { hex: '#000000', name: '검정' },
    { hex: '#ffffff', name: '흰색' },
    { hex: '#888888', name: '회색' },
    { hex: '#cc3333', name: '빨강' },
    { hex: '#ee8800', name: '주황' },
    { hex: '#33aa33', name: '초록' },
    { hex: '#3366cc', name: '파랑' },
    { hex: '#8833cc', name: '보라' },
  ];

  function el(tag, className, html) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (html !== undefined) node.innerHTML = html;
    return node;
  }

  function svg(inner) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';
  }

  function buildTools() {
    var grid = document.getElementById('toolGrid');
    TOOLS.forEach(function (t) {
      var b = el('button', 'tool' + (t.wide ? ' wide' : ''));
      b.type = 'button';
      b.dataset.tool = t.id;
      b.innerHTML = svg(t.icon);
      b.title = t.label + ' (' + t.key + ')';
      b.setAttribute('aria-label', t.label);
      b.addEventListener('click', function () { PP.setTool(t.id); });
      grid.appendChild(b);
    });
  }

  function buildWidths() {
    var grid = document.getElementById('widthGrid');
    WIDTHS.forEach(function (w) {
      var b = el('button', 'width-btn');
      b.type = 'button';
      b.dataset.width = w;
      b.title = w + 'px';
      b.setAttribute('aria-label', '선 굵기 ' + w + 'px');
      var bar = el('span', 'bar');
      bar.style.height = w + 'px';
      b.appendChild(bar);
      b.addEventListener('click', function () {
        PP.state.lineWidth = w;
        update();
      });
      grid.appendChild(b);
    });
  }

  function buildColors() {
    var grid = document.getElementById('colorGrid');
    COLORS.forEach(function (c) {
      var b = el('button', 'color-btn');
      b.type = 'button';
      b.dataset.color = c.hex;
      b.title = c.name;
      b.setAttribute('aria-label', c.name);
      b.style.background = c.hex;
      b.addEventListener('click', function () {
        PP.state.color = c.hex;
        update();
      });
      grid.appendChild(b);
    });
  }

  function buildPatterns() {
    var grid = document.getElementById('patternPalette');
    PP.patterns.forEach(function (p, i) {
      var b = el('button', 'pattern-btn');
      b.type = 'button';
      b.dataset.pattern = i;
      b.title = p.name;
      b.setAttribute('aria-label', '패턴 ' + p.name);

      var c = document.createElement('canvas');
      c.width = 40;
      c.height = 40;
      var x = c.getContext('2d');
      x.fillStyle = '#fff';
      x.fillRect(0, 0, 40, 40);
      x.fillStyle = '#000';
      for (var y = 0; y < 8; y++) {
        for (var xx = 0; xx < 8; xx++) {
          if (p.bits[y][xx] === '1') x.fillRect(xx * 5, y * 5, 5, 5);
        }
      }

      b.appendChild(c);
      b.addEventListener('click', function () {
        PP.state.pattern = i;
        update();
      });
      grid.appendChild(b);
    });
  }

  function update() {
    var s = PP.state;

    document.querySelectorAll('.tool').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tool === s.tool);
    });
    document.querySelectorAll('.width-btn').forEach(function (b) {
      b.classList.toggle('active', Number(b.dataset.width) === s.lineWidth);
    });
    document.querySelectorAll('.color-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.color === s.color);
    });
    document.querySelectorAll('.pattern-btn').forEach(function (b) {
      b.classList.toggle('active', Number(b.dataset.pattern) === s.pattern);
    });

    if (PP.updateCursor) PP.updateCursor();
  }

  function setUndoEnabled(on) {
    var b = document.querySelector('[data-action="undo"]');
    if (b) b.disabled = !on;
  }

  function closeMenus() {
    document.querySelectorAll('.menu-wrap.open').forEach(function (w) {
      w.classList.remove('open');
    });
  }

  function bindMenus() {
    document.querySelectorAll('.menu-wrap').forEach(function (w) {
      var btn = w.querySelector('.menu-btn');
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var wasOpen = w.classList.contains('open');
        closeMenus();
        if (!wasOpen) w.classList.add('open');
      });
    });

    document.addEventListener('click', closeMenus);

    document.querySelectorAll('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () {
        closeMenus();
        var fn = PP.actions && PP.actions[b.dataset.action];
        if (fn) fn();
      });
    });
  }

  function init() {
    buildTools();
    buildWidths();
    buildColors();
    buildPatterns();
    bindMenus();
    update();
  }

  return {
    init: init,
    update: update,
    setUndoEnabled: setUndoEnabled,
    closeMenus: closeMenus,
  };
})();
