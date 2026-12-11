/* Webcam motion detection using getUserMedia + canvas frame differencing.
   Implemented in vanilla JS (no external ML library) per AGENT.md. */
(function () {
  const MG = (window.MG = window.MG || {});

  let stream = null;
  let video = null;
  let previewSettings = null;
  let previewGame = null;
  let canvas = null;
  let ctx = null;
  let prevGray = null;
  let timer = null;
  let enabled = false;
  let status = 'off'; // off | connecting | ready | error
  let error = null;
  let level = 0;
  let pulses = 0;
  let pending = null;

  function refs() {
    if (!video) video = document.getElementById('camera-video');
    if (!previewSettings) previewSettings = document.getElementById('camera-preview');
    if (!previewGame) previewGame = document.getElementById('camera-preview-game');
    if (!canvas) canvas = document.getElementById('camera-canvas');
    if (canvas && !ctx) {
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  function attachPreview(el) {
    if (!el || !stream) return;
    el.srcObject = stream;
    const playing = el.play();
    if (playing && typeof playing.catch === 'function') playing.catch(function () {});
    el.classList.add('on');
  }

  function enable() {
    if (enabled) return Promise.resolve(true);
    if (pending) return pending;
    pending = doEnable().finally(function () { pending = null; });
    return pending;
  }

  async function doEnable() {
    refs();
    if (enabled) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      status = 'error';
      error = new Error('이 브라우저는 카메라를 지원하지 않습니다.');
      throw error;
    }
    if (!window.isSecureContext) {
      status = 'error';
      error = new Error('카메라는 localhost 또는 HTTPS에서만 사용할 수 있습니다.');
      throw error;
    }

    status = 'connecting';
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      });
      video.srcObject = stream;
      await video.play();
      video.classList.add('on');
      attachPreview(previewSettings);
      attachPreview(previewGame);
      enabled = true;
      status = 'ready';
      error = null;
      prevGray = null;
      level = 0;
      pulses = 0;
      clearInterval(timer);
      timer = setInterval(sample, 130);
      if (MG.Pose) {
        MG.Pose.reset();
        MG.Pose.init();
      }
      return true;
    } catch (err) {
      enabled = false;
      status = 'error';
      error = err;
      stopStream();
      throw err;
    }
  }

  function stopStream() {
    clearInterval(timer);
    timer = null;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    if (video) {
      video.srcObject = null;
      video.classList.remove('on');
    }
    [previewSettings, previewGame].forEach((el) => {
      if (el) {
        el.srcObject = null;
        el.classList.remove('on');
      }
    });
    prevGray = null;
    level = 0;
  }

  function stop() {
    stopStream();
    enabled = false;
    status = 'off';
    pulses = 0;
    if (MG.Pose) MG.Pose.reset();
  }

  function sample() {
    if (!enabled || !video || !ctx) return;
    if (video.readyState < 2 || !video.videoWidth) return;

    const width = 80;
    const height = 60;
    ctx.drawImage(video, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const gray = new Uint8Array(width * height);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      gray[j] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
    }

    if (prevGray) {
      let diff = 0;
      for (let i = 0; i < gray.length; i++) {
        if (Math.abs(gray[i] - prevGray[i]) > 24) diff++;
      }
      const raw = diff / gray.length;
      level = level * 0.55 + raw * 0.45;
      if (raw > 0.045) pulses++;
    }
    prevGray = gray;
  }

  MG.Camera = {
    enable: enable,
    stop: stop,
    isEnabled: function () { return enabled; },
    getStatus: function () { return status; },
    getError: function () { return error; },
    getLevel: function () { return level; },
    getPulses: function () { return pulses; },
    resetPulses: function () { pulses = 0; },
    isMoving: function () { return level > 0.04; },
    getStream: function () { return stream; },
  };
})();
