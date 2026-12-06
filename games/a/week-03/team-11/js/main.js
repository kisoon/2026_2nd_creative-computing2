/* =====================================================================
   main.js — 앱 부트스트랩 및 이벤트 연결
   ===================================================================== */
(function (global) {
  'use strict';

  const VP = global.VP;

  document.addEventListener('DOMContentLoaded', function () {
    const canvas = document.getElementById('board');
    const overlay = document.getElementById('overlay');
    const frame = document.getElementById('canvasFrame');
    const editor = new VP.Editor(canvas, overlay);
    global.VP.editor = editor; // 디버깅/확장용

    const elMenu = document.getElementById('menu');
    const elTools = document.getElementById('tools');
    const elBrushSize = document.getElementById('brushSize');
    const elBrushValue = document.getElementById('brushValue');
    const elPatterns = document.getElementById('patterns');
    const elShapes = document.getElementById('shapes');
    const elFillShape = document.getElementById('fillShape');
    const elRainbow = document.getElementById('rainbow');
    const elSymmetry = document.getElementById('symmetry');
    const elRandomBtn = document.getElementById('randomBtn');
    const elRandomState = document.getElementById('randomState');
    const elPalette = document.getElementById('palette');
    const elFileInput = document.getElementById('fileInput');
    const elNewDoc = document.getElementById('newDoc');
    const elCoord = document.getElementById('statusCoord');
    const elSize = document.getElementById('statusSize');
    const elTool = document.getElementById('statusTool');
    const elZoom = document.getElementById('statusZoom');
    const elHint = document.getElementById('statusHint');

    let menuApi = null;

    /* ---------------------------------------------------- 상태 동기화 */
    function sync(state) {
      elTool.textContent = '툴: ' + (editor.activeTool ? editor.activeTool.label : state.tool);
      elZoom.textContent = '줌: ' + Math.round(state.zoom * 100) + '%';
      elTools.querySelectorAll('.tool').forEach(function (t) {
        t.classList.toggle('is-active', t.dataset.tool === state.tool);
      });
      if (document.activeElement !== elBrushSize) elBrushSize.value = state.brushSize;
      elBrushValue.textContent = state.brushSize;
      elPatterns.querySelectorAll('.pattern').forEach(function (p) {
        p.classList.toggle('is-active', p.dataset.pattern === state.pattern);
      });
      elShapes.querySelectorAll('.shape').forEach(function (s) {
        s.classList.toggle('is-active', s.dataset.shape === state.shape);
      });
      elFillShape.checked = state.fillShape;
      elRainbow.checked = state.rainbow;
      elSymmetry.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('is-active', b.dataset.sym === state.symmetry);
      });
      if (menuApi) menuApi.refresh();
    }

    editor.onStateChange = sync;
    editor.onPointer = function (p) {
      elCoord.textContent = p ? '좌표: ' + p.x + ', ' + p.y : '좌표: –, –';
    };
    editor.onHint = function (msg) { elHint.textContent = msg; };
    editor.onSize = function (w, h) {
      elSize.textContent = '크기: ' + w + ' × ' + h;
    };

    /* ------------------------------------------------- 자동 저장(디바운스) */
    let saveTimer = null;
    editor.onCommit = function () {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () { VP.io.saveLocal(canvas); }, 700);
    };
    window.addEventListener('beforeunload', function () { VP.io.saveLocal(canvas); });

    /* ----------------------------------------------------------- 메뉴 */
    function dispatch(action) {
      switch (action) {
        case 'new': editor.newDocument(); break;
        case 'open': elFileInput.click(); break;
        case 'save-png': VP.io.exportPNG(canvas, '그림판때기.png'); elHint.textContent = 'PNG로 저장했습니다'; break;
        case 'undo': editor.undo(); break;
        case 'redo': editor.redo(); break;
        case 'cut': editor.cut(); break;
        case 'copy': editor.copy(); break;
        case 'paste': editor.paste(); break;
        case 'delete': editor.deleteSelection(); break;
        case 'select-all': editor.selectAll(); break;
        case 'deselect': editor.deselect(); break;
        case 'zoom-in': editor.setZoom(editor.state.zoom * 1.25); break;
        case 'zoom-out': editor.setZoom(editor.state.zoom / 1.25); break;
        case 'zoom-reset': editor.resetView(); break;
        case 'toggle-grid': editor.setGrid(!editor.state.showGrid); break;
      }
      if (menuApi) menuApi.refresh();
    }
    menuApi = VP.menu.build(elMenu, function () { return editor.state; }, dispatch);

    /* ------------------------------------------------------- 파일 열기 */
    elFileInput.addEventListener('change', function () {
      const file = elFileInput.files && elFileInput.files[0];
      if (!file) return;
      VP.io.openFile(file, canvas, function () {
        if (editor.floating) editor.floating = null;
        editor.selection = null;
        editor._syncSize();
        editor.history.init();
        editor.commit();
        editor.home();
        elHint.textContent = '이미지를 불러왔습니다';
      });
      elFileInput.value = '';
    });

    // 새 그림(초기화) 아이콘
    elNewDoc.addEventListener('click', function () {
      if (global.confirm('현재 그림을 지우고 새로 시작할까요?')) {
        editor.newDocument();
      }
    });

    // 창 크기 변경 시 도화지가 뷰포트를 채우도록 재조정
    window.addEventListener('resize', function () {
      editor.applyView();
      editor._ensureCoverage();
      editor.applyView();
    });

    /* --------------------------------------------------------- 툴 버튼 */
    elTools.addEventListener('click', function (e) {
      const btn = e.target.closest('.tool');
      if (btn) editor.setTool(btn.dataset.tool);
    });

    elBrushSize.addEventListener('input', function () {
      editor.setBrushSize(parseInt(elBrushSize.value, 10));
    });

    let paletteCtl = VP.palette.render(elPalette, editor.state.color, function (hex) {
      editor.setColor(hex);
    }, function () { stopRandom(); });

    VP.patterns.renderPatterns(elPatterns, editor.state.pattern, function (id) {
      editor.setPattern(id);
    });

    VP.shapes.renderShapes(elShapes, editor.state.shape, function (id) {
      editor.setShape(id);
    });

    elFillShape.addEventListener('change', function () {
      editor.setFillShape(elFillShape.checked);
    });

    elRainbow.addEventListener('change', function () {
      editor.setRainbow(elRainbow.checked);
      elHint.textContent = elRainbow.checked ? '🌈 무지개 브러시 ON' : '무지개 브러시 OFF';
    });
    elSymmetry.addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (b) {
        editor.setSymmetry(b.dataset.sym);
        elHint.textContent = '대칭: ' + b.textContent;
      }
    });

    /* ---------------------------------------------------- 랜덤 뽑기 */
    const randomEnabled = !window.VP_DISABLE_RANDOM;
    const random = { on: false, hue: 0.5, hueDir: 1, size: 20, sizeDir: 1, last: 0, shapeTimer: 0 };

    function randomTick(t) {
      if (!random.on) return;
      if (!random.last) random.last = t;
      const dt = Math.min(64, t - random.last) / 1000;
      random.last = t;

      // 색상 좌우 왕복
      random.hue += random.hueDir * dt * 0.42;
      if (random.hue >= 1) { random.hue = 1; random.hueDir = -1; }
      if (random.hue <= 0) { random.hue = 0; random.hueDir = 1; }
      paletteCtl.setFromRatio(random.hue);

      // 굵기 좌우 왕복
      const min = parseInt(elBrushSize.min, 10) || 1;
      const max = parseInt(elBrushSize.max, 10) || 40;
      random.size += random.sizeDir * dt * (max - min) * 0.62;
      if (random.size >= max) { random.size = max; random.sizeDir = -1; }
      if (random.size <= min) { random.size = min; random.sizeDir = 1; }
      const sv = Math.max(min, Math.min(max, Math.round(random.size)));
      editor.state.brushSize = sv;
      elBrushSize.value = sv;
      elBrushValue.textContent = sv;

      // 도형 랜덤 순환 (약 0.12초마다 임의의 도형으로)
      random.shapeTimer += dt;
      if (random.shapeTimer >= 0.12) {
        random.shapeTimer = 0;
        const types = VP.shapes.TYPES;
        editor.setShape(types[Math.floor(Math.random() * types.length)].id);
      }

      requestAnimationFrame(randomTick);
    }

    function startRandom() {
      if (random.on) return;
      const min = parseInt(elBrushSize.min, 10) || 1;
      const max = parseInt(elBrushSize.max, 10) || 40;
      random.on = true;
      random.last = 0;
      random.shapeTimer = 0;
      random.hue = 0.5;
      random.hueDir = Math.random() < 0.5 ? 1 : -1;
      random.size = (min + max) / 2;
      random.sizeDir = Math.random() < 0.5 ? 1 : -1;
      elRandomBtn.classList.add('is-active');
      elRandomBtn.textContent = '⏹ 멈추기 (Space)';
      elRandomState.textContent = '움직이는 중';
      elHint.textContent = '색상·굵기·도형이 랜덤으로 바뀝니다 — Space로 멈추기';
      requestAnimationFrame(randomTick);
    }

    function stopRandom() {
      if (!random.on) return;
      random.on = false;
      elRandomBtn.classList.remove('is-active');
      elRandomBtn.textContent = '🎲 뽑기 시작 (Space로 멈춤)';
      elRandomState.textContent = '확정';
      elHint.textContent = '색상·굵기·도형 확정!';
    }

    elRandomBtn.addEventListener('click', function () {
      if (!randomEnabled) return;
      random.on ? stopRandom() : startRandom();
      elRandomBtn.blur();
    });
    // 바/도형을 직접 만지면 랜덤 중지
    elPalette.addEventListener('pointerdown', function () { if (randomEnabled) stopRandom(); });
    elBrushSize.addEventListener('pointerdown', function () { if (randomEnabled) stopRandom(); });
    elShapes.addEventListener('click', function () { if (randomEnabled) stopRandom(); });

    // 랜덤 비활성 빌드에서는 해당 UI를 숨긴다
    if (!randomEnabled) {
      const randomRow = elRandomBtn.closest('.options');
      if (randomRow) randomRow.style.display = 'none';
    }

    elSize.textContent = '크기: ' + canvas.width + ' × ' + canvas.height;

    /* ------------------------------------------------------- 단축키 */
    let prevTool = null;

    window.addEventListener('keydown', function (e) {
      const mod = e.metaKey || e.ctrlKey;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      // Space = 랜덤 멈춤(실행 중이면) / 아니면 임시 손 툴
      if (e.code === 'Space') {
        e.preventDefault();
        if (randomEnabled && random.on) { stopRandom(); return; }
        if (!e.repeat && !prevTool) {
          prevTool = editor.state.tool;
          editor.setTool('hand');
        }
        return;
      }

      if (mod) {
        switch (e.key.toLowerCase()) {
          case 'z': e.preventDefault(); e.shiftKey ? editor.redo() : editor.undo(); return;
          case 's': e.preventDefault(); VP.io.exportPNG(canvas, '그림판때기.png'); elHint.textContent = 'PNG로 저장했습니다'; return;
          case 'o': e.preventDefault(); elFileInput.click(); return;
          case 'n': e.preventDefault(); editor.newDocument(); return;
          case 'a': e.preventDefault(); editor.selectAll(); return;
          case 'c': e.preventDefault(); editor.copy(); return;
          case 'x': e.preventDefault(); editor.cut(); return;
          case 'v': e.preventDefault(); editor.paste(); return;
        }
        return;
      }

      switch (e.key) {
        case 'Escape': editor.deselect(); return;
        case 'Delete':
        case 'Backspace': editor.deleteSelection(); return;
        case '+':
        case '=': editor.setZoom(editor.state.zoom * 1.25); return;
        case '-':
        case '_': editor.setZoom(editor.state.zoom / 1.25); return;
      }

      const map = { '1': 'select', '2': 'hand', '3': 'paint', '4': 'pen', '5': 'eraser', '6': 'shape' };
      if (map[e.key]) editor.setTool(map[e.key]);
    });

    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space' && prevTool) {
        editor.setTool(prevTool);
        prevTool = null;
      }
    });

    /* --------------------------------------------------------- 시작 */
    editor.setTool('pen');
    editor.applyView();
    sync(editor.state);

    // 자동 저장 복원
    VP.io.loadLocal(function (found, img) {
      if (found && img) {
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        editor._syncSize();
        editor.ctx.setTransform(1, 0, 0, 1, 0, 0);
        editor.ctx.fillStyle = editor.state.background;
        editor.ctx.fillRect(0, 0, canvas.width, canvas.height);
        editor.ctx.drawImage(img, 0, 0);
        editor.history.init();
        editor.commit();
        editor.home();
        elHint.textContent = '이전 작업을 불러왔습니다';
      } else {
        editor.home();
        elHint.textContent = '준비됨 — 펜으로 그려보세요';
      }
    });
  });

  // PWA 서비스 워커 등록 (https / localhost 에서만 동작, file:// 제외)
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* noop */ });
    });
  }
})(window);
