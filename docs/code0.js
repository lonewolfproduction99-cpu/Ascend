gdjs.GameCode = {};
gdjs.GameCode.localVariables = [];
gdjs.GameCode.idToCallbackMap = new Map();
gdjs.GameCode.GDSkyPaintObjects1= [];
gdjs.GameCode.GDSkyPaintObjects2= [];
gdjs.GameCode.GDWorldPaintObjects1= [];
gdjs.GameCode.GDWorldPaintObjects2= [];
gdjs.GameCode.GDUiPaintObjects1= [];
gdjs.GameCode.GDUiPaintObjects2= [];
gdjs.GameCode.GDPieceObjects1= [];
gdjs.GameCode.GDPieceObjects2= [];
gdjs.GameCode.GDBallObjects1= [];
gdjs.GameCode.GDBallObjects2= [];
gdjs.GameCode.GDStarObjects1= [];
gdjs.GameCode.GDStarObjects2= [];
gdjs.GameCode.GDLauncherObjects1= [];
gdjs.GameCode.GDLauncherObjects2= [];
gdjs.GameCode.GDUiTextObjects1= [];
gdjs.GameCode.GDUiTextObjects2= [];


gdjs.GameCode.userFunc0x94bfb8 = function GDJSInlineCode(runtimeScene) {
"use strict";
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

};
gdjs.GameCode.userFunc0x94c148 = function GDJSInlineCode(runtimeScene) {
"use strict";
// ===== Ascend: save and economy =====
// A.Save.profile is the single source of truth for progress. It is kept in localStorage
// (key ascend.save, mirrored to ascend.save.bak) and written after every change.
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.SAVE_VERSION = 1;

A.Save = {
  KEY: 'ascend.save',
  profile: null,
  fresh() {
    const D = A.data;
    const own = {};
    const lv = {};
    for (const p of D.pieces) own[p.Id] = p.StartOwned || 0;
    for (const u of D.upgrades) lv[u.Id] = 0;
    return {
      v: A.SAVE_VERSION,
      money: D.balance.StartMoney || 0,
      best: 0, // best height, metres
      bestChain: 0,
      runs: 0,
      rows: D.balance.StartRows || 6, // tower floors you own (rows you can build in)
      own, // pieces bought, by id (placed ones included)
      lv, // upgrade levels, by id
      pieces: [], // the track: {t: piece id, c: column, r: row, o: rotation index}
      aim: 0, // launcher angle index (Launcher.Angles)
      trail: [], // the last run's path, x,y pairs in world units (drawn dotted while building)
      bonusCol: null, // the column of the gold bonus pad on the ground (moves after every run)
      starPos: [], // this run's stars: grid cells {c, r} (new ones after every run)
      starTotal: 0, // stars collected (from runs and missions): the currency for ball skins later
      missions: [], // active missions (06_missions.js)
      missionLevel: 0, // missions finished: targets and rewards grow with it
      skins: [], // ball skins and trails owned beyond the free ones: "ball:<id>", "trail:<id>" (07_skins.js)
      ball: 'classic', // the ball skin worn
      trail: 'classic', // the trail worn
    };
  },
  load() {
    let p = null;
    for (const key of [this.KEY, this.KEY + '.bak']) {
      try {
        const s = typeof localStorage !== 'undefined' && localStorage.getItem(key);
        if (s) p = JSON.parse(s);
      } catch (e) {
        p = null;
      }
      if (p && typeof p === 'object') break;
    }
    this.profile = this.upgrade(p);
    return this.profile;
  },
  // Fills in anything an older save lacks (new pieces, upgrades), so saves keep loading as the game grows.
  upgrade(p) {
    const f = this.fresh();
    const old = p && typeof p === 'object';
    const out = old ? Object.assign(f, p) : f;
    if (old) {
      out.own = Object.assign(this.fresh().own, p.own || {});
      out.lv = Object.assign(this.fresh().lv, p.lv || {});
      out.pieces = (Array.isArray(p.pieces) ? p.pieces : []).filter((x) => x && A.data.piece[x.t]);
      out.v = A.SAVE_VERSION;
    }
    // Things rolled between runs: a new save, or one from before they existed, gets them now.
    const B = A.data.balance;
    if (!(Number.isInteger(out.bonusCol) && out.bonusCol >= 0 && out.bonusCol < B.Cols)) out.bonusCol = A.Eco.rollBonus(null);
    if (!Array.isArray(out.starPos)) out.starPos = [];
    out.starPos = out.starPos.filter((s) => s && s.c >= 0 && s.c < B.Cols && s.r >= 0 && s.r < out.rows);
    if (!out.starPos.length) out.starPos = A.Eco.rollStars(out);
    A.Missions.fill(out);
    A.Skins.fix(out);
    return out;
  },
  write() {
    try {
      const s = JSON.stringify(this.profile);
      localStorage.setItem(this.KEY, s);
      localStorage.setItem(this.KEY + '.bak', s);
    } catch (e) {
      /* private mode or storage full: keep playing */
    }
  },
  reset() {
    this.profile = this.upgrade(null);
    this.write();
  },
};

// ----- Economy: prices, values, buying. Every function reads and changes A.Save.profile. -----
A.Eco = {
  get P() {
    return A.Save.profile;
  },
  placed(t) {
    return this.P.pieces.filter((p) => p.t === t).length;
  },
  available(t) {
    return (this.P.own[t] || 0) - this.placed(t);
  },
  piecePrice(t) {
    return Math.round(A.data.piece[t].Price * Math.pow(A.data.balance.PiecePriceGrowth, this.P.own[t] || 0));
  },
  upgradePrice(k) {
    return Math.round(A.data.upgrade[k].Price * Math.pow(A.data.balance.UpgradePriceGrowth, this.P.lv[k] || 0));
  },
  rowPrice() {
    const B = A.data.balance;
    return Math.round(B.RowPriceBase * Math.pow(B.RowPriceGrowth, this.P.rows - B.StartRows));
  },
  // An upgrade's value at a level (the current level by default).
  value(k, level) {
    const u = A.data.upgrade[k];
    return u.Base + u.PerLevel * (level === undefined ? this.P.lv[k] || 0 : level);
  },
  describe(k, level) {
    const u = A.data.upgrade[k];
    const v = this.value(k, level);
    return u.Format.replace('{v}', u.Decimals ? v.toFixed(u.Decimals) : String(Math.round(v)));
  },
  maxed(k) {
    return (this.P.lv[k] || 0) >= A.data.balance.MaxLevel;
  },
  spend(cost) {
    if (this.P.money < cost) return false;
    this.P.money -= cost;
    return true;
  },
  buyPiece(t) {
    if (!this.spend(this.piecePrice(t))) return false;
    this.P.own[t] = (this.P.own[t] || 0) + 1;
    A.Save.write();
    return true;
  },
  buyUpgrade(k) {
    if (this.maxed(k) || !this.spend(this.upgradePrice(k))) return false;
    this.P.lv[k] = (this.P.lv[k] || 0) + 1;
    A.Save.write();
    return true;
  },
  buyRow() {
    if (this.P.rows >= A.data.balance.MaxRows || !this.spend(this.rowPrice())) return false;
    this.P.rows++;
    A.Save.write();
    return true;
  },
  // A new column for the gold bonus pad, never the same one twice in a row. Random between runs only:
  // the pad stays put while you build and during the run, so the physics stays predictable.
  rollBonus(current) {
    const cols = A.data.balance.Cols;
    let c = Math.floor(Math.random() * cols);
    if (c === current) c = (c + 1 + Math.floor(Math.random() * (cols - 1))) % cols;
    return c;
  },
  // New star cells for the next run: StarCount different squares in the floors you own.
  rollStars(P) {
    const B = A.data.balance;
    const cells = [];
    for (let r = 0; r < P.rows; r++) for (let c = 0; c < B.Cols; c++) cells.push({ c, r });
    const out = [];
    for (let i = 0; i < B.StarCount && cells.length; i++) out.push(cells.splice(Math.floor(Math.random() * cells.length), 1)[0]);
    return out;
  },
  // Star cells -> world positions (the physics and the view use these).
  starWorld(P) {
    const B = A.data.balance;
    return (P.starPos || []).map((s) => ({ x: s.c * B.Cell + B.Cell / 2, y: B.Base + s.r * B.Cell + B.Cell / 2 }));
  },
  // The values the physics needs for one run (02_sim.js reads only these).
  runValues() {
    const v = {};
    for (const u of A.data.upgrades) v[u.Id] = this.value(u.Id);
    return v;
  },
  // Pays a finished run (a A.Sim result) and keeps its path for the build view.
  payRun(sim) {
    const P = this.P;
    const B = A.data.balance;
    const r = sim.result;
    const heightPay = Math.round(r.height * this.value('pay'));
    const record = P.runs > 0 && r.height > P.best + 0.05;
    const recordPay = record ? Math.round(heightPay * B.RecordBonus) : 0;
    const starPay = (r.stars || 0) * B.StarPay;
    const base = heightPay + r.chainPay + recordPay + starPay;
    const total = r.bonus ? Math.round(base * B.BonusPadMultiplier) : base;
    const bonusPay = total - base;
    P.money += total;
    P.bonusCol = this.rollBonus(P.bonusCol);
    P.starTotal = (P.starTotal || 0) + (r.stars || 0);
    P.starPos = this.rollStars(P);
    P.best = Math.max(P.best, r.height);
    P.bestChain = Math.max(P.bestChain, r.bestChain);
    P.runs++;
    const t = sim.trail;
    const step = Math.max(1, Math.ceil(t.length / 2 / 700)) * 2;
    P.trail = [];
    for (let i = 0; i + 1 < t.length; i += step) P.trail.push(t[i], t[i + 1]);
    const missions = A.Missions.onRun(P, r); // pays its own rewards (not doubled by the bonus pad)
    const unlocked = A.Skins.checkUnlocks(P); // milestone skins reached by this run
    A.Save.write();
    return { heightPay, recordPay, record, bonus: !!r.bonus, bonusPay, starPay, stars: r.stars || 0, missions, unlocked, total };
  },
};

};
gdjs.GameCode.userFunc0x951220 = function GDJSInlineCode(runtimeScene) {
"use strict";
// ===== Ascend: the run physics (deterministic, no GDevelop API) =====
// World units: the tower is Cols x Cell wide (7 x 50), y points UP, the ground is y = 0.
// The same track always gives the same flight: a fixed time step and no randomness.
// tools/sim/run.js runs this file in Node (balance checks, tests).
const A = (gdjs.Ascend = gdjs.Ascend || {});

// Where a piece sits, and its colliders, from its grid cell and rotation.
A.pieceGeo = function (D, p) {
  const B = D.balance;
  const C = B.Cell;
  const x = p.c * C + C / 2;
  const y = B.Base + p.r * C + C / 2;
  const def = D.piece[p.t];
  const a = def.Rotations[p.o % def.Rotations.length] || 0;
  const g = { x, y, t: p.t, p, a };
  if (p.t === 'ramp') {
    // a = the slope in degrees (positive rises to the right); the plank spans the cell.
    const cs = Math.cos(A.util.rad(a));
    const sn = Math.sin(A.util.rad(a));
    const L = (C / 2 - 3) / Math.max(Math.abs(cs), Math.abs(sn));
    g.seg = [x - cs * L, y - sn * L, x + cs * L, y + sn * L];
    g.len = 2 * L;
  } else if (p.t === 'pad') {
    // a = the tilt of the pad's launch direction from straight up.
    const n = A.util.dir(a);
    const tx = n.y;
    const ty = -n.x;
    const cx = x - n.x * 10;
    const cy = y - n.y * 10;
    g.n = n;
    g.seg = [cx - tx * 20, cy - ty * 20, cx + tx * 20, cy + ty * 20];
  } else g.d = A.util.dir(a);
  return g;
};

A.Sim = class {
  // pieces: the track; aim: index into Launcher.Angles; values: upgrade values by id (A.Eco.runValues());
  // bonusCol: the column of the gold bonus pad on the ground (null for none);
  // stars: [{x, y}] world positions of the stars to collect (they never change the flight).
  constructor(D, pieces, aim, values, bonusCol, stars) {
    this.D = D;
    this.B = D.balance;
    this.v = values;
    const L = D.launcher;
    const B = this.B;
    const d = A.util.dir(L.Angles[aim % L.Angles.length] || 0);
    this.R = B.BallRadius;
    this.bonusCol = bonusCol === undefined ? null : bonusCol;
    this.landX = null; // where the ball hit the ground
    this.stars = (stars || []).map((s) => ({ x: s.x, y: s.y, got: false }));
    this.starsGot = 0;
    this.pieceCount = pieces.length;
    this.dt = 1 / B.StepsPerSecond;
    this.x = L.X;
    this.y = L.Y + this.R + 4;
    this.vx = d.x * values.launch;
    this.vy = d.y * values.launch;
    this.t = 0;
    this.segs = [];
    this.bumpers = [];
    this.boosters = [];
    this.fans = [];
    this.cannons = [];
    this.geos = [];
    for (const p of pieces) {
      const g = A.pieceGeo(D, p);
      this.geos.push(g);
      if (g.seg) this.segs.push({ s: g.seg, g, e: g.t === 'ramp' ? B.RampBounce : B.PlateBounce });
      if (g.t === 'bumper') this.bumpers.push(g);
      if (g.t === 'booster') this.boosters.push(g);
      if (g.t === 'fan') {
        g.fuel = g.max = values.fan;
        this.fans.push(g);
      }
      if (g.t === 'cannon') this.cannons.push(g);
    }
    this.used = new Set(); // pieces that have fired (each fires once per run)
    this.chain = 0;
    this.lastFire = -99;
    this.chainPay = 0;
    this.fired = 0;
    this.bestChain = 0;
    this.maxY = this.y;
    this.still = 0; // seconds spent sitting still on something
    this.contactT = -1; // when the ball last touched a piece
    this.hold = null; // {g, k}: inside a cannon
    this.trail = [];
    this.trailT = 0;
    this.events = []; // {t, x, y, text, chain}: pop-ups for the view
    this.done = false;
    this.result = null;
  }
  height(y) {
    return Math.max(0, (y === undefined ? this.y : y) - this.R) / this.B.Cell;
  }
  // Did the ball land on the gold bonus pad?
  onBonus() {
    return this.landX !== null && this.bonusCol !== null && Math.floor(this.landX / this.B.Cell) === this.bonusCol;
  }
  chainActive() {
    return this.chain > 1 && this.t - this.lastFire < this.B.ChainWindow;
  }
  fire(g) {
    this.used.add(g.p);
    this.chain = this.t - this.lastFire < this.B.ChainWindow ? this.chain + 1 : 1;
    this.lastFire = this.t;
    const pay = this.chain * this.v.chain;
    this.chainPay += pay;
    this.fired++;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.events.push({ t: this.t, x: g.x, y: g.y + 22, chain: this.chain, text: (this.chain > 1 ? 'Chain x' + this.chain + '  ' : '') + '+$' + pay, type: g.t });
  }
  hitSegment(o) {
    const R = this.R;
    const [ax, ay, bx, by] = o.s;
    const ex = bx - ax;
    const ey = by - ay;
    const u = A.util.clamp(((this.x - ax) * ex + (this.y - ay) * ey) / (ex * ex + ey * ey), 0, 1);
    const px = ax + ex * u;
    const py = ay + ey * u;
    const dx = this.x - px;
    const dy = this.y - py;
    const d = Math.hypot(dx, dy);
    if (d >= R || d < 1e-6) return;
    this.contactT = this.t;
    const nx = dx / d;
    const ny = dy / d;
    this.x = px + nx * R;
    this.y = py + ny * R;
    const g = o.g;
    if (g.t === 'pad' && !this.used.has(g.p) && nx * g.n.x + ny * g.n.y > 0.3) {
      // Landed on top of a fresh pad: launch along its direction, keeping half the sideways speed.
      const tx = g.n.y;
      const ty = -g.n.x;
      const vt = (this.vx * tx + this.vy * ty) * 0.5;
      this.vx = g.n.x * this.v.pad + tx * vt;
      this.vy = g.n.y * this.v.pad + ty * vt;
      this.fire(g);
      return;
    }
    const vn = this.vx * nx + this.vy * ny;
    if (vn < 0) {
      this.vx -= (1 + o.e) * vn * nx;
      this.vy -= (1 + o.e) * vn * ny;
      const tx = -ny;
      const ty = nx;
      const vt = this.vx * tx + this.vy * ty;
      this.vx -= tx * vt * 0.01;
      this.vy -= ty * vt * 0.01;
    }
  }
  hitBumper(g) {
    const dx = this.x - g.x;
    const dy = this.y - g.y;
    const d = Math.hypot(dx, dy);
    const m = this.R + 13;
    if (d >= m || d < 1e-6) return;
    this.contactT = this.t;
    const nx = dx / d;
    const ny = dy / d;
    this.x = g.x + nx * m;
    this.y = g.y + ny * m;
    const vn = this.vx * nx + this.vy * ny;
    if (!this.used.has(g.p)) {
      // Fresh bumper: bounce off, pushed outward, at least at bumper speed.
      let vx = this.vx;
      let vy = this.vy;
      if (vn < 0) {
        vx -= 2 * vn * nx;
        vy -= 2 * vn * ny;
      }
      const sp = Math.max(Math.hypot(vx, vy), this.v.bumper);
      const q = Math.hypot(vx, vy) || 1;
      vx = vx / q + nx * 0.6;
      vy = vy / q + ny * 0.6;
      const k = Math.hypot(vx, vy);
      this.vx = (vx / k) * sp;
      this.vy = (vy / k) * sp;
      this.fire(g);
    } else if (vn < 0) {
      this.vx -= 1.5 * vn * nx;
      this.vy -= 1.5 * vn * ny;
    }
  }
  step() {
    if (this.done) return;
    const B = this.B;
    const dt = this.dt;
    const R = this.R;
    this.t += dt;
    if (this.hold) {
      const h = this.hold;
      h.k -= dt;
      this.x = h.g.x;
      this.y = h.g.y;
      if (h.k <= 0) {
        this.vx = h.g.d.x * this.v.cannon;
        this.vy = h.g.d.y * this.v.cannon;
        this.x += h.g.d.x * 20;
        this.y += h.g.d.y * 20;
        this.hold = null;
      }
      this.track();
      return;
    }
    this.vy -= B.Gravity * dt;
    const C = B.Cell;
    for (const f of this.fans) {
      if (f.fuel <= 0) continue;
      const dx = this.x - f.x;
      const dy = this.y - f.y;
      const along = dx * f.d.x + dy * f.d.y;
      const across = Math.abs(dx * f.d.y - dy * f.d.x);
      if (along > -C / 2 && along < C * B.FanRange && across < C * 0.45) {
        if (!this.used.has(f.p)) this.fire(f);
        this.vx += f.d.x * B.FanForce * dt;
        this.vy += f.d.y * B.FanForce * dt;
        f.fuel -= dt;
      }
    }
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > B.MaxSpeed) {
      this.vx *= B.MaxSpeed / sp;
      this.vy *= B.MaxSpeed / sp;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const W = B.Cols * C;
    if (this.x < R) {
      this.x = R;
      if (this.vx < 0) this.vx *= -B.WallBounce;
    }
    if (this.x > W - R) {
      this.x = W - R;
      if (this.vx > 0) this.vx *= -B.WallBounce;
    }
    if (this.y < R && this.t > 0.3) {
      this.y = R;
      this.landX = this.x;
      if (this.onBonus()) this.events.push({ t: this.t, x: this.x, y: 40, chain: 0, text: 'x' + B.BonusPadMultiplier + ' BONUS!', type: 'bonus' });
      this.finish('Hit the ground');
      return;
    }
    for (const o of this.segs) this.hitSegment(o);
    for (const g of this.bumpers) this.hitBumper(g);
    for (const g of this.boosters) {
      if (!this.used.has(g.p) && Math.hypot(this.x - g.x, this.y - g.y) < 18) {
        this.vx += g.d.x * this.v.booster;
        this.vy += g.d.y * this.v.booster;
        this.fire(g);
      }
    }
    for (const g of this.cannons) {
      if (!this.used.has(g.p) && Math.hypot(this.x - g.x, this.y - g.y) < 16) {
        this.fire(g);
        this.hold = { g, k: B.CannonHold };
        this.vx = this.vy = 0;
        break;
      }
    }
    this.track();
  }
  track() {
    const B = this.B;
    for (const s of this.stars) {
      if (!s.got && Math.hypot(this.x - s.x, this.y - s.y) < this.R + B.StarRadius) {
        s.got = true;
        this.starsGot++;
        this.events.push({ t: this.t, x: s.x, y: s.y + 20, chain: 0, text: '+$' + B.StarPay, type: 'star' });
      }
    }
    if (this.y > this.maxY) this.maxY = this.y;
    this.trailT += this.dt;
    if (this.trailT >= 1 / 30) {
      this.trailT = 0;
      if (this.trail.length < 6000) this.trail.push(Math.round(this.x), Math.round(this.y));
    }
    // A run ends only on the ground (step()), or when the ball sits still ON something (a pad, ramp or bumper)
    // for RestTime. Slow in mid-air (the top of a throw, hovering in a fan beam) never ends it.
    // MaxRunTime is only a safety net for a ball that could never stop.
    const touching = this.t - this.contactT < 0.05;
    this.still = !this.hold && touching && Math.hypot(this.vx, this.vy) < 20 ? this.still + this.dt : 0;
    if (this.still > B.RestTime) this.finish('Came to rest');
    else if (this.t > B.MaxRunTime) this.finish('Time up');
  }
  finish(reason) {
    if (this.done) return;
    this.done = true;
    this.result = { reason, height: this.height(this.maxY), chainPay: this.chainPay, fired: this.fired, bestChain: this.bestChain, time: this.t,
      landX: this.landX, bonus: this.onBonus(), stars: this.starsGot, pieces: this.pieceCount };
  }
  // Advances by real time (seconds); returns the number of steps taken.
  advance(seconds) {
    this.acc = (this.acc || 0) + seconds;
    let n = 0;
    while (this.acc >= this.dt && !this.done && n < 5000) {
      this.step();
      this.acc -= this.dt;
      n++;
    }
    return n;
  }
  // Runs to the end at once (Skip, tests, balance tools).
  runToEnd() {
    const max = Math.ceil((this.B.MaxRunTime + 5) / this.dt);
    for (let i = 0; i < max && !this.done; i++) this.step();
    if (!this.done) this.finish('Time up');
    return this.result;
  }
};

};
gdjs.GameCode.userFunc0x8bc130 = function GDJSInlineCode(runtimeScene) {
"use strict";
// ===== Ascend: the world view (sky, tower, pieces, ball) =====
// Scene units are world units x K (K = 2): a 50-unit cell is 100 px, so sprites are drawn at 2x.
// Scene y points down, world y points up: scene y = -world y x K.
// The layer "" camera is zoomed so the tower fills the screen width; this.game.cam is the world
// height shown at the bottom of the view (just above the tray).
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Layout = {
  TOP: 112, // top bar height (screen px)
  TRAY: 340, // bottom tray height
};

// A thin wrapper over GDevelop's shape painter (PrimitiveDrawing::Drawer) with colours as "r;g;b".
A.Paint = class {
  constructor(o) {
    this.o = o;
    o.setOutlineSize(0);
  }
  rect(x1, y1, x2, y2, color, alpha) {
    const o = this.o;
    o.setOutlineSize(0);
    o.setFillColor(color);
    o.setFillOpacity(alpha === undefined ? 255 : alpha);
    o.drawRectangle(x1, y1, x2, y2);
  }
  round(x1, y1, x2, y2, r, color, alpha, line, lineW) {
    const o = this.o;
    o.setOutlineSize(line ? lineW || 3 : 0);
    if (line) {
      o.setOutlineColor(line);
      o.setOutlineOpacity(255);
    }
    o.setFillColor(color);
    o.setFillOpacity(alpha === undefined ? 255 : alpha);
    o.drawRoundedRectangle(x1, y1, x2, y2, r);
    o.setOutlineSize(0);
  }
  circle(x, y, r, color, alpha) {
    const o = this.o;
    o.setOutlineSize(0);
    o.setFillColor(color);
    o.setFillOpacity(alpha === undefined ? 255 : alpha);
    o.drawCircle(x, y, r);
  }
  ellipse(x, y, w, h, color, alpha) {
    const o = this.o;
    o.setOutlineSize(0);
    o.setFillColor(color);
    o.setFillOpacity(alpha === undefined ? 255 : alpha);
    o.drawEllipse(x, y, w, h);
  }
  ring(x, y, r, color, alpha, width) {
    const o = this.o;
    o.setOutlineSize(width || 2);
    o.setOutlineColor(color);
    o.setOutlineOpacity(alpha === undefined ? 255 : alpha);
    o.setFillOpacity(0);
    o.drawCircle(x, y, r);
    o.setOutlineSize(0);
  }
  line(x1, y1, x2, y2, w, color, alpha) {
    const o = this.o;
    o.setOutlineColor(color);
    o.setOutlineOpacity(alpha === undefined ? 255 : alpha);
    o.drawLineV2(x1, y1, x2, y2, w);
  }
  poly(pts, color, alpha) {
    const o = this.o;
    o.setOutlineSize(0);
    o.setFillColor(color);
    o.setFillOpacity(alpha === undefined ? 255 : alpha);
    o.beginFillPath(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) o.drawPathLineTo(pts[i], pts[i + 1]);
    o.closePath();
    o.endFillPath();
  }
};

A.View = class {
  constructor(scene, game) {
    this.scene = scene;
    this.game = game;
    this.K = 2;
    this.sky = new A.Paint(A.create(scene, 'SkyPaint', 'Sky', 0));
    this.world = new A.Paint(A.create(scene, 'WorldPaint', '', 1));
    this.pieceSprites = [];
    this.starSprites = [];
    this.spin = 0;
    this.ball = A.create(scene, 'Ball', '', 40);
    this.launcherBase = A.create(scene, 'Launcher', '', 30);
    this.launcherBase.setAnimationName('base');
    this.launcherBarrel = A.create(scene, 'Launcher', '', 29);
    this.launcherBarrel.setAnimationName('barrel');
  }
  // Screen metrics: px per world unit, the view's bottom edge on screen.
  metrics() {
    const g = this.scene.getGame();
    const W = g.getGameResolutionWidth();
    const H = g.getGameResolutionHeight();
    const B = A.data.balance;
    const ww = B.Cols * B.Cell;
    const ppu = W / ww;
    return { W, H, ww, ppu, bottom: H - A.Layout.TRAY, top: A.Layout.TOP };
  }
  toScreen(x, y) {
    const m = this.metrics();
    return [x * m.ppu, m.bottom - (y - this.game.cam) * m.ppu];
  }
  toWorld(sx, sy) {
    const m = this.metrics();
    return [sx / m.ppu, this.game.cam + (m.bottom - sy) / m.ppu];
  }
  // World heights visible on screen (bottom of the view to the top of the screen).
  visible() {
    const m = this.metrics();
    return [this.game.cam - A.Layout.TRAY / m.ppu, this.game.cam + m.bottom / m.ppu];
  }
  applyCamera() {
    const m = this.metrics();
    const K = this.K;
    const layer = this.scene.getLayer('');
    layer.setCameraZoom(m.ppu / K);
    layer.setCameraX((m.ww * K) / 2);
    const centreY = this.game.cam + (m.bottom - m.H / 2) / m.ppu;
    layer.setCameraY(-centreY * K);
  }
  skyColor(m) {
    const S = A.data.sky;
    if (!S.length) return '120;180;240';
    m = Math.max(0, m);
    for (let i = 1; i < S.length; i++) {
      const [a, ca] = S[i - 1];
      const [b, cb] = S[i];
      if (m <= b) return A.util.mix(ca, cb, (m - a) / (b - a));
    }
    return S[S.length - 1][1];
  }
  render() {
    const g = this.game;
    const m = this.metrics();
    const B = A.data.balance;
    const C = B.Cell;
    const K = this.K;
    this.applyCamera();
    // ---- sky: horizontal bands coloured by the height they show
    const bands = 32;
    for (let i = 0; i < bands; i++) {
      const y1 = (m.H * i) / bands;
      const y2 = (m.H * (i + 1)) / bands + 1;
      const wy = this.toWorld(0, (y1 + y2) / 2)[1];
      this.sky.rect(0, y1, m.W, y2, this.skyColor(wy / C));
    }
    const w = this.world;
    const X = (x) => x * K;
    const Y = (y) => -y * K;
    const [lo, hi] = this.visible();
    const ww = m.ww;
    // ---- stars (high up) and clouds (low down), fixed per 200-unit chunk
    for (let ch = Math.floor(lo / 200); ch <= Math.ceil(hi / 200); ch++) {
      const h = (ch * 200) / C;
      const r = A.util.hash;
      if (h > 45) {
        const a = Math.round(A.util.clamp((h - 45) / 60, 0, 0.9) * 255);
        for (let i = 0; i < 8; i++) {
          const sx = r(ch * 31 + i) * ww;
          const sy = ch * 200 + r(ch * 17 + i * 7) * 200;
          w.rect(X(sx), Y(sy), X(sx) + 3, Y(sy) + 3, '255;255;255', a);
        }
      }
      if (h > 3 && h < 60 && r(ch * 91) > 0.35) {
        const cx = r(ch * 13) * ww;
        const cy = ch * 200 + r(ch * 5) * 200;
        const a = Math.round(90 * A.util.clamp((60 - h) / 25, 0, 1));
        for (let i = 0; i < 3; i++) w.ellipse(X(cx + i * 18 - 18), Y(cy + (i === 1 ? 6 : 0)), 88, 44, '255;255;255', a);
      }
    }
    // ---- ground and tower walls
    w.rect(X(0), Y(0), X(ww), Y(-300), '61;139;58');
    w.rect(X(0), Y(0) - 12, X(ww), Y(0), '92;184;92');
    w.rect(X(0) - 10, Y(hi + 10), X(0) + 8, Y(0), '75;81;112');
    w.rect(X(ww) - 8, Y(hi + 10), X(ww) + 10, Y(0), '75;81;112');
    const sim = g.mode === 'run' || g.mode === 'result' ? g.sim : null; // the run being shown, if any
    // ---- the gold bonus pad on the ground (flashes when the ball lands on it)
    const bc = sim ? sim.bonusCol : A.Save.profile.bonusCol;
    if (bc !== null && bc !== undefined) {
      const hit = sim && sim.result && sim.result.bonus;
      const flash = hit && Math.floor(sim.t * 8) % 2 === 0;
      w.rect(X(bc * C + 3), Y(0) - 16, X((bc + 1) * C - 3), Y(0) + 2, flash ? '255;255;255' : '255;207;51');
      w.rect(X(bc * C + 3), Y(0) - 16, X((bc + 1) * C - 3), Y(0) - 12, '255;240;170');
      w.rect(X(bc * C + 3), Y(0) - 2, X((bc + 1) * C - 3), Y(0) + 2, '170;120;20');
    }
    // ---- height ticks every 5 m, and the best height
    for (let h = Math.max(5, Math.floor(lo / C / 5) * 5); h * C < hi; h += 5) w.rect(X(0), Y(h * C + B.BallRadius) - 2, X(12), Y(h * C + B.BallRadius) + 2, '255;255;255', 110);
    const P = A.Save.profile;
    if (P.best > 0) {
      const by = Y(P.best * C + B.BallRadius);
      for (let x = 0; x < ww; x += 14) w.rect(X(x), by - 2, X(Math.min(ww, x + 8)), by + 2, '255;207;51');
    }
    const top = B.Base + P.rows * C;
    const building = g.mode !== 'run';
    if (building) {
      // owned rows: the grid you build in
      for (let c = 0; c <= B.Cols; c++) w.line(X(c * C), Y(B.Base), X(c * C), Y(top), 2, '255;255;255', 40);
      for (let r = 0; r <= P.rows; r++) w.line(X(0), Y(B.Base + r * C), X(ww), Y(B.Base + r * C), 2, '255;255;255', 40);
      // the next floor, for sale
      w.rect(X(0), Y(top + C), X(ww), Y(top), '11;14;32', 110);
      for (let x = -C; x < ww; x += 18) {
        // diagonal hatching, clipped to the tower
        let x1 = x;
        let y1 = top;
        let x2 = x + C;
        let y2 = top + C;
        if (x1 < 0) {
          y1 -= x1;
          x1 = 0;
        }
        if (x2 > ww) {
          y2 -= x2 - ww;
          x2 = ww;
        }
        w.line(X(x1), Y(y1), X(x2), Y(y2), 6, '255;255;255', 22);
      }
      // the last run, dotted
      const t = P.trail;
      for (let i = 2; i + 1 < t.length; i += 4) w.line(X(t[i - 2]), Y(t[i - 1]), X(t[i]), Y(t[i + 1]), 3, '255;255;255', 170);
    }
    // ---- fan beams
    const fans = sim ? sim.fans : S_fans(P);
    for (const f of fans) {
      const left = f.max ? Math.max(0, f.fuel / f.max) : 1;
      if (left <= 0) continue;
      const d = f.d;
      const nx = d.y;
      const ny = -d.x;
      const hw = C * 0.45;
      const L = C * B.FanRange;
      const pts = [f.x - nx * hw, f.y - ny * hw, f.x + nx * hw, f.y + ny * hw, f.x + nx * hw + d.x * L, f.y + ny * hw + d.y * L, f.x - nx * hw + d.x * L, f.y - ny * hw + d.y * L];
      w.poly(pts.map((v, i) => (i % 2 ? Y(v) : X(v))), '60;195;255', Math.round(46 * left));
    }
    // ---- the ball's recent path
    if (sim && g.mode === 'run') {
      // The worn trail (07_skins.js), from the last ~1.3 s of the path to the ball.
      const t = sim.trail;
      const pts = [];
      for (let i = Math.max(0, t.length - 80); i + 1 < t.length; i += 2) pts.push(X(t[i]), Y(t[i + 1]));
      pts.push(X(sim.x), Y(sim.y));
      A.Trails.draw(w, A.Save.profile.trail, pts, 2, sim.t);
    }
    // ---- sprites
    this.syncPieces(sim);
    this.syncStars(sim);
    const L = A.data.launcher;
    this.launcherBase.setPosition(X(L.X), Y(0));
    this.launcherBarrel.setPosition(X(L.X), Y(L.Y));
    this.launcherBarrel.setAngle(L.Angles[P.aim % L.Angles.length] || 0);
    if (sim) {
      this.ball.hide(false);
      const skin = A.Save.profile.ball;
      if (this.ball.getAnimationName() !== skin) this.ball.setAnimationName(skin);
      // Roll: turn by the distance moved (a look only, so patterned skins show they spin).
      if (this.lastSim !== sim) {
        this.lastSim = sim;
        this.lastX = sim.x;
        this.ballAngle = 0;
      }
      this.ballAngle = (this.ballAngle + ((sim.x - this.lastX) / A.data.balance.BallRadius) * 57.3) % 360;
      this.lastX = sim.x;
      this.ball.setAngle(this.ballAngle);
      this.ball.setPosition(X(sim.x), Y(sim.y));
    } else this.ball.hide(true);
  }
  syncPieces(sim) {
    const P = A.Save.profile;
    const geos = sim ? sim.geos : P.pieces.map((p) => A.pieceGeo(A.data, p));
    const K = this.K;
    for (let i = 0; i < geos.length; i++) {
      let o = this.pieceSprites[i];
      if (!o) o = this.pieceSprites[i] = A.create(this.scene, 'Piece', '', 20);
      const g = geos[i];
      o.hide(false);
      if (o.getAnimationName() !== g.t) o.setAnimationName(g.t);
      o.setPosition(g.x * K, -g.y * K);
      if (g.t === 'ramp') {
        o.setAngle(-g.a);
        o.setScaleX((g.len * K) / 128);
      } else {
        o.setAngle(g.a);
        o.setScaleX(1);
      }
      const spent = sim && (g.t === 'fan' ? g.fuel <= 0 : sim.used.has(g.p));
      o.setColor(spent ? '110;112;130' : '255;255;255');
      o.setOpacity(spent ? 170 : 255);
    }
    for (let i = geos.length; i < this.pieceSprites.length; i++) this.pieceSprites[i].hide(true);
  }
  // Stars: this run's (collected ones hidden) or, while building, the next run's. The slow spin is only a look.
  syncStars(sim) {
    const K = this.K;
    const list = sim ? sim.stars : A.Eco.starWorld(A.Save.profile);
    this.spin = (this.spin + 1.2) % 360;
    for (let i = 0; i < list.length; i++) {
      let o = this.starSprites[i];
      if (!o) o = this.starSprites[i] = A.create(this.scene, 'Star', '', 25);
      const s = list[i];
      o.hide(!!s.got);
      o.setPosition(s.x * K, -s.y * K);
      o.setAngle(Math.sin(A.util.rad(this.spin)) * 14);
    }
    for (let i = list.length; i < this.starSprites.length; i++) this.starSprites[i].hide(true);
  }
  // Labels on the world (drawn by the UI so they stay sharp): height marks, best, the floor for sale, pop-ups.
  labels(ui) {
    const g = this.game;
    const B = A.data.balance;
    const C = B.Cell;
    const P = A.Save.profile;
    const m = this.metrics();
    const [lo, hi] = this.visible();
    const inView = (sy) => sy > m.top + 16 && sy < m.bottom - 6;
    for (let h = Math.max(5, Math.floor(lo / C / 5) * 5); h * C < hi; h += 5) {
      const [sx, sy] = this.toScreen(14, h * C + B.BallRadius);
      if (inView(sy)) ui.text(h + ' m', sx + 6, sy, 22, '255;255;255', 'left', 0, { alpha: 180 });
    }
    if (P.best > 0) {
      const [, sy] = this.toScreen(0, P.best * C + B.BallRadius);
      if (inView(sy - 18)) ui.text('Best ' + P.best.toFixed(1) + ' m', m.W - 14, sy - 18, 22, '255;207;51', 'right');
    }
    const bc = g.sim && g.mode !== 'build' && g.mode !== 'shop' ? g.sim.bonusCol : P.bonusCol;
    if (bc !== null && bc !== undefined) {
      const [sx, sy] = this.toScreen((bc + 0.5) * C, 22);
      if (sy > m.top + 16 && sy < m.H) ui.text('x' + B.BonusPadMultiplier, sx, sy, 28, '255;207;51', 'center', 0, { outline: true });
    }
    if (g.mode === 'build' || g.mode === 'shop') {
      const [, sy] = this.toScreen(0, B.Base + (P.rows + 0.5) * C);
      const price = A.Eco.rowPrice();
      if (inView(sy)) ui.text(P.rows >= B.MaxRows ? 'Top floor' : 'Tap to build floor ' + (P.rows + 1) + ' · ' + A.util.money(price), m.W / 2, sy, 26, P.money >= price ? '255;207;51' : '230;232;245', 'center');
    }
    if (g.mode === 'run' && g.sim) {
      const s = g.sim;
      for (const e of s.events) {
        const age = s.t - e.t;
        if (age > 1.4) continue;
        const [sx, sy] = this.toScreen(e.x, e.y + age * 30);
        if (inView(sy)) ui.text(e.text, sx, sy, 28, '255;207;51', 'center', 0, { alpha: Math.round(255 * (1 - age / 1.4)), outline: true });
      }
    }
  }
};

// Fans on the track while building (full fuel).
function S_fans(P) {
  return P.pieces.filter((p) => p.t === 'fan').map((p) => A.pieceGeo(A.data, p));
}

};
gdjs.GameCode.userFunc0x8bc2c0 = function GDJSInlineCode(runtimeScene) {
"use strict";
// ===== Ascend: interface drawing (immediate mode) =====
// Every frame the game redraws its interface: panels and buttons with shape painters, labels with a
// pool of UiText objects. Buttons register tap areas (tags such as "launch" or "buy:pad"); a tap is
// matched against the areas drawn in the previous frame, which is what the player saw.
// Two levels: the base (top bar, tray) and the "top" level for sheets (shop, results), which
// covers the base and takes every tap while it is open.
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Theme = {
  ink: '243;245;255',
  muted: '169;176;214',
  accent: '255;207;51',
  go: '255;90;54',
  panel: '32;38;74',
  panelDark: '14;18;38',
  button: '46;54;102',
  buttonOn: '74;86;166',
  dark: '27;27;27',
};

A.UI = class {
  constructor(scene) {
    this.scene = scene;
    this.base = new A.Paint(A.create(scene, 'UiPaint', 'UI', 10));
    this.over = new A.Paint(A.create(scene, 'UiPaint', 'UI', 30));
    this.texts = [];
    this.ti = 0;
    this.sprites = {}; // pools of sprites shown on the interface, by object name: {list, i}
    this.hits = [];
    this.next = [];
    this.top = false;
    this.pointer = null;
  }
  get W() {
    return this.scene.getGame().getGameResolutionWidth();
  }
  get H() {
    return this.scene.getGame().getGameResolutionHeight();
  }
  begin() {
    this.base.o.clear();
    this.over.o.clear();
    this.ti = 0;
    for (const k in this.sprites) this.sprites[k].i = 0;
    this.next = [];
    this.top = false;
  }
  end() {
    for (let i = this.ti; i < this.texts.length; i++) this.texts[i].hide(true);
    for (const k in this.sprites) {
      const p = this.sprites[k];
      for (let i = p.i; i < p.list.length; i++) p.list[i].hide(true);
    }
    this.hits = this.next;
  }
  // Draw on the sheet level from here on (until the frame ends).
  sheet() {
    this.top = true;
    this.next.push({ tag: null, x: 0, y: 0, w: this.W, h: this.H, blocker: true, top: true });
  }
  get paint() {
    return this.top ? this.over : this.base;
  }
  rect(x, y, w, h, color, alpha) {
    this.paint.rect(x, y, x + w, y + h, color, alpha);
  }
  round(x, y, w, h, r, color, alpha, line, lineW) {
    this.paint.round(x, y, x + w, y + h, r, color, alpha, line, lineW);
  }
  // A sprite on the interface (an animation of a scene object), centred at x, y.
  sprite(name, anim, x, y, scale, angle) {
    const p = this.sprites[name] || (this.sprites[name] = { list: [], i: 0 });
    let o = p.list[p.i];
    if (!o) o = p.list[p.i] = A.create(this.scene, name, 'UI', 25);
    p.i++;
    o.hide(false);
    o.setZOrder(this.top ? 45 : 25);
    if (o.getAnimationName() !== anim) o.setAnimationName(anim);
    o.setScale(scale || 1);
    o.setAngle(angle || 0);
    o.setPosition(x, y);
    return o;
  }
  // A five-pointed star icon (the font has no star character).
  star(cx, cy, r, color) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    this.paint.poly(pts, color || A.Theme.accent);
  }
  // A label. y is its vertical middle; align is left / center / right around x. maxW shrinks the size to fit.
  text(str, x, y, size, color, align, maxW, opts) {
    opts = opts || {};
    str = String(str);
    let o = this.texts[this.ti];
    if (!o) {
      o = A.create(this.scene, 'UiText', 'UI', 20);
      this.texts.push(o);
    }
    this.ti++;
    o.hide(false);
    o.setZOrder(this.top ? 40 : 20);
    const key = str + '|' + size + '|' + (maxW || 0) + '|' + !!opts.outline;
    if (o._key !== key) {
      o._key = key;
      o.setText(str);
      o.setOutlineEnabled(!!opts.outline);
      if (opts.outline) {
        o.setOutlineColor('20;16;30');
        o.setOutlineThickness(Math.max(3, Math.round(size / 7)));
      }
      let s = size;
      o.setCharacterSize(s);
      while (maxW && s > 12 && o.getWidth() > maxW) o.setCharacterSize(--s);
    }
    o.setColor(color || A.Theme.ink);
    o.setOpacity(opts.alpha === undefined ? 255 : opts.alpha);
    const w = o.getWidth();
    o.setX(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
    o.setY(y - o.getHeight() / 2);
    return o;
  }
  pressed(x, y, w, h) {
    const p = this.pointer;
    return p && p.down && !p.dragging && p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
  }
  // A button: a rounded box with a label (and an optional second line), registered for taps.
  button(tag, x, y, w, h, label, opts) {
    opts = opts || {};
    const T = A.Theme;
    let color = opts.color || T.button;
    if (opts.disabled) color = '58;62;88';
    else if (this.pressed(x, y, w, h)) color = A.util.mix(color, '0;0;0', 0.25);
    this.round(x, y, w, h, opts.radius || 18, color, 255, opts.line, opts.lineW);
    const tc = opts.disabled ? '140;144;170' : opts.textColor || T.ink;
    const size = opts.size || 30;
    if (opts.sub) {
      this.text(label, x + w / 2, y + h / 2 - size * 0.45, size, tc, 'center', w - 16);
      this.text(opts.sub, x + w / 2, y + h / 2 + size * 0.6, Math.round(size * 0.7), tc, 'center', w - 16, { alpha: 220 });
    } else this.text(label, x + w / 2, y + h / 2, size, tc, 'center', w - 16);
    this.next.push({ tag, x, y, w, h, disabled: !!opts.disabled, top: this.top });
  }
  // What a tap at (x, y) hits: {tag} for a button, {blocked} when a sheet is open, or {} for the world.
  // A tap area with no drawing of its own (cards draw themselves).
  area(tag, x, y, w, h) {
    this.next.push({ tag, x, y, w, h, disabled: false, top: this.top });
  }
  hitTest(x, y) {
    const hasTop = this.hits.some((h) => h.top);
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (hasTop && !h.top) continue;
      if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;
      if (h.blocker) return { blocked: true };
      if (h.disabled) return { blocked: true, tag: null };
      return { tag: h.tag };
    }
    return hasTop ? { blocked: true } : {};
  }
  // For the play-tests: the area of a button drawn in the last frame.
  findHit(tag) {
    const h = this.hits.find((x) => x.tag === tag);
    return h ? { x: h.x, y: h.y, w: h.w, h: h.h, disabled: h.disabled } : null;
  }
};

};
gdjs.GameCode.userFunc0x8bc488 = function GDJSInlineCode(runtimeScene) {
"use strict";
// ===== Ascend: the game (build, run, results, shop) =====
// One scene ("Game"). Modes:
//   build  - place, turn and remove pieces in the floors you own; scroll the tower by dragging
//   run    - watch: the ball launches and the track does the rest (A.Sim)
//   result - the run's earnings
//   shop   - pieces, upgrades, floors (over the build view)
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Game = class {
  constructor(scene) {
    A.game = this;
    this.scene = scene;
    A.loadData(scene);
    A.Save.load();
    A.Viewport.fit(scene.getGame());
    A.Input.sceneStarted();
    this.view = new A.View(scene, this);
    this.ui = new A.UI(scene);
    this.mode = 'build';
    this.sel = null;
    this.speed = 1;
    this.cam = -40;
    this.sim = null;
    this.pay = null;
    this.msg = null; // a short message over the tray: {text, until}
    this.shopScroll = 0;
    this.shopTab = 'up'; // 'up' (pieces, upgrades, tower) or 'style' (balls and trails)
    this.resetArm = false;
    this.pickDefault();
  }
  get P() {
    return A.Save.profile;
  }
  pickDefault() {
    const owned = A.data.pieces.filter((p) => (this.P.own[p.Id] || 0) > 0).map((p) => p.Id);
    if (this.sel !== 'erase' && !owned.includes(this.sel)) this.sel = owned.find((t) => A.Eco.available(t) > 0) || owned[0] || 'erase';
  }
  say(text, ms) {
    this.msg = { text, until: Date.now() + (ms || 1800) };
  }
  camMax() {
    const m = this.view.metrics();
    const B = A.data.balance;
    return Math.max(-40, B.Base + (this.P.rows + 1) * B.Cell - (m.bottom - m.top) / m.ppu * 0.6);
  }
  update() {
    const dt = Math.min(0.05, this.scene.getElapsedTime() / 1000);
    A.Viewport.fit(this.scene.getGame());
    const inp = A.Input.poll(this.scene);
    this.ui.pointer = inp;
    this.handleInput(inp);
    if (this.mode === 'run') this.updateRun(dt);
    this.view.render();
    this.ui.begin();
    this.view.labels(this.ui);
    this.drawUI();
    this.ui.end();
  }

  // ---------------------------------------------------------------- input
  handleInput(inp) {
    const m = this.view.metrics();
    if (inp.tap) {
      const [x, y] = inp.tap;
      const h = this.ui.hitTest(x, y);
      if (h.tag) this.onButton(h.tag);
      else if (!h.blocked && this.mode === 'build' && y > m.top && y < m.bottom) this.tapWorld(x, y);
    }
    if (inp.dragging) {
      if (this.mode === 'build' && inp.startY > m.top && inp.startY < m.bottom) {
        this.cam = A.util.clamp(this.cam + inp.drag / m.ppu, -40, this.camMax());
      } else if (this.mode === 'shop') this.shopScroll -= inp.drag;
    }
  }
  tapWorld(sx, sy) {
    const P = this.P;
    const D = A.data;
    const B = D.balance;
    const L = D.launcher;
    const [x, y] = this.view.toWorld(sx, sy);
    if (Math.hypot(x - L.X, y - L.Y - 8) < 30) {
      P.aim = (P.aim + 1) % L.Angles.length;
      A.Save.write();
      const a = L.Angles[P.aim];
      return this.say('Launcher aimed ' + (a > 0 ? a + '° right' : a < 0 ? -a + '° left' : 'straight up'), 1500);
    }
    const c = Math.floor(x / B.Cell);
    const r = Math.floor((y - B.Base) / B.Cell);
    if (c < 0 || c >= B.Cols || r < 0) return;
    if (r === P.rows) return this.buyRow();
    if (r > P.rows) return;
    const i = P.pieces.findIndex((p) => p.c === c && p.r === r);
    if (i >= 0) {
      if (this.sel === 'erase') P.pieces.splice(i, 1);
      else {
        const p = P.pieces[i];
        p.o = (p.o + 1) % D.piece[p.t].Rotations.length;
      }
    } else if (this.sel && this.sel !== 'erase') {
      if (A.Eco.available(this.sel) <= 0) return this.say('No ' + D.piece[this.sel].Name.toLowerCase() + 's left. Buy more in the Shop.');
      P.pieces.push({ t: this.sel, c, r, o: 0 });
    }
    A.Save.write();
  }
  buyRow() {
    const price = A.Eco.rowPrice();
    if (this.P.rows >= A.data.balance.MaxRows) return this.say('This is the top floor.');
    if (A.Eco.buyRow()) this.say('Floor ' + this.P.rows + ' built', 1500);
    else this.say('Floor ' + (this.P.rows + 1) + ' costs ' + A.util.money(price), 1500);
  }
  onButton(tag) {
    const [kind, arg, arg2] = tag.split(':');
    if (kind === 'sel') this.sel = arg;
    else if (kind === 'launch') this.startRun();
    else if (kind === 'goals') this.mode = 'goals';
    else if (kind === 'tab') {
      if (this.shopTab !== arg) this.shopScroll = 0;
      this.shopTab = arg;
    } else if (kind === 'skin') {
      const msg = A.Skins.tap(this.P, arg, arg2);
      if (msg) this.say(msg, 1800);
    }
    else if (kind === 'swap') {
      if (!A.Missions.swap(this.P, Number(arg))) this.say('Swapping a goal costs ' + A.util.money(A.Missions.swapPrice(this.P)));
    } else if (kind === 'shop') {
      this.mode = 'shop';
      this.resetArm = false;
    } else if (kind === 'close' || kind === 'back') {
      if (kind === 'back') this.cam = this.buildCam; // back where you were building before the launch
      this.mode = 'build';
      this.sim = null;
      this.cam = A.util.clamp(this.cam, -40, this.camMax());
      this.pickDefault();
    } else if (kind === 'speed') this.speed = this.speed === 1 ? 3 : 1;
    else if (kind === 'skip') {
      this.sim.runToEnd();
      this.finishRun(true);
    } else if (kind === 'buy') {
      if (A.Eco.buyPiece(arg)) this.sel = arg;
    } else if (kind === 'up') A.Eco.buyUpgrade(arg);
    else if (kind === 'row') A.Eco.buyRow();
    else if (kind === 'cash') {
      this.P.money += A.data.balance.TestCash;
      A.Save.write();
    } else if (kind === 'clear') {
      this.P.pieces = [];
      A.Save.write();
    } else if (kind === 'reset') {
      if (this.resetArm) {
        A.Save.reset();
        this.resetArm = false;
        this.cam = -40;
        this.sel = null;
        this.pickDefault();
      } else this.resetArm = true;
    }
  }

  // ---------------------------------------------------------------- run
  startRun() {
    this.sim = new A.Sim(A.data, this.P.pieces, this.P.aim, A.Eco.runValues(), this.P.bonusCol, A.Eco.starWorld(this.P));
    this.buildCam = this.cam;
    this.pay = null;
    this.doneFor = 0;
    this.mode = 'run';
  }
  updateRun(dt) {
    const s = this.sim;
    if (!s.done) s.advance(dt * this.speed);
    if (s.done) {
      if (!this.pay) this.finishRun(false);
      this.doneFor += dt;
      if (this.doneFor > 0.7) this.mode = 'result';
    }
    const m = this.view.metrics();
    const target = Math.max(-40, s.y - ((m.bottom - m.top) / m.ppu) * 0.45);
    this.cam += (target - this.cam) * Math.min(1, dt * 5 * this.speed);
  }
  finishRun(now) {
    if (!this.pay) this.pay = A.Eco.payRun(this.sim);
    if (now) this.mode = 'result';
  }

  // ---------------------------------------------------------------- interface
  drawUI() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const P = this.P;
    const top = A.Layout.TOP;
    // top bar: title on the left, pills (stars, money, best) from the right
    ui.rect(0, 0, W, top, T.panelDark, 235);
    const pill = (text, color, right, icon) => {
      const w = Math.max(icon ? 96 : 110, text.length * 16 + (icon ? 66 : 36));
      ui.round(right - w, 30, w, 56, 28, T.panel);
      if (icon) {
        ui.star(right - w + 30, 58, 15);
        ui.text(text, right - w + 52, 58, 27, color, 'left');
      } else ui.text(text, right - w / 2, 58, 26, color, 'center', w - 20);
      return right - w - 10;
    };
    let right = W - 14;
    right = pill('Best ' + P.best.toFixed(1) + ' m', T.ink, right);
    right = pill(A.util.money(P.money), T.accent, right);
    right = pill(String(P.starTotal || 0), T.ink, right, true);
    ui.text('Ascend', 20, 44, 44, T.ink, 'left', Math.max(60, right - 24));
    ui.text('Prototype · placeholder art', 22, 88, 19, T.muted, 'left', Math.max(60, right - 24));
    // run read-out
    if (this.mode === 'run' && this.sim) {
      ui.text(this.sim.height().toFixed(1) + ' m', W / 2, top + 64, 64, T.ink, 'center', 0, { outline: true });
      if (this.sim.chainActive()) ui.text('Chain x' + this.sim.chain, W / 2, top + 124, 34, T.accent, 'center', 0, { outline: true });
      if (this.sim.stars.length) {
        const got = this.sim.starsGot;
        ui.star(W - 92, top + 42, 18, got ? T.accent : '200;200;215');
        ui.text(got + ' / ' + this.sim.stars.length, W - 66, top + 42, 30, T.ink, 'left', 0, { outline: true });
      }
    }
    this.drawTray();
    if (this.mode === 'result') this.drawResult();
    if (this.mode === 'shop') this.drawShop();
    if (this.mode === 'goals') this.drawGoals();
  }
  hint() {
    if (this.msg && Date.now() < this.msg.until) return this.msg.text;
    const P = this.P;
    const Hn = A.data.hints || {};
    if (this.mode !== 'build') return '';
    if (!P.runs) return P.pieces.length ? Hn.Placed || '' : Hn.First || '';
    if (P.runs < 3) return Hn.Trail || '';
    if (P.runs < 5) return Hn.Stars || '';
    if (P.runs < 7) return Hn.Bonus || '';
    return '';
  }
  drawTray() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const H = ui.H;
    const y0 = H - A.Layout.TRAY;
    const hint = this.hint();
    if (hint) {
      ui.round(16, y0 - 64, W - 32, 52, 16, '0;0;0', 160);
      ui.text(hint, W / 2, y0 - 38, 24, T.ink, 'center', W - 56);
    }
    ui.rect(0, y0, W, A.Layout.TRAY, T.panel);
    const pad = 16;
    if (this.mode === 'run') {
      const bw = (W - pad * 3) / 3;
      ui.button('speed', pad, y0 + 24, bw, 110, 'Speed x' + this.speed, { size: 32 });
      ui.button('skip', pad * 2 + bw, y0 + 24, W - pad * 3 - bw, 110, 'Skip to result', { color: T.go, size: 36 });
      ui.text('Watch your contraption go!', W / 2, y0 + 190, 26, T.muted, 'center', W - 40);
      return;
    }
    const D = A.data;
    const types = D.pieces.filter((p) => (this.P.own[p.Id] || 0) > 0);
    const items = types.map((p) => ({ tag: 'sel:' + p.Id, id: p.Id, name: p.Name, color: p.Color, count: A.Eco.available(p.Id) }));
    items.push({ tag: 'sel:erase', id: 'erase', name: 'Remove', color: '140;140;150' });
    const per = 4;
    const gap = 10;
    const bw = (W - pad * 2 - gap * (per - 1)) / per;
    const bh = 96;
    items.forEach((it, i) => {
      const x = pad + (i % per) * (bw + gap);
      const y = y0 + 14 + Math.floor(i / per) * (bh + gap);
      const on = this.sel === it.id;
      ui.button(it.tag, x, y, bw, bh, '', { color: on ? T.buttonOn : T.button, line: on ? T.accent : null, lineW: 4 });
      ui.round(x + bw / 2 - 16, y + 14, 32, 32, it.id === 'erase' ? 16 : 8, it.color);
      ui.text(it.name, x + bw / 2, y + 70, 24, T.ink, 'center', bw - 12);
      if (it.count !== undefined) ui.text(String(it.count), x + bw - 12, y + 22, 24, it.count > 0 ? T.accent : '255;120;120', 'right');
    });
    const ay = y0 + 14 + 2 * (bh + gap) + 8;
    const sw = (W - pad * 4) * 0.27;
    ui.button('shop', pad, ay, sw, 100, 'Shop', { size: 32 });
    ui.button('goals', pad * 2 + sw, ay, sw, 100, 'Goals', { size: 32 });
    ui.button('launch', pad * 3 + sw * 2, ay, W - pad * 4 - sw * 2, 100, 'Launch', { color: T.go, size: 40 });
  }
  drawResult() {
    const ui = this.ui;
    const T = A.Theme;
    const B = A.data.balance;
    const W = ui.W;
    const H = ui.H;
    const r = this.sim.result;
    const pay = this.pay;
    ui.sheet();
    ui.rect(0, 0, W, H, '11;14;32', 170);
    const rows = [
      { name: 'Height pay', sub: r.height.toFixed(1) + ' m × $' + A.Eco.value('pay').toFixed(1), v: pay.heightPay },
      { name: 'Chain bonus', sub: r.fired + ' pieces fired · longest chain x' + r.bestChain, v: r.chainPay },
    ];
    if (pay.stars) rows.push({ name: 'Stars', sub: pay.stars + ' collected × $' + B.StarPay, v: pay.starPay, star: pay.stars });
    if (pay.recordPay) rows.push({ name: 'Record bonus', sub: Math.round(B.RecordBonus * 100) + '% of height pay', v: pay.recordPay });
    if (pay.bonusPay) rows.push({ name: 'Bonus pad', sub: 'Landed on the gold pad: pay x' + B.BonusPadMultiplier, v: pay.bonusPay });
    for (const m of pay.missions || []) rows.push({ name: 'Goal done!', sub: m.text, v: m.money, star: m.stars, goal: true });
    for (const u of pay.unlocked || []) rows.push({ name: 'Unlocked!', sub: 'New ' + u.kind + ': ' + u.name + ' (Shop, Balls & trails)', v: null, goal: true });
    const grand = pay.total + (pay.missions || []).reduce((a, m) => a + m.money, 0);
    // The sheet grows with its rows, up to just under the top bar; rows shrink if they must.
    const head = 216;
    const foot = 96 + 150;
    const maxH = H - A.Layout.TOP - 16;
    const rowH = Math.max(64, Math.min(84, (maxH - head - foot) / rows.length));
    const h = Math.min(maxH, head + rows.length * rowH + foot);
    const y0 = H - h;
    ui.round(0, y0, W, h + 40, 36, T.panel);
    const x = 32;
    ui.text(r.reason, x, y0 + 46, 28, T.muted, 'left');
    ui.text(r.height.toFixed(1) + ' m', x, y0 + 112, 92, T.accent, 'left');
    const notes = [];
    if (pay.record) notes.push('New best height!');
    if (pay.bonus) notes.push('Landed on the bonus pad!');
    if (notes.length) ui.text(notes.join('  ·  '), x, y0 + 180, 28, T.accent, 'left', W - 2 * x);
    let y = y0 + head;
    for (const row of rows) {
      ui.rect(x, y, W - 2 * x, 2, '255;255;255', 24);
      ui.text(row.name, x, y + rowH * 0.36, 28, row.goal ? T.accent : T.ink, 'left');
      ui.text(row.sub, x, y + rowH * 0.74, 21, T.muted, 'left', W - 2 * x - 190);
      if (row.v !== null) ui.text(A.util.money(row.v), W - x, y + rowH * 0.36, 30, T.accent, 'right');
      if (row.star) {
        ui.star(W - x - 52, y + rowH * 0.74, 12);
        ui.text('+' + row.star, W - x, y + rowH * 0.74, 22, T.ink, 'right');
      }
      y += rowH;
    }
    ui.rect(x, y, W - 2 * x, 2, '255;255;255', 24);
    ui.text('Total', x, y + 46, 34, T.ink, 'left');
    ui.text(A.util.money(grand), W - x, y + 46, 44, T.accent, 'right');
    ui.button('back', x, H - 140, W - 2 * x, 104, 'Back to building', { color: T.go, size: 36 });
  }
  drawGoals() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const H = ui.H;
    const P = this.P;
    const M = A.Missions;
    ui.sheet();
    ui.rect(0, 0, W, H, '11;14;32', 170);
    const cardH = 190;
    const h = 200 + P.missions.length * (cardH + 16) + 40;
    const y0 = H - h;
    ui.round(0, y0, W, h + 40, 36, T.panel);
    const x = 32;
    ui.text('Goals', x, y0 + 52, 52, T.ink, 'left');
    ui.text('Finish them in any run for rewards.', x, y0 + 104, 24, T.muted, 'left', W - 2 * x - 170);
    ui.button('close', W - x - 150, y0 + 26, 150, 80, 'Close', { size: 30 });
    const price = M.swapPrice(P);
    let y = y0 + 150;
    P.missions.forEach((m, i) => {
      ui.round(x, y, W - 2 * x, cardH, 24, T.panelDark);
      ui.text(M.text(m), x + 24, y + 44, 32, T.ink, 'left', W - 2 * x - 48);
      const prog = M.progressText(m);
      if (prog) {
        const bw = W - 2 * x - 48;
        const f = Math.min(1, (m.progress || 0) / m.n);
        ui.round(x + 24, y + 78, bw, 18, 9, '255;255;255', 30);
        if (f > 0) ui.round(x + 24, y + 78, Math.max(18, bw * f), 18, 9, T.accent);
        ui.text(prog, x + 24, y + 112, 22, T.muted, 'left');
      }
      const ry = prog ? y + 158 : y + 146;
      ui.text('Reward', x + 24, ry, 22, T.muted, 'left');
      ui.text(A.util.money(m.money), x + 112, ry, 30, T.accent, 'left');
      const mw = A.util.money(m.money).length * 17 + 130;
      if (m.stars) {
        ui.star(x + mw, ry, 14);
        ui.text('+' + m.stars, x + mw + 20, ry, 26, T.ink, 'left');
      }
      ui.button('swap:' + i, W - x - 24 - 170, y + 116, 170, 60, 'Swap ' + A.util.money(price), { size: 24, disabled: P.money < price });
      y += cardH + 16;
    });
  }
  shopRows() {
    const D = A.data;
    const E = A.Eco;
    const P = this.P;
    const rows = [{ head: 'Pieces' }];
    for (const p of D.pieces) {
      const price = E.piecePrice(p.Id);
      rows.push({ name: p.Name, note: 'own ' + (P.own[p.Id] || 0), sub: p.Info, tag: 'buy:' + p.Id, label: A.util.money(price), off: P.money < price, swatch: p.Color });
    }
    rows.push({ head: 'Upgrades' });
    for (const u of D.upgrades) {
      const mx = E.maxed(u.Id);
      const price = E.upgradePrice(u.Id);
      rows.push({ name: u.Name, note: 'level ' + (P.lv[u.Id] || 0), sub: E.describe(u.Id) + (mx ? ' · max' : ' → ' + E.describe(u.Id, (P.lv[u.Id] || 0) + 1)), tag: 'up:' + u.Id, label: mx ? 'Max' : A.util.money(price), off: mx || P.money < price });
    }
    rows.push({ head: 'Tower' });
    const top = P.rows >= D.balance.MaxRows;
    rows.push({ name: 'Build floor ' + (P.rows + 1), sub: 'One more row of squares to build in', tag: 'row', label: top ? 'Max' : A.util.money(E.rowPrice()), off: top || P.money < E.rowPrice() });
    rows.push({ head: 'Prototype tools' });
    rows.push({ name: 'Test cash', sub: 'For trying later pieces quickly', tag: 'cash', label: '+' + A.util.money(D.balance.TestCash) });
    rows.push({ name: 'Clear track', sub: 'Returns every piece to your tray', tag: 'clear', label: 'Clear' });
    rows.push({ name: 'Reset progress', sub: 'Starts over from nothing', tag: 'reset', label: this.resetArm ? 'Tap again' : 'Reset' });
    return rows;
  }
  drawShop() {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const H = ui.H;
    ui.sheet();
    ui.rect(0, 0, W, H, '11;14;32', 170);
    const y0 = A.Layout.TOP + 12;
    ui.round(0, y0, W, H - y0 + 40, 36, T.panel);
    const style = this.shopTab === 'style';
    const listTop = y0 + 220;
    const listBottom = H - 24;
    // The list first, partly scrolled out rows and cards included; a strip in the panel colour hides
    // what is above the list, and the header is drawn over it.
    if (style) this.drawStyle(listTop, listBottom);
    else this.drawPieceList(listTop, listBottom);
    ui.rect(0, y0 + 36, W, listTop - y0 - 36, T.panel);
    ui.text('Shop', 32, y0 + 52, 52, T.ink, 'left');
    if (style) {
      ui.star(46, y0 + 104, 13);
      ui.text('You have ' + this.P.starTotal + ' stars', 66, y0 + 104, 26, T.accent, 'left');
    } else ui.text('You have ' + A.util.money(this.P.money), 34, y0 + 104, 26, T.accent, 'left');
    ui.button('close', W - 32 - 150, y0 + 26, 150, 80, 'Close', { size: 30 });
    const tw = (W - 64 - 12) / 2;
    ui.button('tab:up', 32, y0 + 140, tw, 64, 'Pieces & upgrades', { size: 26, color: style ? T.button : T.buttonOn });
    ui.button('tab:style', 32 + tw + 12, y0 + 140, tw, 64, 'Balls & trails', { size: 26, color: style ? T.buttonOn : T.button });
  }
  // The Pieces & upgrades tab: a scrolling list of rows.
  drawPieceList(listTop, listBottom) {
    const ui = this.ui;
    const T = A.Theme;
    const W = ui.W;
    const rows = this.shopRows();
    const heights = rows.map((r) => (r.head ? 64 : 124));
    const total = heights.reduce((a, b) => a + b, 0);
    this.shopScroll = A.util.clamp(this.shopScroll, 0, Math.max(0, total - (listBottom - listTop)));
    let y = listTop - this.shopScroll;
    const x = 32;
    // Shapes may be cut (the cover hides them); text and buttons draw over the cover, so only whole ones show.
    const vis = (cy, r) => cy - r >= listTop && cy + r <= listBottom + 24;
    const top = (yy) => Math.max(yy, listTop - 40); // nothing reaches above the cover strip
    rows.forEach((r, i) => {
      const h = heights[i];
      if (y + h > listTop && y < listBottom) {
        if (r.head) {
          if (vis(y + 38, 16)) ui.text(r.head, x, y + 38, 26, T.muted, 'left');
        } else {
          if (y >= listTop - 40) ui.rect(x, y, W - 2 * x, 2, '255;255;255', 24);
          let nx = x;
          if (r.swatch) {
            if (y + 26 >= listTop - 40) ui.round(x, y + 26, 28, 28, 7, r.swatch);
            nx += 42;
          }
          const bw = 170;
          const tw = W - 2 * x - bw - 20 - (nx - x);
          if (vis(y + 40, 18)) {
            const name = ui.text(r.name, nx, y + 40, 30, T.ink, 'left', tw);
            if (r.note) ui.text(r.note, nx + name.getWidth() + 12, y + 42, 22, T.muted, 'left');
          }
          if (vis(y + 86, 14)) ui.text(r.sub, x, y + 86, 22, T.muted, 'left', W - 2 * x - bw - 20);
          const by = y + 20;
          if (by >= listTop && by + 84 <= listBottom + 24) {
            ui.button(r.tag, W - x - bw, by, bw, 84, r.label, { color: T.accent, textColor: T.dark, disabled: !!r.off, size: 30 });
          } else if (by + 84 > listTop - 40) {
            // A button cut by the edge of the list: its box only, not tappable.
            const t = top(by);
            ui.round(W - x - bw, t, bw, by + 84 - t, 18, r.off ? '58;62;88' : T.accent);
          }
        }
      }
      y += h;
    });
  }

  // The Balls & trails tab: cards in a scrolling grid, 3 to a row.
  drawStyle(listTop, listBottom) {
    const ui = this.ui;
    const T = A.Theme;
    const S = A.Skins;
    const P = this.P;
    const W = ui.W;
    const x = 32;
    const gap = 14;
    const cw = (W - 2 * x - 2 * gap) / 3;
    const ch = 236;
    const sections = [
      { head: 'Balls', kind: 'ball' },
      { head: 'Trails', kind: 'trail' },
    ];
    let total = 0;
    for (const s of sections) total += 56 + Math.ceil(S.list(s.kind).length / 3) * (ch + gap);
    total += 70;
    this.shopScroll = A.util.clamp(this.shopScroll, 0, Math.max(0, total - (listBottom - listTop)));
    let y = listTop - this.shopScroll;
    this.clip = { top: listTop, bottom: listBottom };
    const fits = (top, h) => top >= listTop - 2 && top + h <= listBottom + 2;
    const shows = (top, h) => top + h > listTop && top < listBottom; // partly in view: the cover hides the rest
    for (const s of sections) {
      if (y + 18 >= listTop && y < listBottom) ui.text(s.head, x, y + 34, 26, T.muted, 'left');
      y += 56;
      S.list(s.kind).forEach((it, i) => {
        const cx = x + (i % 3) * (cw + gap);
        const cy = y + Math.floor(i / 3) * (ch + gap);
        if (shows(cy, ch)) this.drawSkinCard(s.kind, it, cx, cy, cw, ch);
      });
      y += Math.ceil(S.list(s.kind).length / 3) * (ch + gap);
    }
    if (fits(y, 70)) ui.text('Looks only: every ball flies the same. Placeholder art.', W / 2, y + 34, 21, T.muted, 'center', W - 2 * x);
  }
  drawSkinCard(kind, it, x, y, w, h) {
    const ui = this.ui;
    const T = A.Theme;
    const P = this.P;
    const st = A.Skins.status(P, kind, it.Id);
    const worn = st.state === 'worn';
    const clip = this.clip;
    const vis = (cy, r) => cy - r >= clip.top && cy + r <= clip.bottom + 24; // text and sprites draw over the cover: only whole ones
    const top = Math.max(y, clip.top - 40); // never higher than the cover strip (its rounded corners stay hidden)
    const hy = Math.max(y, clip.top); // the tap area is only the part in view
    const hb = Math.min(y + h, clip.bottom);
    const pressed = ui.pressed(x, hy, w, hb - hy);
    ui.round(x, top, w, y + h - top, 22, pressed ? '24;28;56' : T.panelDark, 255, worn ? T.accent : null, worn ? 4 : 0);
    const px = x + w / 2;
    const py = y + 74;
    const t = this.scene.getTimeManager().getTimeFromStart() / 1000;
    if (kind === 'ball') {
      if (vis(py, 42)) ui.sprite('Ball', it.Id, px, py, 2.1, (t * 40) % 360);
    } else if (y > clip.top - 150) {
      // A sample of the trail (left out once it would reach above the cover strip) along an arc up to a small ball.
      const pts = [];
      for (let k = 0; k <= 30; k++) {
        const f = k / 30;
        pts.push(x + 20 + f * (w - 60), py + 36 - Math.sin(f * Math.PI * 0.75) * 66);
      }
      A.Trails.draw(ui.paint, it.Id, pts, 1.6, t);
      if (vis(pts[pts.length - 1], 18)) ui.sprite('Ball', P.ball, pts[pts.length - 2], pts[pts.length - 1], 0.9, (t * 120) % 360);
    }
    if (st.state === 'locked') ui.round(x + 6, Math.max(y + 6, top), w - 12, y + 146 - Math.max(y + 6, top), 18, '0;0;0', 120);
    if (vis(y + 168, 16)) ui.text(it.Name, px, y + 168, 26, T.ink, 'center', w - 16);
    if (st.state === 'price') {
      const c = st.afford ? T.accent : T.muted;
      const lw = String(st.price).length * 15;
      ui.star(px - lw / 2 - 8, y + 208, 13);
      if (vis(y + 208, 16)) ui.text(st.text, px + 10, y + 208, 28, c, 'center');
    } else if (st.state === 'locked') {
      const u = it.Unlock;
      if (vis(y + 202, 12)) ui.text(st.text, px, y + 202, 20, T.muted, 'center', w - 16);
      if (vis(y + 224, 11)) ui.text(Math.floor(A.Skins.progress(P, u)) + ' / ' + u.Value, px, y + 224, 18, T.muted, 'center', w - 16);
    } else if (vis(y + 208, 16)) ui.text(st.text, px, y + 208, 26, worn ? T.accent : T.ink, 'center', w - 16);
    if (hb - hy > 40) ui.area('skin:' + kind + ':' + it.Id, x, hy, w, hb - hy);
  }

  // For the play-tests.
  debugState() {
    const P = this.P;
    return {
      mode: this.mode,
      money: P.money,
      best: P.best,
      runs: P.runs,
      rows: P.rows,
      pieces: P.pieces.map((p) => ({ ...p })),
      own: { ...P.own },
      lv: { ...P.lv },
      aim: P.aim,
      bonusCol: P.bonusCol,
      starPos: P.starPos.map((c) => ({ ...c })),
      starTotal: P.starTotal,
      missions: P.missions.map((m) => ({ ...m })),
      missionLevel: P.missionLevel,
      skins: P.skins.slice(),
      ball: P.ball,
      trail: P.trail,
      shopTab: this.shopTab,
      sel: this.sel,
      cam: this.cam,
      sim: this.sim ? { done: this.sim.done, y: this.sim.y, result: this.sim.result } : null,
      pay: this.pay,
    };
  }
};

};
gdjs.GameCode.userFunc0x9382f0 = function GDJSInlineCode(runtimeScene) {
"use strict";
// ===== Ascend: missions =====
// Missions.Active goals at a time (data: Missions.Types). Each is checked when a run ends; a finished
// mission pays its money and stars and is replaced by a new one of another type. Targets grow with the
// number of missions finished (profile.missionLevel): value = Base + PerLevel x level, up to Max.
// Types: height, chain, stars, bonus, fired (one run); total (adds up over runs); few (height with few pieces).
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Missions = {
  get M() {
    return A.data.missions || {};
  },
  types() {
    return (this.M.Types || []).filter((t) => t && t.Type);
  },
  def(type) {
    return this.types().find((t) => t.Type === type);
  },
  // A new mission of a type not already active (random between runs, like the stars and the bonus pad).
  make(P, exclude) {
    const level = P.missionLevel || 0;
    const busy = new Set((P.missions || []).map((m) => m.type).concat(exclude || []));
    let pool = this.types().filter((t) => !busy.has(t.Type));
    if (!pool.length) pool = this.types();
    if (!pool.length) return null;
    const t = pool[Math.floor(Math.random() * pool.length)];
    let max = t.Max || 9999;
    if (t.Type === 'stars') max = Math.min(max, A.data.balance.StarCount);
    const m = {
      type: t.Type,
      n: Math.max(1, Math.min(max, Math.round(t.Base + (t.PerLevel || 0) * level))),
      money: Math.round((t.Money || 0) + (t.MoneyPerLevel || 0) * level),
      stars: t.Stars || 0,
      progress: 0,
    };
    if (t.Type === 'few') m.k = Math.max(1, Math.round((t.K || 2) + (t.KPerLevel || 0) * level));
    return m;
  },
  // Tops the list up to Missions.Active (new saves, and saves from before missions).
  fill(P) {
    if (!Array.isArray(P.missions)) P.missions = [];
    P.missions = P.missions.filter((m) => m && this.def(m.type));
    const want = this.M.Active || 3;
    while (P.missions.length < want) {
      const m = this.make(P);
      if (!m) break;
      P.missions.push(m);
    }
  },
  text(m) {
    const t = this.def(m.type);
    return (t ? t.Text : m.type).replace('{n}', m.n).replace('{k}', m.k);
  },
  // Progress shown under a mission: "34 / 60 m" for running totals, nothing for one-run goals.
  progressText(m) {
    return m.type === 'total' ? Math.floor(m.progress) + ' / ' + m.n + ' m' : '';
  },
  // Does this finished run complete the mission? (r: an A.Sim result)
  met(m, r) {
    switch (m.type) {
      case 'height':
        return r.height >= m.n;
      case 'chain':
        return r.bestChain >= m.n;
      case 'stars':
        return r.stars >= m.n;
      case 'bonus':
        return !!r.bonus;
      case 'fired':
        return r.fired >= m.n;
      case 'total':
        m.progress = (m.progress || 0) + r.height;
        return m.progress >= m.n;
      case 'few':
        return r.height >= m.n && r.pieces <= m.k;
      default:
        return false;
    }
  },
  // After a run: pays and replaces finished missions. Returns them (for the results sheet).
  onRun(P, r) {
    const done = [];
    const finishedTypes = [];
    const slots = [];
    P.missions.forEach((m, i) => {
      if (!this.met(m, r)) return;
      done.push({ text: this.text(m), money: m.money, stars: m.stars });
      finishedTypes.push(m.type);
      slots.push(i);
      P.money += m.money;
      P.starTotal = (P.starTotal || 0) + m.stars;
      P.missionLevel = (P.missionLevel || 0) + 1;
      P.missions[i] = null;
    });
    P.missions = P.missions.filter(Boolean);
    // New missions take the finished ones' places, and avoid the types just finished so the list changes.
    for (const i of slots) {
      const m = this.make(P, finishedTypes);
      if (m) P.missions.splice(i, 0, m);
    }
    this.fill(P);
    return done;
  },
  swapPrice(P) {
    return Math.round((this.M.SwapBase || 10) + (this.M.SwapPerLevel || 0) * (P.missionLevel || 0));
  },
  // Pay to replace a mission you do not want.
  swap(P, i) {
    const old = P.missions[i];
    if (!old || !A.Eco.spend(this.swapPrice(P))) return false;
    P.missions.splice(i, 1);
    const m = this.make(P, [old.type]);
    P.missions.splice(i, 0, m || old);
    A.Save.write();
    return true;
  },
};

};
gdjs.GameCode.userFunc0x9384a0 = function GDJSInlineCode(runtimeScene) {
"use strict";
// ===== Ascend: ball skins and trails (cosmetic only: every skin flies the same) =====
// Data: Skins.Balls and Skins.Trails. An item with a Price is bought with stars; an item with an
// Unlock {Type, Value} is earned (Type best = best height in m, chain = best chain, goals = goals
// finished, runs = runs played) and unlocks by itself after the run that reaches it.
// Owned items are in profile.skins as "ball:<id>" / "trail:<id>"; profile.ball / profile.trail are worn.
const A = (gdjs.Ascend = gdjs.Ascend || {});

A.Skins = {
  list(kind) {
    const S = A.data.skins || {};
    return (kind === 'ball' ? S.Balls : S.Trails) || [];
  },
  item(kind, id) {
    return this.list(kind).find((x) => x.Id === id);
  },
  key: (kind, id) => kind + ':' + id,
  owns(P, kind, id) {
    const it = this.item(kind, id);
    return !!it && ((!it.Unlock && !it.Price) || (P.skins || []).includes(this.key(kind, id)));
  },
  progress(P, u) {
    if (!u) return 0;
    return { best: P.best, chain: P.bestChain, goals: P.missionLevel, runs: P.runs }[u.Type] || 0;
  },
  // Newly earned items (milestones reached); adds them to the profile.
  checkUnlocks(P) {
    const out = [];
    for (const kind of ['ball', 'trail']) {
      for (const it of this.list(kind)) {
        if (!it.Unlock || this.owns(P, kind, it.Id)) continue;
        if (this.progress(P, it.Unlock) >= it.Unlock.Value) {
          P.skins.push(this.key(kind, it.Id));
          out.push({ kind, id: it.Id, name: it.Name });
        }
      }
    }
    return out;
  },
  // What a card shows: worn / owned / a star price / how to earn it.
  status(P, kind, id) {
    const it = this.item(kind, id);
    if ((kind === 'ball' ? P.ball : P.trail) === id) return { state: 'worn', text: 'Equipped' };
    if (this.owns(P, kind, id)) return { state: 'owned', text: 'Equip' };
    if (it.Unlock) return { state: 'locked', text: it.Text || 'Locked' };
    return { state: 'price', text: String(it.Price), price: it.Price, afford: (P.starTotal || 0) >= it.Price };
  },
  // A tap on a card: equip what you own, buy with stars what you can afford. Returns a message or ''.
  tap(P, kind, id) {
    const it = this.item(kind, id);
    if (!it) return '';
    if (!this.owns(P, kind, id)) {
      if (it.Unlock) return it.Name + ': ' + (it.Text || 'not unlocked yet');
      if ((P.starTotal || 0) < it.Price) return it.Name + ' costs ' + it.Price + ' stars';
      P.starTotal -= it.Price;
      P.skins.push(this.key(kind, id));
    }
    if (kind === 'ball') P.ball = id;
    else P.trail = id;
    A.Save.write();
    return '';
  },
  // Keeps a save valid when items are added or removed from the data.
  fix(P) {
    if (!Array.isArray(P.skins)) P.skins = [];
    P.skins = P.skins.filter((k) => {
      const [kind, id] = String(k).split(':');
      return this.item(kind, id);
    });
    if (!this.owns(P, 'ball', P.ball)) P.ball = (this.list('ball')[0] || {}).Id || 'classic';
    if (!this.owns(P, 'trail', P.trail)) P.trail = (this.list('trail')[0] || {}).Id || 'classic';
  },
};

// Trails: drawn by code with a shape painter from the ball's recent path.
// pts: flat [x, y, ...] oldest to newest (painter coordinates); w: width scale; t: time in seconds.
A.Trails = {
  draw(paint, style, pts, w, t) {
    const n = pts.length / 2;
    if (n < 2 || style === 'none') return;
    const f = (i) => i / (n - 1); // 0 = oldest, 1 = newest
    const seg = (i, width, color, alpha) => paint.line(pts[2 * i - 2], pts[2 * i - 1], pts[2 * i], pts[2 * i + 1], width, color, Math.round(alpha));
    switch (style) {
      case 'sparkle':
        for (let i = 0; i < n; i++) {
          const k = f(i);
          const r = w * (2 + 3 * k) * (0.6 + 0.4 * Math.sin(t * 18 + i * 1.7));
          const x = pts[2 * i] + Math.sin(i * 2.1) * 4 * w;
          const y = pts[2 * i + 1] + Math.cos(i * 1.3) * 4 * w;
          paint.circle(x, y, Math.max(1, r * 1.6), '255;170;40', k * 90);
          paint.circle(x, y, Math.max(0.5, r), i % 3 ? '255;250;200' : '255;210;60', k * 255);
        }
        break;
      case 'rainbow':
        for (let i = 1; i < n; i++) seg(i, w * 5, A.util.hsv((i * 14 + t * 220) % 360, 0.75, 1), f(i) * 230);
        break;
      case 'smoke':
        for (let i = 0; i < n; i += 2) {
          const k = f(i);
          paint.circle(pts[2 * i], pts[2 * i + 1], w * (3 + (1 - k) * 7), '125;130;148', k * 150);
        }
        break;
      case 'bubbles':
        for (let i = 0; i < n; i += 4) {
          const k = f(i);
          const bx = pts[2 * i] + Math.sin(i + t * 4) * 3 * w;
          const br = w * (2.5 + (1 - k) * 3);
          paint.circle(bx, pts[2 * i + 1], br, '40;120;200', k * 70);
          paint.ring(bx, pts[2 * i + 1], br, '20;90;170', k * 240, Math.max(1, w * 1.1));
        }
        break;
      case 'comet':
        for (let i = 1; i < n; i++) seg(i, w * (1.5 + 6 * f(i)), A.util.mix('200;40;20', '255;220;90', f(i)), f(i) * 235);
        paint.circle(pts[2 * n - 2], pts[2 * n - 1], w * 8, '255;160;60', 70);
        break;
      default: // classic gold
        for (let i = 1; i < n; i++) seg(i, w * 3, '255;220;80', f(i) * 200);
    }
  },
};

};
gdjs.GameCode.userFunc0x821b20 = function GDJSInlineCode(runtimeScene) {
"use strict";
// Start the game once every system above is defined.
runtimeScene.__ascend = new gdjs.Ascend.Game(runtimeScene);

};
gdjs.GameCode.eventsList0 = function(runtimeScene) {

{


gdjs.GameCode.userFunc0x94bfb8(runtimeScene);

}


{


gdjs.GameCode.userFunc0x94c148(runtimeScene);

}


{


gdjs.GameCode.userFunc0x951220(runtimeScene);

}


{


gdjs.GameCode.userFunc0x8bc130(runtimeScene);

}


{


gdjs.GameCode.userFunc0x8bc2c0(runtimeScene);

}


{


gdjs.GameCode.userFunc0x8bc488(runtimeScene);

}


{


gdjs.GameCode.userFunc0x9382f0(runtimeScene);

}


{


gdjs.GameCode.userFunc0x9384a0(runtimeScene);

}


{


gdjs.GameCode.userFunc0x821b20(runtimeScene);

}


};gdjs.GameCode.userFunc0x94c370 = function GDJSInlineCode(runtimeScene) {
"use strict";
const game = runtimeScene.__ascend;
if (game) game.update();

};
gdjs.GameCode.eventsList1 = function(runtimeScene) {

{


let isConditionTrue_0 = false;
isConditionTrue_0 = false;
isConditionTrue_0 = gdjs.evtTools.runtimeScene.sceneJustBegins(runtimeScene);
if (isConditionTrue_0) {

{ //Subevents
gdjs.GameCode.eventsList0(runtimeScene);} //End of subevents
}

}


{


gdjs.GameCode.userFunc0x94c370(runtimeScene);

}


};

