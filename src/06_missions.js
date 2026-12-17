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
