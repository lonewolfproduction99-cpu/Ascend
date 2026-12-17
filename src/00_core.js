// ===== Ascend: core (namespace, data, utilities, viewport, input) =====
// Every file in src/ becomes one JavaScript event of the external events sheet "Systems"
// (tools/build_project.py), in file-name order. They share the gdjs.Ascend namespace.
// The physics (02_sim.js) uses no GDevelop API, so tools/sim/run.js can run it in Node.
const A = (gdjs.Ascend = gdjs.Ascend || {});

// ----- Game data: the project's global variables (editable in GDevelop: Project manager > Global variables) -----
A.loadData = function (runtimeScene) {
  const gv = runtimeScene.getGame().getVariables();
  const read = (name, def) => (gv.has(name) ? gv.get(name).toJSObject() : def);
  A.data = A.prepareData({
    balance: read('Balance', {}),
    launcher: read('Launcher', {}),
    pieces: read('Pieces', []),
    upgrades: read('Upgrades', []),
    sky: read('Sky', []),
    hints: read('Hints', {}),
    missions: read('Missions', {}),
    skins: read('Skins', {}),
  });
  return A.data;
};
// Lookups by id (shared with the Node tools, which pass the raw JSON tables).
A.prepareData = function (d) {
  d.piece = {};
  for (const p of d.pieces) d.piece[p.Id] = p;
  d.upgrade = {};
  for (const u of d.upgrades) d.upgrade[u.Id] = u;
  return d;
};

A.util = {
  clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp: (a, b, t) => a + (b - a) * t,
  rad: (deg) => (deg * Math.PI) / 180,
  // A direction from an angle in degrees measured from straight up, clockwise (positive leans right). World y is up.
  dir: (deg) => ({ x: Math.sin((deg * Math.PI) / 180), y: Math.cos((deg * Math.PI) / 180) }),
  rgb: (s) => String(s).split(';').map(Number),
  mix(c1, c2, t) {
    const a = A.util.rgb(c1);
    const b = A.util.rgb(c2);
    return a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(';');
  },
  // Deterministic pseudo-random number in [0, 1) from an integer (stars, clouds).
  hash(n) {
    n = (n * 1664525 + 1013904223) >>> 0;
    n ^= n >>> 15;
    n = Math.imul(n, 2246822519) >>> 0;
    n ^= n >>> 13;
    return (n >>> 0) / 4294967296;
  },
  // Hue 0-360, saturation and value 0-1 -> "r;g;b".
  hsv(h, s, v) {
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return f(5) + ';' + f(3) + ';' + f(1);
  },
  money: (v) => '$' + Math.round(v).toLocaleString('en-US'),
};

A.create = function (scene, name, layer, z) {
  const o = scene.createObject(name);
  if (!o) throw new Error('Ascend: missing object ' + name);
  o.setLayer(layer || '');
  if (z !== undefined) o.setZOrder(z);
  return o;
};

// ----- Viewport: always 1280 tall, the width follows the phone (portrait, 560-860 wide) -----
A.Viewport = {
  H: 1280,
  MIN_W: 560,
  MAX_W: 860,
  fit(game) {
    if (typeof window === 'undefined' || !window.innerHeight) return false;
    if (game.getAdaptGameResolutionAtRuntime()) game.setAdaptGameResolutionAtRuntime(false);
    const W = Math.round(A.util.clamp((this.H * window.innerWidth) / window.innerHeight, this.MIN_W, this.MAX_W));
    if (W === game.getGameResolutionWidth() && game.getGameResolutionHeight() === this.H) return false;
    game.setGameResolutionSize(W, this.H);
    return true;
  },
};

// ----- Touch / mouse input: taps and vertical drags, in screen (UI layer) coordinates -----
// GDevelop turns touches into mouse presses. Phones also send an imitation mouse click after a touch,
// so a mouse tap soon after a touch, or a repeat tap on the same spot, is dropped (filterGhost).
A.Input = {
  wasDown: false,
  poll(scene) {
    this.listen();
    const im = scene.getGame().getInputManager();
    const down = im.isMouseButtonPressed(0);
    const [x, y] = scene.getLayer('UI').convertCoords(im.getCursorX(), im.getCursorY(), 0);
    const B = (A.data && A.data.balance) || {};
    const out = { tap: null, drag: 0, dragging: false, down, x, y };
    if (down && !this.wasDown) {
      this.pressX = x;
      this.pressY = y;
      this.lastY = y;
      this.dragged = false;
      this.touch = im.getAllTouchIdentifiers().some((id) => id !== 1) || Date.now() - (this.domTouchAt || 0) < 120;
    }
    if (down && this.wasDown) {
      if (!this.dragged && Math.hypot(x - this.pressX, y - this.pressY) >= (B.DragStart || 14)) this.dragged = true;
      if (this.dragged) {
        out.drag = y - this.lastY;
        out.dragging = true;
      }
      this.lastY = y;
    }
    if (!down && this.wasDown && !this.dragged) out.tap = this.filterGhost([this.pressX, this.pressY], !!this.touch);
    if (!down && !this.wasDown && im.isMouseButtonReleased(0)) out.tap = this.filterGhost([x, y], false); // press and release in one frame
    if (out.tap) A.tapCount = (A.tapCount || 0) + 1; // lets the play-tests confirm a handled tap
    out.startX = this.pressX;
    out.startY = this.pressY;
    this.wasDown = down;
    return out;
  },
  filterGhost(tap, touch) {
    const now = Date.now();
    const B = (A.data && A.data.balance) || {};
    if (this.blockUntil && now < this.blockUntil) return null;
    if (!touch && this.lastTouchAt && now - this.lastTouchAt < (B.TouchMouseMs || 800)) return null;
    const l = this.lastTap;
    if (l && now - l.t < (B.GhostTapMs || 350) && Math.hypot(tap[0] - l.x, tap[1] - l.y) < 48) return null;
    if (touch) this.lastTouchAt = now;
    this.lastTap = { x: tap[0], y: tap[1], t: now };
    return tap;
  },
  sceneStarted() {
    this.blockUntil = Date.now() + 300;
    this.wasDown = false;
  },
  listen() {
    if (this.listening || typeof window === 'undefined' || !window.addEventListener) return;
    this.listening = true;
    const mark = () => {
      A.Input.domTouchAt = Date.now();
    };
    window.addEventListener('touchstart', mark, { capture: true, passive: true });
    window.addEventListener('touchend', mark, { capture: true, passive: true });
  },
};
