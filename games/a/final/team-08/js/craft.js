/* Crafting phase: camera-tracked hand carves a spinning top on a lathe. */
const Craft = {
  active: false,
  painting: false,
  player: 1,
  top: null,
  timeLeft: 60,
  tool: 'chisel',
  chips: [],
  shavings: 0,
  contact: null,
  lastChip: 0,
  msg: '',
  msgT: 0,

  begin(player, top) {
    this.active = true;
    this.painting = false;
    this.player = player;
    this.top = top || createTop();
    this.timeLeft = 75;
    this.tool = 'chisel';
    this.chips = [];
    this.shavings = 0;
    this.contact = null;
    this.toolFlashT = 0;
    this.msg = player === 1 ? '1P · 손모양을 바꿔 도구를 바꿔 보세요' : '2P · 두 번째 팽이를 깎습니다';
    this.msgT = 2.4;
    Hands.resume();
    Sound.startSpin();
  },

  layout() {
    const H = Math.min(height * 0.44, 400);
    const baseY = Math.min(height * 0.70, height - 190);
    return { cx: width * 0.5, baseY, H, maxR: H * 0.62 };
  },

  screenToProfile(hx, hy, L) {
    const yN = clampv((L.baseY - hy) / L.H, -0.05, 1.05);
    const dx = Math.abs(hx - L.cx);
    return { yN, dx };
  },

  update(dt) {
    if (!this.active) return;
    const top = this.top;
    top.rotation += dt * (this.painting ? 3.0 : 6.2);

    this.msgT = Math.max(0, this.msgT - dt);
    this.toolFlashT = Math.max(0, (this.toolFlashT || 0) - dt);

    // particles
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i];
      c.life -= dt;
      if (c.life <= 0) { this.chips.splice(i, 1); continue; }
      c.vy += 780 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      if (c.y > this.layout().baseY + 30) {
        c.y = this.layout().baseY + 30;
        c.vy *= -0.25;
        c.vx *= 0.7;
      }
    }

    if (this.painting) {
      Sound.spinLevel(0.18);
      return;
    }

    // Hold the clock while the hand sensor is still loading.
    if (Hands.ready || Hands.error) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        if (typeof finishCraft === 'function') finishCraft();
        return;
      }
    }

    const L = this.layout();
    let hx = null, hy = null;

    // Only the camera-tracked hand can move the tool. No mouse carving.
    if (Hands.ready && Hands.pos) {
      hx = L.cx + (Hands.pos.x - 0.5) * Math.min(width * 0.66, 720);
      hy = L.baseY - clampv((0.9 - Hands.pos.y) / 0.75, 0, 1) * (L.H * 1.08);

      // the hand shape chooses the tool: fist=hammer, scissors=chisel, paper=sand
      const gestureTool = Hands.gestureTool();
      if (gestureTool && gestureTool !== this.tool) {
        this.tool = gestureTool;
        this.toolFlashT = 1.2;
        if (typeof Sound.toolSwap === 'function') Sound.toolSwap();
      }
    }

    this.contact = null;

    if (hx !== null) {
      const { yN, dx } = this.screenToProfile(hx, hy, L);
      const row = clampv(Math.floor(yN * top.profile.length), 0, top.profile.length - 1);
      const rPx = top.profile[row] * L.maxR;
      // The tool only bites when its tip is close to the spinning surface.
      const reach = clampv(rPx * 0.35, 18, 46);
      const distToSurface = Math.abs(dx - rPx);
      const inRange = yN > 0.015 && yN < 0.995 && rPx > 4;
      const touching = inRange && distToSurface < reach;
      const approaching = inRange && distToSurface < reach * 2.4;

      if (touching) {
        const strength = clampv(Math.pow(1 - distToSurface / reach, 1.1), 0, 1);
        this.applyTool(this.tool, yN, strength, dt);
        this.contact = { x: hx, y: hy, tool: this.tool, strength, near: true };
        this.spawnChips(this.tool, hx, hy, L, top, strength, dt);
      } else {
        this.contact = {
          x: hx,
          y: hy,
          tool: this.tool,
          strength: 0,
          near: false,
          hint: approaching
        };
      }
    }

    // stats are cheap enough to recompute, but only when carving
    if (this.contact && this.contact.strength > 0) {
      this.top.stats = topStats(top.profile);
    }
    Sound.spinLevel(clampv((this.contact ? this.contact.strength : 0.25), 0.05, 1));
  },

  applyTool(tool, yN, strength, dt) {
    const p = this.top.profile;
    const n = p.length;
    let removed = 0;

    if (tool === 'sand') {
      const copy = p.slice();
      const amount = Math.min(1, dt * 3.5);
      const targetRow = yN * n;
      const radius = Math.max(4, n * 0.09);
      for (let i = 1; i < n - 1; i++) {
        const d = (i - targetRow) / radius;
        const w = Math.exp(-d * d);
        if (w < 0.02) continue;
        const target = (copy[i - 1] + copy[i] * 2 + copy[i + 1]) / 4;
        const before = p[i];
        p[i] += (target - p[i]) * amount * 0.35 * w;
        p[i] = Math.max(0.05, p[i] - 0.0012 * dt * strength * w);
        removed += before - p[i];
      }
      Sound.sand();
    } else if (tool === 'hammer') {
      // broad, blunt dent that leaves a rougher surface than the chisel
      const sigma = 0.115 * n;
      const rate = 0.10;
      const targetRow = yN * n;
      for (let i = 0; i < n; i++) {
        const d = (i - targetRow) / sigma;
        if (d * d > 16) continue;
        const w = Math.exp(-d * d);
        const before = p[i];
        p[i] = Math.max(0.05, p[i] - rate * w * strength * dt);
        removed += before - p[i];
      }
      if (removed > 0) {
        for (let k = 0; k < 3; k++) {
          const idx = Math.round(targetRow + (Math.random() - 0.5) * sigma * 2);
          if (idx > 0 && idx < n - 1) {
            const before = p[idx];
            p[idx] = Math.max(0.05, p[idx] - Math.random() * 0.0018);
            removed += before - p[idx];
          }
        }
      }
      Sound.hammer();
    } else {
      // scissors gesture -> precise chisel
      const sigma = 0.028 * n;
      const rate = 0.055;
      const targetRow = yN * n;
      for (let i = 0; i < n; i++) {
        const d = (i - targetRow) / sigma;
        if (d * d > 16) continue;
        const w = Math.exp(-d * d);
        const before = p[i];
        p[i] = Math.max(0.05, p[i] - rate * w * strength * dt);
        removed += before - p[i];
      }
      Sound.carve('chisel');
    }

    if (removed > 0) {
      this.shavings = Math.min(1.4, this.shavings + removed * 5.2);
      this.top.shavings = this.shavings;
    }
  },

  spawnChips(tool, hx, hy, L, top, strength, dt) {
    if (tool === 'sand') {
      if (Math.random() < dt * 18 * strength) {
        this.chips.push({
          x: hx + (Math.random() - 0.5) * 26,
          y: hy + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 90,
          vy: -40 - Math.random() * 60,
          rot: Math.random() * 6,
          vrot: (Math.random() - 0.5) * 12,
          life: 0.5 + Math.random() * 0.4,
          max: 0.9,
          size: 1 + Math.random() * 1.4,
          color: 'dust'
        });
      }
      return;
    }
    const rate = tool === 'hammer' ? 58 : 38;
    if (Math.random() < dt * rate * strength) {
      const side = hx >= L.cx ? 1 : -1;
      const row = clampv(Math.floor(((L.baseY - hy) / L.H) * top.profile.length), 1, top.profile.length - 1);
      const rPx = top.profile[row] * L.maxR;
      this.chips.push({
        x: L.cx + side * rPx * (0.9 + Math.random() * 0.15),
        y: hy + (Math.random() - 0.5) * 6,
        vx: side * (70 + Math.random() * (tool === 'hammer' ? 260 : 160)),
        vy: -110 - Math.random() * 160,
        rot: Math.random() * 6,
        vrot: (Math.random() - 0.5) * 18,
        life: 0.6 + Math.random() * 0.7,
        max: 1.2,
        size: (tool === 'hammer' ? 4.2 : 2.6) + Math.random() * 2.6,
        color: Math.random() < 0.35 ? '#d9b98e' : '#b98e5f'
      });
    }
  },

  draw(t) {
    if (!this.active) return;
    const L = this.layout();
    const top = this.top;

    // warm spotlight
    const ctx = drawingContext;
    const spot = ctx.createRadialGradient(L.cx, L.baseY - L.H * 0.45, 20, L.cx, L.baseY - L.H * 0.45, L.H * 0.95);
    spot.addColorStop(0, 'rgba(255, 240, 210, 0.45)');
    spot.addColorStop(0.55, 'rgba(255, 238, 205, 0.12)');
    spot.addColorStop(1, 'rgba(255, 238, 205, 0)');
    noStroke();
    ctx.fillStyle = spot;
    ctx.fillRect(L.cx - L.H, L.baseY - L.H * 1.5, L.H * 2, L.H * 1.7);

    // lathe bed
    this.drawLathe(L);

    // top
    const wobble = Math.sin(t * 2.2) * 0.004;
    drawTopShape(top, L.cx, L.baseY, L.H, L.maxR, {
      tilt: wobble,
      shadow: true,
      shadowScale: 1
    });

    // shavings pile
    if (this.shavings > 0.02) {
      const w = L.maxR * 0.7 + this.shavings * L.maxR * 1.5;
      noStroke();
      fill(210, 176, 130, 190);
      ellipse(L.cx - L.maxR * 0.2, L.baseY + 12, w, 20 + this.shavings * 10);
      fill(190, 152, 104, 160);
      ellipse(L.cx + L.maxR * 0.3, L.baseY + 15, w * 0.7, 14 + this.shavings * 6);
      fill(233, 206, 165, 160);
      ellipse(L.cx - L.maxR * 0.55, L.baseY + 8, w * 0.35, 9);
    }

    // wood chips
    for (const c of this.chips) {
      push();
      translate(c.x, c.y);
      rotate(c.rot);
      noStroke();
      if (c.color === 'dust') {
        fill(226, 203, 168, 120 * (c.life / c.max));
        circle(0, 0, c.size);
      } else {
        fill(c.color);
        rect(-c.size / 2, -c.size / 5, c.size, c.size / 2.2, c.size / 6);
      }
      pop();
    }

    // contact sparkle + tool
    if (this.contact) {
      this.drawTool(this.contact);
    }

    // brief tool-switch label
    if (this.toolFlashT > 0 && !this.painting) {
      const names = { hammer: '망치', chisel: '조각칼', sand: '사포' };
      const label = '도구 · ' + (names[this.tool] || '');
      textSize(12);
      const tw = textWidth(label);
      noStroke();
      fill(30, 22, 14, 175 * Math.min(1, this.toolFlashT));
      rect(L.cx - tw / 2 - 14, 170, tw + 28, 26, 13);
      fill(246, 236, 217, 230 * Math.min(1, this.toolFlashT));
      textAlign(CENTER, CENTER);
      text(label, L.cx, 183);
    }

    // floating message
    if (this.msgT > 0 && Hands.ready) {
      noStroke();
      fill(58, 42, 28, 220 * Math.min(1, this.msgT));
      textAlign(CENTER, CENTER);
      textSize(17);
      text(this.msg, L.cx, 110);
    }

    // hand sensor status banner
    if (!this.painting && !Hands.ready) {
      let label = '손 인식을 준비하고 있어요…';
      if (Hands.error) label = '카메라가 필요합니다 · 권한/연결을 확인해 주세요';
      else if (Hands.status === 'camera') label = '카메라 권한을 허용해 주세요';
      else if (Hands.status === 'model') label = '손 인식 모델을 불러오는 중…';
      textSize(13);
      const tw = textWidth(label);
      noStroke();
      fill(30, 22, 14, 205);
      rect(L.cx - tw / 2 - 16, 116, tw + 32, 30, 15);
      fill(246, 236, 217, 235);
      textAlign(CENTER, CENTER);
      text(label, L.cx, 131);
    }

    if (this.painting) {
      // color dries quietly on the lathe
    }
  },

  drawLathe(L) {
    const ctx = drawingContext;
    // bench shadow
    noStroke();
    fill(40, 26, 14, 36);
    ellipse(L.cx, L.baseY + 70, L.maxR * 1.7, 28);

    // wooden bed
    const bedW = L.maxR * 2.9;
    const bedY = L.baseY + 22;
    const g = ctx.createLinearGradient(0, bedY, 0, bedY + 54);
    g.addColorStop(0, '#8f6039');
    g.addColorStop(0.45, '#74492a');
    g.addColorStop(1, '#4d301b');
    ctx.fillStyle = g;
    roundRectPath(ctx, L.cx - bedW / 2, bedY, bedW, 46, 8);
    ctx.fill();

    // bevel highlight
    ctx.strokeStyle = 'rgba(255, 226, 182, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(L.cx - bedW / 2 + 12, bedY + 4);
    ctx.lineTo(L.cx + bedW / 2 - 12, bedY + 4);
    ctx.stroke();

    // grain on bed
    ctx.strokeStyle = 'rgba(45, 27, 14, 0.2)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const y = bedY + 12 + i * 9;
      ctx.beginPath();
      ctx.moveTo(L.cx - bedW / 2 + 16, y);
      ctx.bezierCurveTo(L.cx - bedW * 0.15, y - 2, L.cx + bedW * 0.15, y + 2, L.cx + bedW / 2 - 16, y);
      ctx.stroke();
    }

    // metal spindle pin
    noStroke();
    fill(150, 150, 148);
    rect(L.cx - 8, L.baseY + 2, 16, 24, 3);
    fill(196, 196, 192);
    rect(L.cx - 8, L.baseY + 2, 5, 22, 2);
    fill(90, 88, 84);
    ellipse(L.cx, L.baseY + 27, 20, 7);
  },

  drawTool(c) {
    push();
    translate(c.x, c.y);

    const active = c.strength > 0;
    if (active) {
      noStroke();
      const pulse = (millis() / 90) % 1;
      fill(255, 236, 190, 30 + 40 * (1 - pulse));
      circle(0, 0, 26 + pulse * 34);
    } else if (c.hint) {
      noStroke();
      const pulse = (millis() / 220) % 1;
      fill(255, 214, 150, 26 + 30 * (1 - pulse));
      circle(0, 0, 34 + pulse * 12);
      noFill();
      stroke(255, 214, 150, 200);
      strokeWeight(1.4);
      circle(0, 0, 34);
      noStroke();
      fill(255, 232, 190, 220);
      textAlign(CENTER, BOTTOM);
      textSize(11);
      text('표면에 가까이', 0, -24);
    } else {
      noFill();
      stroke(255, 240, 210, 90);
      strokeWeight(1.4);
      circle(0, 0, 26);
      noStroke();
    }

    // aim line toward the top axis
    if (active) {
      stroke(255, 240, 210, 80);
      strokeWeight(1);
      const L = this.layout();
      line(0, 0, (L.cx - c.x) * 0.82, 0);
    }

    if (c.tool === 'hammer') {
      rotate(c.x > width / 2 ? 0.3 : Math.PI - 0.3);
      noStroke();
      // handle
      fill(112, 72, 42);
      rect(-8, -7, 58, 14, 4);
      fill(152, 104, 62);
      rect(-8, -7, 58, 4, 2);
      // wooden head
      fill(126, 82, 48);
      rect(42, -17, 30, 34, 4);
      fill(164, 116, 70);
      rect(42, -17, 30, 10, 3);
      fill(96, 62, 36);
      rect(66, -17, 4, 34, 1);
      // metal bands
      fill(176, 180, 184);
      rect(45, -17, 3, 34, 1);
      rect(63, -17, 3, 34, 1);
    } else if (c.tool === 'chisel') {
      rotate(c.x > width / 2 ? 0.35 : Math.PI - 0.35);
      noStroke();
      fill(110, 72, 42);
      rect(-4, -8, 52, 16, 4);
      fill(150, 104, 62);
      rect(-4, -8, 52, 5, 2);
      fill(198, 202, 206);
      triangle(48, -9, 74, 0, 48, 9);
      fill(240, 244, 248);
      triangle(48, -9, 74, 0, 48, -1);
      fill(120, 124, 128);
      rect(44, -9, 6, 18, 2);
    } else {
      rotate(Math.sin(millis() / 140) * 0.08);
      noStroke();
      fill(208, 170, 120);
      rect(-26, -15, 52, 30, 4);
      fill(226, 194, 148);
      rect(-26, -15, 52, 8, 3);
      fill(150, 108, 66);
      for (let i = -2; i <= 2; i++) circle(i * 9, 6, 2.4);
    }
    pop();
  }
};

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
