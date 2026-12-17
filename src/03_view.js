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
