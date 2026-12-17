// The core loop through real taps: place a pad, launch, get paid, shop, upgrade, build a chain, buy a floor.
module.exports = async ({ drag, shot, tap, tapLabel, tapWorld, state, waitFor, assert, sleep, evalG }) => {
  let s = await state();
  assert(s.mode === 'build' && s.runs === 0, 'starts in build mode with a fresh save');
  await shot('01_start');

  // An empty track: the ball goes up and lands near the launcher (column 5).
  // Put the gold bonus pad there for this first run (test set-up), to check the doubled pay.
  assert(Number.isInteger(s.bonusCol) && s.bonusCol >= 0 && s.bonusCol < 7, 'a fresh save has a bonus pad (column ' + s.bonusCol + ')');
  // Also (test set-up) a star on the first throw's path (column 4, row 3) and one out of reach,
  // and an easy goal, to check the star pay and a finished goal.
  assert(s.starPos.length === 3 && s.missions.length === 3, 'a fresh save has 3 stars and 3 goals');
  await evalG(() => {
    const P = gdjs.Ascend.Save.profile;
    P.bonusCol = 5;
    P.starPos = [{ c: 4, r: 3 }, { c: 0, r: 5 }];
    P.missions = [{ type: 'height', n: 3, money: 40, stars: 1, progress: 0 }, { type: 'chain', n: 5, money: 45, stars: 1, progress: 0 },
      { type: 'total', n: 1000, money: 50, stars: 2, progress: 0 }];
  });
  await sleep(300);
  await shot('01b_bonus_pad');
  await tapLabel('launch');
  await waitFor(() => gdjs.Ascend.game.mode === 'result');
  s = await state();
  assert(s.sim.result.height > 3 && s.sim.result.height < 6, 'empty track reaches ' + s.sim.result.height.toFixed(2) + ' m');
  assert(s.pay.stars === 1 && s.pay.starPay === 10, 'the ball collected the star on its path (+$' + s.pay.starPay + ')');
  assert(s.pay.bonus && s.pay.total === 2 * (s.pay.heightPay + s.sim.result.chainPay + s.pay.recordPay + s.pay.starPay), 'landing on the bonus pad doubled the pay to ' + s.pay.total);
  assert(s.pay.missions.length === 1 && s.pay.missions[0].money === 40, 'the goal "' + s.pay.missions[0].text + '" was finished');
  assert(s.money === s.pay.total + 40 && s.starTotal === 2, 'run pay plus the goal reward paid; 1 star collected + 1 from the goal');
  assert(s.missions.length === 3 && s.missions[0].type !== 'height' && s.missionLevel === 1, 'a new goal replaced the finished one (' + s.missions[0].type + ')');
  assert(Math.abs(s.missions[2].progress - s.sim.result.height) < 1e-9, 'the running total counted the run');
  assert(s.starPos.length === 3 && JSON.stringify(s.starPos) !== '[{"c":4,"r":3},{"c":0,"r":5}]', 'new stars for the next run');
  assert(Number.isInteger(s.bonusCol) && s.bonusCol !== 5, 'the bonus pad moved for the next run (now column ' + s.bonusCol + ')');
  await shot('02_result_empty');
  await tapLabel('back');

  // A pad where the ball falls (column 5, row 0).
  await tapLabel('sel:pad');
  await tapWorld(275, 85);
  s = await state();
  assert(s.pieces.length === 1 && s.pieces[0].t === 'pad' && s.pieces[0].c === 5 && s.pieces[0].r === 0, 'pad placed at column 5, row 0');
  await shot('03_pad_placed');
  await tapLabel('launch');
  await sleep(1500);
  await shot('04_running');
  await waitFor(() => gdjs.Ascend.game.mode === 'result');
  s = await state();
  assert(s.sim.result.height > 7.5 && s.sim.result.fired === 1, 'with the pad the ball reaches ' + s.sim.result.height.toFixed(2) + ' m');
  assert(s.pay.record, 'a new best height is a record');
  await shot('05_result_pad');
  await tapLabel('back');

  // Shop: test cash, a cannon and a pad upgrade.
  await tapLabel('shop');
  await shot('06_shop');
  // Scroll the list by dragging until Test cash shows.
  for (let i = 0; i < 6 && !(await evalG(() => gdjs.Ascend.game.ui.findHit('cash'))); i++) await drag(300, 1000, 300, 500);
  assert((await state()).mode === 'shop' && (await evalG(() => gdjs.Ascend.game.shopScroll)) > 0, 'dragging scrolls the shop list');
  await shot('06b_shop_scrolled');
  await tapLabel('cash');
  const before = (await state()).money;
  for (let i = 0; i < 6 && !(await evalG(() => gdjs.Ascend.game.ui.findHit('buy:cannon'))); i++) await drag(300, 500, 300, 1000);
  await tapLabel('buy:cannon');
  for (let i = 0; i < 6 && !(await evalG(() => gdjs.Ascend.game.ui.findHit('up:pad'))); i++) await drag(300, 1000, 300, 700);
  await tapLabel('up:pad');
  s = await state();
  assert(s.own.cannon === 1 && s.lv.pad === 1, 'bought a cannon and a pad upgrade');
  assert(s.money < before, 'buying spent money (' + before + ' -> ' + s.money + ')');

  // Balls & trails: stars buy a ball and a trail (test set-up: 20 stars); a milestone one is locked.
  await tapLabel('tab:style');
  await evalG(() => { gdjs.Ascend.Save.profile.starTotal = 20; });
  await sleep(200);
  await shot('06d_style');
  await tapLabel('skin:ball:moon');
  s = await state();
  assert(s.ball === 'classic' && s.starTotal === 20, 'a milestone ball cannot be bought');
  await tapLabel('skin:ball:beach');
  for (let i = 0; i < 6 && !(await evalG(() => gdjs.Ascend.game.ui.findHit('skin:trail:sparkle'))); i++) await drag(300, 1000, 300, 600);
  await tapLabel('skin:trail:sparkle');
  s = await state();
  assert(s.ball === 'beach' && s.trail === 'sparkle' && s.starTotal === 20 - 10 - 8, 'bought and wore the beach ball and the sparkle trail (stars left ' + s.starTotal + ')');
  await shot('06e_style_bought');
  await tapLabel('tab:up');
  await tapLabel('close');

  // Goals: the sheet shows three, and a goal can be swapped for money.
  await tapLabel('goals');
  await shot('06c_goals');
  const g0 = await state();
  await tapLabel('swap:1');
  const g1 = await state();
  assert(g1.missions[1].type !== g0.missions[1].type && g1.money < g0.money, 'swapping goal 2 (' + g0.missions[1].type + ' -> ' + g1.missions[1].type + ') cost ' + (g0.money - g1.money));
  await tapLabel('close');
  assert((await state()).mode === 'build', 'the goals sheet closes');

  // The cannon catches the ball on its way down and fires it back across: a x2 chain.
  await tapLabel('sel:cannon');
  await tapWorld(325, 235);
  for (let i = 0; i < 5; i++) await tapWorld(325, 235); // turn it to -60 degrees
  s = await state();
  const cannon = s.pieces.find((p) => p.t === 'cannon');
  assert(cannon && cannon.c === 6 && cannon.r === 3 && cannon.o === 5, 'cannon placed and turned');
  await shot('07_chain_track');
  await tapLabel('launch');
  await sleep(600);
  assert((await evalG(() => gdjs.Ascend.game.view.ball.getAnimationName())) === 'beach', 'the ball in flight wears the beach skin');
  await shot('07b_skin_in_flight');
  await tapLabel('skip');
  await waitFor(() => gdjs.Ascend.game.mode === 'result');
  s = await state();
  assert(s.sim.result.bestChain >= 2, 'pad and cannon chain x' + s.sim.result.bestChain);
  await shot('08_result_chain');
  await tapLabel('back');

  // Remove a piece, aim the launcher, buy a floor by tapping it.
  await tapLabel('sel:erase');
  await tapWorld(325, 235);
  s = await state();
  assert(!s.pieces.some((p) => p.t === 'cannon'), 'the remove tool takes the cannon back');
  await tapWorld(175, 20);
  assert((await state()).aim === 1, 'tapping the launcher changes its aim');
  // Drag the tower down: the camera climbs to show the floors above.
  const cam0 = (await state()).cam;
  await drag(300, 400, 300, 800);
  const cam1 = (await state()).cam;
  assert(cam1 > cam0 + 50, 'dragging the tower scrolls it (' + Math.round(cam0) + ' -> ' + Math.round(cam1) + ')');
  assert((await state()).pieces.length === 1, 'a drag places nothing');
  await shot('09_scrolled');

  const rows = (await state()).rows;
  await tapWorld(175, 60 + rows * 50 + 25);
  assert((await state()).rows === rows + 1, 'tapping the floor for sale buys it');

  await shot('10_floor_bought');

  // Progress survives a reload.
  const saved = await evalG(() => JSON.parse(localStorage.getItem('ascend.save')));
  assert(saved && saved.rows === rows + 1 && saved.runs === 3, 'the save holds the floors and runs');
};
