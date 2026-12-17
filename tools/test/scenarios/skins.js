// Balls & trails: every card, and every trail in flight (test set-up unlocks them all).
module.exports = async ({ drag, shot, tapLabel, state, waitFor, assert, sleep, evalG }) => {
  await evalG(() => {
    const A = gdjs.Ascend;
    const P = A.Save.profile;
    for (const k of ['ball', 'trail']) for (const it of A.Skins.list(k)) if (!P.skins.includes(k + ':' + it.Id)) P.skins.push(k + ':' + it.Id);
  });
  await tapLabel('shop');
  await tapLabel('tab:style');
  for (let i = 0; i < 4; i++) await drag(300, 1100, 300, 500);
  await sleep(200);
  await shot('01_trails');
  const trails = await evalG(() => gdjs.Ascend.Skins.list('trail').map((t) => t.Id));
  const balls = await evalG(() => gdjs.Ascend.Skins.list('ball').map((t) => t.Id));
  for (let i = 0; i < trails.length; i++) {
    const ball = balls[i % balls.length];
    await evalG(([b, t]) => { const P = gdjs.Ascend.Save.profile; P.ball = b; P.trail = t; }, [ball, trails[i]]);
    await tapLabel('close');
    await tapLabel('launch');
    await sleep(700);
    const s = await state();
    assert(s.trail === trails[i] && (await evalG(() => gdjs.Ascend.game.view.ball.getAnimationName())) === ball, 'flying with ' + ball + ' and ' + trails[i]);
    await shot('02_' + trails[i]);
    await tapLabel('skip');
    await waitFor(() => gdjs.Ascend.game.mode === 'result');
    await tapLabel('back');
    await tapLabel('shop');
  }
};
