import { DOC, state, emit } from "./state.js";
import { docCtx, binarize, requestOverlayRender } from "./canvas.js";
import { history } from "./history.js";

const FRAME_INTERVAL = 1000 / 15;

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

let session = null;
let serial = 0;
let frameHandle = 0;
let lastFrameTime = 0;

function stopTracks(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function removeVideo(video) {
  if (!video) return;

  video.pause();
  video.srcObject = null;
  video.remove();
}

function stopLoop() {
  if (frameHandle) {
    cancelAnimationFrame(frameHandle);
    frameHandle = 0;
  }
}

function cameraTarget() {
  const sel = state.selection;
  if (!sel) return null;

  const left = Math.max(0, Math.floor(sel.x));
  const top = Math.max(0, Math.floor(sel.y));
  const right = Math.min(DOC.width, Math.ceil(sel.x + sel.w));
  const bottom = Math.min(DOC.height, Math.ceil(sel.y + sel.h));

  if (right - left < 2 || bottom - top < 2) return null;

  return {
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
  };
}

function drawCameraFrame(current) {
  const { video, target } = current;
  if (
    !video ||
    video.readyState < 2 ||
    !video.videoWidth ||
    !video.videoHeight
  ) {
    return;
  }

  const width = target.w;
  const height = target.h;

  if (
    !current.source ||
    current.source.width !== width ||
    current.source.height !== height
  ) {
    current.source = document.createElement("canvas");
    current.source.width = width;
    current.source.height = height;
    current.sourceCtx = current.source.getContext("2d", {
      willReadFrequently: true,
    });
    current.sourceCtx.imageSmoothingEnabled = true;
  }

  const ctx = current.sourceCtx;
  const videoWidth = video.videoWidth;
  const videoHeight = video.videoHeight;
  const targetAspect = width / height;
  const sourceAspect = videoWidth / videoHeight;

  let sx = 0;
  let sy = 0;
  let sw = videoWidth;
  let sh = videoHeight;

  if (sourceAspect > targetAspect) {
    sw = videoHeight * targetAspect;
    sx = (videoWidth - sw) / 2;
  } else {
    sh = videoWidth / targetAspect;
    sy = (videoHeight - sh) / 2;
  }

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);

  const frame = ctx.getImageData(0, 0, width, height);
  const data = frame.data;

  for (let y = 0; y < height; y += 1) {
    const matrixRow = BAYER_4X4[y & 3];

    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const luma =
        data[index] * 0.299 +
        data[index + 1] * 0.587 +
        data[index + 2] * 0.114;
      const threshold = ((matrixRow[x & 3] + 0.5) / 16) * 255;
      const value = luma < threshold ? 0 : 255;

      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = 255;
    }
  }

  docCtx.putImageData(frame, target.x, target.y);
  state.dirty = true;
}

function animate(timestamp) {
  if (!session || session.starting) return;

  frameHandle = requestAnimationFrame(animate);

  if (timestamp - lastFrameTime < FRAME_INTERVAL) return;
  lastFrameTime = timestamp;

  drawCameraFrame(session);
}

export function isCameraActive() {
  return session !== null;
}

export function isCameraStarting() {
  return Boolean(session && session.starting);
}

export async function startCamera() {
  if (session || state.pointer.active) return false;

  const target = cameraTarget();
  if (!target) {
    emit("notice", {
      message: "먼저 선택 도구로 카메라를 그릴 영역을 선택하세요.",
    });
    return false;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    emit("notice", {
      message: "이 브라우저에서는 카메라를 사용할 수 없습니다.",
    });
    return false;
  }

  const id = ++serial;
  const current = {
    id,
    target,
    starting: true,
    stream: null,
    video: null,
    source: null,
    sourceCtx: null,
  };

  session = current;
  history.begin();
  state.dirty = false;
  emit("camera", { active: true, starting: true });

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "user" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    if (!session || session.id !== id) {
      stopTracks(stream);
      return false;
    }

    current.stream = stream;

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;
    video.style.position = "fixed";
    video.style.left = "-10000px";
    video.style.top = "-10000px";
    video.style.width = "1px";
    video.style.height = "1px";
    document.body.appendChild(video);
    current.video = video;

    await video.play();

    if (!session || session.id !== id) {
      stopTracks(stream);
      removeVideo(video);
      return false;
    }

    current.starting = false;
    lastFrameTime = 0;
    emit("camera", { active: true, starting: false });
    frameHandle = requestAnimationFrame(animate);
    return true;
  } catch (error) {
    if (session && session.id === id) {
      stopTracks(current.stream);
      removeVideo(current.video);
      session = null;
      history.cancel();
      state.dirty = false;
      emit("camera", { active: false, starting: false });

      const denied =
        error && (error.name === "NotAllowedError" || error.name === "SecurityError");
      emit("notice", {
        message: denied
          ? "카메라 권한이 거부되었습니다. 브라우저 설정에서 허용해 주세요."
          : "카메라를 열 수 없습니다. 다른 앱이 사용 중인지 확인해 주세요.",
      });
    }

    return false;
  }
}

export function stopCamera(commit = true) {
  if (!session) return false;

  const current = session;
  session = null;
  stopLoop();

  if (current.stream) {
    stopTracks(current.stream);
  }
  if (current.video) {
    removeVideo(current.video);
  }

  if (commit) {
    if (state.dirty) {
      history.commit();
    } else {
      history.cancel();
    }
  } else {
    history.restorePending();
  }

  state.dirty = false;
  emit("camera", { active: false, starting: false });
  requestOverlayRender();
  return true;
}

export function cancelCamera() {
  return stopCamera(false);
}

export function stopCameraForPageHide() {
  if (!session) return;

  const current = session;
  session = null;
  stopLoop();

  if (current.stream) stopTracks(current.stream);
  if (current.video) removeVideo(current.video);
}

window.addEventListener("pagehide", stopCameraForPageHide);

document.addEventListener("visibilitychange", () => {
  if (document.hidden && session) {
    cancelCamera();
  }
});
