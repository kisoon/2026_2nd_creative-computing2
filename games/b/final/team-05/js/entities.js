// 떡, 사탕 같은 움직이는 오브젝트

class RiceCake {
  constructor(x, y, vx, vy) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.r = 13;
    this.rot = 0;
    this.dead = false;
    this.hit = false;
    this.trail = [];
  }

  update(dt) {
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 7) this.trail.shift();

    this.vy += CONFIG.GRAVITY * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rot += dt * 11;

    if (this.y >= CONFIG.GROUND_Y - 6) {
      this.y = CONFIG.GROUND_Y - 6;
      this.dead = true;
    }
    if (this.x < -70 || this.x > CONFIG.W + 70) this.dead = true;
  }
}

class Candy {
  constructor(x, y, targetX) {
    // 오누이가 닿을 수 있는 구간으로 날아가도록 목표 지점을 향해 던져진다.
    this.x = x;
    this.y = y;
    const T = 0.8;
    this.vx = ((targetX !== undefined ? targetX : CONFIG.SIB_MIN_X + Math.random() * 300) - x) / T;
    this.vy = -420 - Math.random() * 120;
    this.r = 11;
    this.life = CONFIG.CANDY_LIFE;
    this.maxLife = CONFIG.CANDY_LIFE;
    this.color = ['#ff5f7e', '#ffd166', '#6fe3c4', '#7aa2ff', '#c77dff'][Math.floor(Math.random() * 5)];
    this.rot = Math.random() * Math.PI;
    this.spin = (Math.random() - 0.5) * 7;
    this.dead = false;
  }

  update(dt) {
    this.vy += CONFIG.GRAVITY * 0.85 * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rot += this.spin * dt;

    if (this.y > CONFIG.GROUND_Y - 10) {
      this.y = CONFIG.GROUND_Y - 10;
      this.vy *= -0.42;
      this.vx *= 0.72;
      if (Math.abs(this.vy) < 45) this.vy = 0;
    }

    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }
}
