// 키보드 입력. P1 = A/D, P2 = Space.
const Input = {
  down: new Set(),
  pressed: new Set(),

  init() {
    window.addEventListener('keydown', (e) => {
      const c = e.code;
      if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
      if (!this.down.has(c)) this.pressed.add(c);
      this.down.add(c);
    });

    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.down.clear();
      this.pressed.clear();
    });
  },

  isDown(code) { return this.down.has(code); },
  wasPressed(code) { return this.pressed.has(code); },
  endFrame() { this.pressed.clear(); }
};
