const CARD_W = 136;
const CARD_H = 90;
const GAP = 10;
const PAD = 10;
const MAX_POPS = 8;

const cards = [];
let layer;
let canvas;
let confirmButton;
let statusEl;
let windowEl;
let hintEl;
let statusTimer = 0;

/** 확인 버튼과 숲 속 팝업 레이어를 연결한다. */
export function initPops(options = {}) {
  layer = document.querySelector('#pop-layer');
  windowEl = document.querySelector('.window');
  hintEl = document.querySelector('.hint');
  confirmButton = document.querySelector('#confirm');
  statusEl = document.querySelector('#pop-status');
  canvas = options.canvas || document.querySelector('#base');

  if (!layer || !windowEl || !hintEl || !confirmButton || !canvas) return;

  confirmButton.addEventListener('click', handleConfirm);
}

function handleConfirm() {
  let dataUrl;
  try {
    dataUrl = makeSnapshotUrl();
  } catch {
    flash('그림을 읽지 못했어요.');
    return;
  }

  if (!dataUrl) {
    flash('먼저 그림을 그려 주세요!');
    nudgeButton();
    return;
  }

  if (addPop(dataUrl)) flash('숲에 그림이 뿅!');
}

function nudgeButton() {
  confirmButton.classList.remove('is-empty');
  // 애니메이션을 다시 시작하기 위해 강제로 리플로우한다.
  void confirmButton.offsetWidth;
  confirmButton.classList.add('is-empty');
  window.setTimeout(() => confirmButton.classList.remove('is-empty'), 460);
}

function flash(message) {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.classList.add('is-visible');
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    statusEl.classList.remove('is-visible');
  }, 1900);
}

/**
 * 흰 종이에서 실제로 그린 부분만 잘라 카드용 이미지를 만든다.
 * 그림이 없으면 null.
 */
function makeSnapshotUrl() {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const { data } = ctx.getImageData(0, 0, width, height);

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const pad = 14;
  const sx = clamp(minX - pad, 0, width);
  const sy = clamp(minY - pad, 0, height);
  const ex = clamp(maxX + pad + 1, 0, width);
  const ey = clamp(maxY + pad + 1, 0, height);
  const sw = Math.max(1, ex - sx);
  const sh = Math.max(1, ey - sy);

  const crop = document.createElement('canvas');
  crop.width = sw;
  crop.height = sh;
  const cropCtx = crop.getContext('2d');
  cropCtx.fillStyle = '#ffffff';
  cropCtx.fillRect(0, 0, sw, sh);
  cropCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);

  return crop.toDataURL('image/png');
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function addPop(dataUrl) {
  let slot = findFreeSlot();

  if (!slot) {
    removeOldest();
    slot = findFreeSlot();
  }

  if (!slot) {
    flash('눈 숲에 자리가 없어요!');
    return false;
  }

  const el = document.createElement('div');
  el.className = 'pop is-entering';
  el.style.setProperty(
    '--tilt',
    `${((cards.length % 2 === 0 ? -1 : 1) * (1.2 + Math.random() * 1.4)).toFixed(2)}deg`,
  );

  const snow = document.createElement('div');
  snow.className = 'pop-snow';

  const card = document.createElement('div');
  card.className = 'pop-card';

  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.src = dataUrl;

  card.appendChild(img);
  el.appendChild(snow);
  el.appendChild(card);
  layer.appendChild(el);

  applyRect(el, slot);
  cards.push({ el, rect: slot });

  window.setTimeout(() => el.classList.remove('is-entering'), 1100);

  if (cards.length > MAX_POPS) removeOldest();

  return true;
}

function removeOldest() {
  const old = cards.shift();
  if (!old) return;

  old.el.classList.add('is-leaving');
  old.el.classList.remove('is-entering');
  window.setTimeout(() => old.el.remove(), 320);
}

/** 화면 크기가 바뀌면 기존 그림을 가능한 한 다시 배치한다. */
export function relayoutPops() {
  if (!layer || !windowEl || !hintEl) return;

  const slots = getSlots();

  while (cards.length > slots.length) {
    removeOldest();
  }

  cards.forEach((card, index) => {
    const slot = slots[index];
    if (!slot) return;
    card.rect = slot;
    applyRect(card.el, slot);
  });
}

function findFreeSlot() {
  const slots = getSlots();
  for (const slot of slots) {
    if (!cards.some((card) => intersects(card.rect, slot))) return slot;
  }
  return null;
}

function getSlots() {
  const slots = [];

  for (const region of getRegions()) {
    const cardW = Math.round(CARD_W * region.scale);
    const cardH = Math.round(CARD_H * region.scale);
    const cols = Math.max(1, Math.floor((region.w + GAP) / (cardW + GAP)));
    const rows = Math.max(1, Math.floor((region.h + GAP) / (cardH + GAP)));
    const gridW = cols * cardW + (cols - 1) * GAP;
    const gridH = rows * cardH + (rows - 1) * GAP;
    const startX = region.x + (region.w - gridW) / 2;
    const startY = region.y + region.h - gridH;

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        slots.push({
          x: Math.round(startX + col * (cardW + GAP)),
          y: Math.round(startY + row * (cardH + GAP)),
          w: cardW,
          h: cardH,
        });
      }
    }
  }

  return slots;
}

function getRegions() {
  const win = windowEl.getBoundingClientRect();
  const hint = hintEl.getBoundingClientRect();
  const viewW = window.innerWidth;
  const viewH = window.innerHeight;

  const raw = [
    {
      id: 'top',
      x: PAD,
      y: PAD,
      w: viewW - PAD * 2,
      h: Math.max(0, win.top - PAD * 2),
    },
    {
      id: 'left',
      x: PAD,
      y: PAD,
      w: Math.max(0, win.left - PAD * 2),
      h: viewH - PAD * 2,
    },
    {
      id: 'right',
      x: win.right + PAD,
      y: PAD,
      w: Math.max(0, viewW - win.right - PAD * 2),
      h: viewH - PAD * 2,
    },
    {
      id: 'bottom',
      x: PAD,
      y: hint.bottom + PAD,
      w: viewW - PAD * 2,
      h: Math.max(0, viewH - hint.bottom - PAD * 2),
    },
  ];

  return raw
    .map((region) => ({
      ...region,
      scale: Math.min(
        1,
        (region.w - GAP * 2) / CARD_W,
        (region.h - GAP * 2) / CARD_H,
      ),
    }))
    .filter((region) => region.scale >= 0.45 && region.w > 70 && region.h > 46)
    .sort((a, b) => {
      // 눈밭(아래쪽)에 충분한 공간이 있으면 그곳에서 먼저 튀어나오게 한다.
      const aSnow = a.id === 'bottom' && a.scale >= 0.6 ? 0 : 1;
      const bSnow = b.id === 'bottom' && b.scale >= 0.6 ? 0 : 1;
      if (aSnow !== bSnow) return aSnow - bSnow;
      return b.scale - a.scale;
    });
}

function applyRect(el, rect) {
  el.style.left = `${rect.x}px`;
  el.style.top = `${rect.y}px`;
  el.style.width = `${rect.w}px`;
  el.style.height = `${rect.h}px`;
}

function intersects(a, b) {
  return !(
    a.x + a.w <= b.x ||
    b.x + b.w <= a.x ||
    a.y + a.h <= b.y ||
    b.y + b.h <= a.y
  );
}
