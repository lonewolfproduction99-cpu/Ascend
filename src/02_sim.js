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
