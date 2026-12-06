/* =====================================================================
   io.js — 저장 / 불러오기 / 자동 저장
   ===================================================================== */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'vanilla-paint:doc';

  function exportPNG(canvas, filename) {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = filename || '그림판때기.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function saveLocal(canvas) {
    try {
      localStorage.setItem(STORAGE_KEY, canvas.toDataURL('image/png'));
      return true;
    } catch (e) {
      return false;
    }
  }

  /** 저장된 문서를 복원. callback(found, image) */
  function loadLocal(callback) {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) { callback(false); return; }
    const img = new Image();
    img.onload = function () { callback(true, img); };
    img.onerror = function () { callback(false); };
    img.src = data;
  }

  function clearLocal() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* noop */ }
  }

  /** 로컬 이미지 파일을 원본 크기로 캔버스에 그린다. done() 콜백 */
  function openFile(file, canvas, done) {
    const reader = new FileReader();
    reader.onload = function () {
      const img = new Image();
      img.onload = function () {
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        done && done();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  global.VP = global.VP || {};
  global.VP.io = { exportPNG, saveLocal, loadLocal, clearLocal, openFile };
})(window);
