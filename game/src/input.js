// input.js — keyboard and mouse state for the cockpit.
// Keys are tracked as a live set; the flight model reads them every frame,
// so a held key keeps answering at any speed. Mouse drag steers as well:
// hold the left button and pull to bank and pitch, like a stick.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered: true only on the frame a key goes down
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.dragDX = 0; // accumulated horizontal drag while the button is held
    this.dragDY = 0;
    this.clicked = null; // {x, y} of the last click, consumed by the game each frame
    this._lastX = 0;
    this._lastY = 0;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        this.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
        this.pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
      if (this.mouseDown) {
        this.dragDX += e.movementX || 0;
        this.dragDY += e.movementY || 0;
      }
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouseDown = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      const rect = canvas.getBoundingClientRect();
      this.clicked = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    });
    window.addEventListener('mouseup', () => {
      this.mouseDown = false;
    });
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  // True once, on the frame the key was pressed.
  hit(...names) {
    return names.some((n) => this.pressed.has(n));
  }

  // Call at the end of each frame: edge triggers live for exactly one frame.
  endFrame() {
    this.pressed.clear();
    this.clicked = null;
    this.dragDX *= 0.82;
    this.dragDY *= 0.82;
  }
}