gdjs.GameCode.func = function(runtimeScene) {
runtimeScene.getOnceTriggers().startNewFrame();

gdjs.GameCode.GDSkyPaintObjects1.length = 0;
gdjs.GameCode.GDSkyPaintObjects2.length = 0;
gdjs.GameCode.GDWorldPaintObjects1.length = 0;
gdjs.GameCode.GDWorldPaintObjects2.length = 0;
gdjs.GameCode.GDUiPaintObjects1.length = 0;
gdjs.GameCode.GDUiPaintObjects2.length = 0;
gdjs.GameCode.GDPieceObjects1.length = 0;
gdjs.GameCode.GDPieceObjects2.length = 0;
gdjs.GameCode.GDBallObjects1.length = 0;
gdjs.GameCode.GDBallObjects2.length = 0;
gdjs.GameCode.GDStarObjects1.length = 0;
gdjs.GameCode.GDStarObjects2.length = 0;
gdjs.GameCode.GDLauncherObjects1.length = 0;
gdjs.GameCode.GDLauncherObjects2.length = 0;
gdjs.GameCode.GDUiTextObjects1.length = 0;
gdjs.GameCode.GDUiTextObjects2.length = 0;

gdjs.GameCode.eventsList1(runtimeScene);
gdjs.GameCode.GDSkyPaintObjects1.length = 0;
gdjs.GameCode.GDSkyPaintObjects2.length = 0;
gdjs.GameCode.GDWorldPaintObjects1.length = 0;
gdjs.GameCode.GDWorldPaintObjects2.length = 0;
gdjs.GameCode.GDUiPaintObjects1.length = 0;
gdjs.GameCode.GDUiPaintObjects2.length = 0;
gdjs.GameCode.GDPieceObjects1.length = 0;
gdjs.GameCode.GDPieceObjects2.length = 0;
gdjs.GameCode.GDBallObjects1.length = 0;
gdjs.GameCode.GDBallObjects2.length = 0;
gdjs.GameCode.GDStarObjects1.length = 0;
gdjs.GameCode.GDStarObjects2.length = 0;
gdjs.GameCode.GDLauncherObjects1.length = 0;
gdjs.GameCode.GDLauncherObjects2.length = 0;
gdjs.GameCode.GDUiTextObjects1.length = 0;
gdjs.GameCode.GDUiTextObjects2.length = 0;


return;

}

gdjs['GameCode'] = gdjs.GameCode;
