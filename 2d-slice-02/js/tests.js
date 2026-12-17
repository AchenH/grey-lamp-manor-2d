'use strict';

(function () {
  function runRuleTests() {
    const results = [];
    const assert = (name, ok, extra) => results.push({ name, passed: !!ok, extra });
    const previousGame = game;
    const previousToast = ui.toastLayer ? ui.toastLayer.innerHTML : '';

    function fresh(duration = 600) {
      const g = createGame(duration);
      g.phase = 'playing';
      game = g;
      return g;
    }

    function giveDisk(actor, id) {
      const disk = game.disks[id];
      if (!disk) return null;
      if (disk.state === 'dropped' || disk.state === 'on_machine') {
        pickupDisk(actor, disk);
      } else {
        disk.state = 'carried';
        disk.carrierId = actor.id;
        actor.diskId = id;
      }
      return disk;
    }

    function verifyFor(id, terminalId, mode) {
      game.pendingRewrite = mode ? { terminalId, mode } : null;
      return resolveVerifyResult(id, terminalId);
    }

    try {
      // Opening / baseline
      let g = fresh(600);
      assert('四名侦探与一名恶灵', g.survivors.length === 4 && !!g.killer);
      assert('A/B 初始机上 U 盘', g.disks.A?.state === 'on_machine' && g.disks.B?.state === 'on_machine');
      assert('C/D/E 开局未破译', ['C', 'D', 'E'].every(id => !g.archives[id].decoded));
      assert('固定五份档案', CONFIG.archiveIds.length === 5 && CONFIG.requiredCorrect === 3);
      assert('五台机器', CONFIG.archiveIds.every(id => !!MAP.machines[id]));
      assert('两类终端各两处', MAP.verifyTerminals.length >= 2 && MAP.submitTerminals.length >= 2);

      // Verification truth table
      g = fresh(); g.archives.A.truthSide = 'JIA';
      let r = verifyFor('A', 'V1', null);
      assert('无改写：正常且推荐真稿', r.displayState === 'normal' && r.recommended === 'JIA' && r.consumed === false);
      r = verifyFor('A', 'V1', 'normal_trap');
      assert('保持正常：异常但推荐真稿', r.displayState === 'abnormal' && r.recommended === 'JIA' && r.consumed === true);
      assert('校验消耗对应终端的改写', game.pendingRewrite === null);
      r = verifyFor('A', 'V1', 'reverse');
      assert('反转判定：异常且推荐伪稿', r.displayState === 'abnormal' && r.recommended === 'YI' && r.consumed === true);
      game.pendingRewrite = { terminalId: 'V1', mode: 'reverse' };
      r = resolveVerifyResult('A', 'V2');
      assert('错误终端不消耗改写', r.displayState === 'normal' && r.consumed === false);
      assert('只绑定终端的下一次校验生效', game.pendingRewrite?.terminalId === 'V1');

      // Rewrite action / overwrite / consumption through actions
      g = fresh(); const v1 = MAP.verifyTerminals[0], v2 = MAP.verifyTerminals[1];
      g.archives.A.truthSide = 'YI';
      const truthBeforeRewrite = g.archives.A.truthSide;
      g.killer.x = v1.x; g.killer.y = v1.y;
      assert('恶灵可以开始改写', startKillerRewrite(g.killer, v1, 'reverse'));
      completeAction(g.killer);
      assert('改写完成产生待生效效果', g.pendingRewrite?.terminalId === 'V1' && g.pendingRewrite?.mode === 'reverse');
      g.killer.x = v2.x; g.killer.y = v2.y;
      startKillerRewrite(g.killer, v2, 'normal_trap');
      completeAction(g.killer);
      assert('新改写覆盖旧改写', g.pendingRewrite?.terminalId === 'V2' && g.pendingRewrite?.mode === 'normal_trap');
      assert('改写不改变档案真值', g.archives.A.truthSide === truthBeforeRewrite);

      // U disk uniqueness / carry / drop / pickup
      g = fresh(); const s0 = g.survivors[0], s1 = g.survivors[1];
      assert('拾取机上 U 盘', pickupDisk(s0, g.disks.A) && s0.diskId === 'A' && g.disks.A.state === 'carried');
      assert('一枚盘只可被一人携带', pickupDisk(s1, g.disks.A) === false);
      dropCarriedDisk(s0);
      assert('丢盘后为落地状态', g.disks.A.state === 'dropped' && s0.diskId === null);
      assert('落地盘可由队友拾取', pickupDisk(s1, g.disks.A) === true);
      assert('同一档案只存在一枚有效盘', Object.values(g.disks).filter(d => d && d.archiveId === 'A').length === 1);

      // Decode / reexport / destroy
      g = fresh(); const s2 = g.survivors[2];
      s2.action = { type: 'decode', archiveId: 'C', elapsed: 0, duration: CONFIG.decodeTimeSec, hold: false };
      completeAction(s2);
      assert('破译完成后弹出 U 盘', g.archives.C.decoded && g.disks.C?.state === 'on_machine');
      g.disks.C.state = 'dropped'; g.killer.x = g.disks.C.x; g.killer.y = g.disks.C.y;
      const beforeDestroyTime = g.timeLeft;
      startKillerDestroy(g.killer, g.disks.C);
      completeAction(g.killer);
      assert('毁盘只消耗载体并允许重导', g.disks.C === null && g.archives.C.needsReexport === true);
      assert('毁盘不扣时、不给恶灵计分', g.timeLeft === beforeDestroyTime && g.correctCount === 0);
      s2.action = { type: 'reexport', archiveId: 'C', elapsed: 0, duration: CONFIG.reexportTimeSec, hold: false };
      completeAction(s2);
      assert('重新导出生成新 U 盘', g.disks.C?.state === 'on_machine' && g.archives.C.needsReexport === false);

      // Shared decode progress, single decoder, player interrupt.
      g = fresh(); g.archives.C.decodeProgress = 45;
      const dec1 = g.survivors[1], dec2 = g.survivors[2];
      dec1.x = MAP.machines.C.x; dec1.y = MAP.machines.C.y + 60;
      dec2.x = MAP.machines.C.x + 1; dec2.y = MAP.machines.C.y + 60;
      const decodeTarget = { kind: 'decode', archiveId: 'C', duration: CONFIG.decodeTimeSec };
      assert('共享进度按剩余时间起算', startChannel(dec1, decodeTarget, false) && Math.abs(dec1.action.duration - 15) < .001);
      assert('同一机器同一时间只允许一名破译者', startChannel(dec2, decodeTarget, false) === false && dec2.action === null);
      updateAction(dec1, 14.9);
      assert('剩余时间未结束前不提前完成', !g.archives.C.decoded && dec1.action !== null);
      updateAction(dec1, .2);
      assert('公共进度修满立即完成并弹出 U 盘', g.archives.C.decoded && dec1.action === null && g.disks.C?.state === 'on_machine');

      g = fresh(); Input.keys.clear(); Input.moveX = 0; Input.moveY = 0;
      const player = g.survivors[0];
      player.x = MAP.machines.C.x; player.y = MAP.machines.C.y + 60;
      pressPlayerInteract();
      assert('玩家按 E 开始破译', player.action?.type === 'decode');
      updatePlayer(.2);
      const progressBeforeCancel = g.archives.C.decodeProgress;
      pressPlayerInteract();
      assert('玩家再按 E 可中断破译并保留进度', player.action === null && progressBeforeCancel > 0 && g.archives.C.decodeProgress === progressBeforeCancel);
      pressPlayerInteract();
      Input.keys.add('KeyW');
      updatePlayer(.2);
      assert('玩家移动也能中断破译', player.action === null && g.archives.C.decodeProgress === progressBeforeCancel);
      Input.keys.delete('KeyW');

      g = fresh();
      assert('C/D/E 机器与下方书架的通道已拓宽', ['C', 'D', 'E'].every(id => {
        const m = MAP.machines[id];
        const shelf = MAP.obstacles.find(o => o.kind === 'shelf' && o.y > m.y && o.x <= m.x && o.x + o.w >= m.x);
        return shelf && shelf.y - (m.y + 23) >= 55;
      }));
      assert('C/D/E 机器前通道在寻路网格中开放', ['C', 'D', 'E'].every(id => {
        const m = MAP.machines[id];
        const shelf = MAP.obstacles.find(o => o.kind === 'shelf' && o.y > m.y && o.x <= m.x && o.x + o.w >= m.x);
        const cy = (m.y + 23 + shelf.y) / 2;
        const cell = PathGrid.worldToCell(m.x, cy);
        return !PathGrid.isBlocked(cell.cx, cell.cy);
      }));

      // Down / drop / revive
      g = fresh(); const victim = g.survivors[1];
      victim.x = 900; victim.y = 560; giveDisk(victim, 'A');
      damageSurvivor(victim);
      assert('第一刀受伤', victim.health === 'injured' && victim.diskId === 'A');
      damageSurvivor(victim);
      assert('第二刀倒地并掉盘', victim.health === 'downed' && victim.diskId === null && g.disks.A.state === 'dropped');
      assert('倒地不扣时、不计分', g.timeLeft === 600 && g.correctCount === 0);
      updateDowned(victim, CONFIG.reviveDelaySec + .1);
      assert('倒地后在客房满状态复活', victim.health === 'healthy' && isInGuest(victim.x, victim.y));
      assert('恶灵不能进入客房', !canOccupy(MAP.guest.x + 20, MAP.guest.y + 20, g.killer));
      assert('落地盘留在原处', g.disks.A.state === 'dropped');

      // Wrong submit: time penalty, no score, reexport needed
      g = fresh(); const submitter = g.survivors[1];
      g.archives.A.truthSide = 'JIA'; giveDisk(submitter, 'A');
      resolveSubmit(submitter, 'A', 'YI');
      assert('错稿扣 10 秒', Math.abs(g.timeLeft - (600 - CONFIG.wrongSubmitPenaltySec)) < 1e-6);
      assert('错稿不增加正确数', g.correctCount === 0 && !g.archives.A.completed);
      assert('错稿后档案可重新导出', g.archives.A.needsReexport === true && g.disks.A === null);

      // Correct submit and third-correct victory
      g = fresh(); g.correctCount = 2; g.correctIds = ['A', 'B']; g.archives.A.completed = true; g.archives.B.completed = true;
      g.archives.C.truthSide = 'JIA'; g.archives.C.decoded = true;
      const third = g.survivors[1];
      g.disks.C = makeDisk('C', 'carried', third.x, third.y);
      g.disks.C.carrierId = third.id; third.diskId = 'C';
      resolveSubmit(third, 'C', 'JIA');
      assert('第三份不同真稿立即获胜', g.phase === 'ended' && g.winner === 'detective' && g.correctCount === 3);

      // Human tendency is based on observed choices and is not visible to the AI as current choice.
      g = fresh(); g.archives.A.truthSide = 'JIA'; giveDisk(g.survivors[0], 'A');
      g.disks.A.lastState = 'abnormal'; g.disks.A.lastRecommended = 'JIA';
      resolveSubmit(g.survivors[0], 'A', 'JIA');
      assert('记录玩家异常时相信推荐的历史', g.aiMind.humanTrust === 1 && g.aiMind.humanFlip === 0);

      // Bot action targets must carry terminalId; this is what makes verify/submit actually validate.
      g = fresh(); g.killer.x = 1600; g.killer.y = 1000;
      const bot = g.survivors[1]; giveDisk(bot, 'A');
      bot.x = MAP.verifyTerminals[0].x; bot.y = MAP.verifyTerminals[0].y + 60;
      updateDetectiveAI(bot, 1 / 30);
      assert('Bot 进入校验读条并绑定终端', bot.action?.type === 'verify' && bot.action.terminalId === 'V1');

      g = fresh(); g.killer.x = 1600; g.killer.y = 1000;
      const bot2 = g.survivors[1]; giveDisk(bot2, 'A'); g.disks.A.aiChoice = 'JIA';
      bot2.x = MAP.submitTerminals[0].x; bot2.y = MAP.submitTerminals[0].y + 55;
      updateDetectiveAI(bot2, 1 / 30);
      assert('Bot 进入定稿读条并绑定终端', bot2.action?.type === 'submit' && bot2.action.terminalId === 'S1');

      g = fresh();
      const nearMachine = g.survivors[0]; nearMachine.x = 510; nearMachine.y = 239;
      assert('玩家交互目标按最近距离优先于柜子', findInteractionContext(nearMachine)?.kind === 'pickup');

      g = fresh();
      const pallet = MAP.pallets[0];
      const dropper = g.survivors[0]; dropper.x = pallet.cx; dropper.y = pallet.cy;
      assert('站在木板格里时不会把自己封死', tryDropPallet(dropper) === false && pallet.state === 'ready');

      // Killer has a legal rewrite opportunity while somebody verifies nearby.
      g = fresh(); g.killer.x = MAP.verifyTerminals[0].x + 100; g.killer.y = MAP.verifyTerminals[0].y;
      g.survivors[1].x = MAP.verifyTerminals[0].x; g.survivors[1].y = MAP.verifyTerminals[0].y;
      g.survivors[1].action = { type: 'verify', terminalId: 'V1', archiveId: 'A' };
      const opportunity = killerRewriteOpportunity(g.killer);
      assert('恶灵能识别正在进行的校验并前往改写', opportunity?.id === 'V1');
      g.pendingRewrite = { terminalId: 'V1', mode: 'reverse' };
      assert('同终端已有待生效改写时不重复改写', killerRewriteOpportunity(g.killer) === null);
    } finally {
      game = previousGame;
      closeModals();
      if (ui.helpModal) ui.helpModal.classList.add('hidden');
      if (ui.toastLayer) ui.toastLayer.innerHTML = previousToast;
      if (ui.hud) ui.hud.classList.toggle('hidden', previousGame.phase !== 'playing');
      if (ui.startScreen) ui.startScreen.classList.toggle('hidden', previousGame.phase !== 'menu');
      if (ui.endScreen) ui.endScreen.classList.add('hidden');
      if (ui.contextDock) ui.contextDock.classList.add('hidden');
      ui.slotSig = '';
      window.MobileControls?.setActive?.(previousGame.phase === 'playing' && !!window.MobileControls.isMobile);
      if (previousGame.phase === 'playing') updateHUD();
    }

    const passed = results.every(r => r.passed);
    console.table(results);
    console.log(`[${CONFIG.rulesetId}] ${passed ? '全部通过' : '存在失败'} (${results.filter(r => r.passed).length}/${results.length})`);
    return { passed, results };
  }

  window.GreyLamp.runRuleTests = runRuleTests;
})();
