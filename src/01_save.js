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
    if (!p || typeof p !== 'object') return f;
    const out = Object.assign(f, p);
    out.own = Object.assign(this.fresh().own, p.own || {});
    out.lv = Object.assign(this.fresh().lv, p.lv || {});
    out.pieces = (Array.isArray(p.pieces) ? p.pieces : []).filter((x) => x && A.data.piece[x.t]);
    out.v = A.SAVE_VERSION;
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
    this.profile = this.fresh();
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
    const total = heightPay + r.chainPay + recordPay;
    P.money += total;
    P.best = Math.max(P.best, r.height);
    P.bestChain = Math.max(P.bestChain, r.bestChain);
    P.runs++;
    const t = sim.trail;
    const step = Math.max(1, Math.ceil(t.length / 2 / 700)) * 2;
    P.trail = [];
    for (let i = 0; i + 1 < t.length; i += step) P.trail.push(t[i], t[i + 1]);
    A.Save.write();
    return { heightPay, recordPay, record, total };
  },
};
