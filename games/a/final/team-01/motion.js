// motion.js
// 웹캠 프레임 차이로 좌/우 플레이어의 움직임을 측정한다. (외부 라이브러리 없음)
// 원리:
//  1) 영상을 작은 해상도(160x120)로 그려 픽셀 밝기 차이를 계산
//  2) 화면을 격자(16x12)로 나눠 "충분히 변한 셀"의 비율을 존별로 집계
//  3) 전체가 골고루 변하는 조명 변화는 국소 움직임이 아니므로 걸러냄
(function () {
  'use strict';

  function createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  class MotionSensor {
    constructor(video, opts) {
      opts = opts || {};
      this.video = video;
      this.w = opts.width || 160;
      this.h = opts.height || 120;
      this.cols = opts.cols || 16;
      this.rows = opts.rows || 12;
      this.pixelThreshold = opts.pixelThreshold || 20; // 픽셀 밝기 차이 임계값
      this.cellActiveFrac = opts.cellActiveFrac || 0.16; // 셀이 "움직임"으로 인정되는 최소 변화 비율
      this.maxGlobalThr = 0.32; // 조명 변화 보정 상한

      this.canvas = createCanvas(this.w, this.h);
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

      this.prev = null;
      this._luma = null;
      this.ready = false;
      this.last = { p1: 0, p2: 0 };

      // 화면(거울) 기준 왼쪽 절반 = P1
      this.half = Math.floor(this.cols / 2);
    }

    reset() {
      this.prev = null;
      this.last = { p1: 0, p2: 0 };
    }

    read() {
      const v = this.video;
      if (!v || v.readyState < 2) return this.last;

      const { ctx, w, h } = this;

      // 거울처럼 좌우 반전해서 그린다 (플레이어가 보는 방향과 일치)
      ctx.save();
      ctx.setTransform(-1, 0, 0, 1, w, 0);
      ctx.drawImage(v, 0, 0, w, h);
      ctx.restore();

      let data;
      try {
        data = ctx.getImageData(0, 0, w, h).data;
      } catch (e) {
        return this.last;
      }

      const luma = this._luma || (this._luma = new Float32Array(w * h));
      for (let i = 0, j = 0; i < data.length; i += 4, j++) {
        luma[j] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      }

      if (!this.prev) {
        this.prev = luma.slice();
        return this.last;
      }

      const { cols, rows, w: W, h: H } = this;
      const cw = W / cols;
      const ch = H / rows;
      const nCells = cols * rows;
      const changed = new Uint16Array(nCells);
      const total = new Uint16Array(nCells);
      const prev = this.prev;

      for (let y = 0; y < H; y++) {
        const cy = Math.min(rows - 1, (y / ch) | 0);
        const rowBase = cy * cols;
        const yBase = y * W;
        for (let x = 0; x < W; x++) {
          const cx = Math.min(cols - 1, (x / cw) | 0);
          const c = rowBase + cx;
          total[c]++;
          const d = luma[yBase + x] - prev[yBase + x];
          if (d > this.pixelThreshold || d < -this.pixelThreshold) changed[c]++;
        }
      }
      this.prev.set(luma);

      // 셀별 변화 비율
      const frac = new Float32Array(nCells);
      let sum = 0;
      for (let c = 0; c < nCells; c++) {
        frac[c] = total[c] ? changed[c] / total[c] : 0;
        sum += frac[c];
      }
      const globalMean = sum / nCells;
      // 조명이 전체적으로 바뀌면 모든 셀이 고르게 변한다 -> 국소 움직임만 인정
      const cellThr = Math.min(
        this.maxGlobalThr,
        Math.max(this.cellActiveFrac, globalMean * 1.6)
      );

      let a1 = 0;
      let a2 = 0;
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          if (frac[cy * cols + cx] > cellThr) {
            if (cx < this.half) a1++;
            else a2++;
          }
        }
      }

      const cellsPerZone = this.half * rows;
      this.last = {
        p1: a1 / cellsPerZone, // 화면 왼쪽 (P1)
        p2: a2 / cellsPerZone, // 화면 오른쪽 (P2)
      };
      this.ready = true;
      return this.last;
    }
  }

  window.MotionSensor = MotionSensor;
})();
