/**
 * 개발/테스트용 키보드 입력.
 * 실제 체험(포즈) 모드에서는 사용할 수 없고, 타이틀/설정 화면에서만 전환된다.
 *
 * PLAYER 1: A (뛰기) / S (무릎 굽히기)
 * PLAYER 2: L (뛰기) / K (무릎 굽히기)
 */
export class KeyboardInput {
  constructor() {
    this.enabled = false;
    this.events = [];
    this.rise = [0, 0];
    this.crouch = [0, 0];
    this.down = {};

    this.onKey = this.onKey.bind(this);
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }

  enable() {
    this.enabled = true;
    this.events.length = 0;
  }

  disable() {
    this.enabled = false;
    this.down = {};
    this.rise = [0, 0];
    this.crouch = [0, 0];
  }

  onKey(e, isDown) {
    if (!this.enabled) return;
    const k = e.key.toLowerCase();
    const tracked = ['a', 'l', 's', 'k'];
    if (!tracked.includes(k)) return;
    e.preventDefault();
    this.down[k] = isDown;
    if (isDown && !e.repeat) {
      if (k === 'a') this.fire(0);
      if (k === 'l') this.fire(1);
    }
  }

  fire(i) {
    this.rise[i] = 1.3;
    this.events.push({ i, amplitude: 0.95, t: performance.now() / 1000 });
  }

  sample(dt) {
    const events = this.events.splice(0, this.events.length);
    for (let i = 0; i < 2; i++) {
      this.rise[i] = Math.max(0, this.rise[i] - dt * 3.8);
    }
    this.crouch[0] = this.down['s'] ? 1 : 0;
    this.crouch[1] = this.down['k'] ? 1 : 0;

    return {
      players: [
        { present: true, rise: this.rise[0], crouch: this.crouch[0], headOut: false },
        { present: true, rise: this.rise[1], crouch: this.crouch[1], headOut: false },
      ],
      events,
      bothPresent: true,
    };
  }
}
