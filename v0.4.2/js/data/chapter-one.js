(function (GL) {
  'use strict';

  var CHAR_BASE = 'assets/chapter01/characters/';
  var CUT_BASE = 'assets/chapter01/cutscenes/';
  var UI_BASE = 'assets/chapter01/ui/';

  function charAsset(id, file) {
    return CHAR_BASE + id + '/' + file;
  }

  function frames(id, folder, prefix, count) {
    var list = [];
    for (var i = 0; i < count; i += 1) {
      list.push(charAsset(id, folder + '/' + prefix + '_' + i + '.webp'));
    }
    return list;
  }

  var characters = {
    fengyi: {
      id: 'fengyi',
      programId: 'detective_1',
      name: '风衣侦探',
      accent: '#E2C47A',
      role: '路径与布局',
      roleFull: '侦探 · 行走的地图记忆',
      perspective: '路径 · 地图 · 重复的布局',
      cardLine: '我记得每一条近路，却想不起来路。',
      openingLine: '我记得门厅后的每一条路。可我不记得，自己是从哪条路来的。',
      clueTargetId: 'clue_fengyi',
      clueCutscene: 'c05',
      clueLabel: '预置路线',
      clueFollowUp: '这些路线太完整了。完整得不像记忆。',
      npcLines: [
        { speaker: 'fengyi', text: '我把最短的路线都记下来了。' },
        { speaker: 'fengyi', text: '奇怪的是，有几条走廊……我好像本来就知道它在那里。' }
      ],
      observerQuestion: '谁在观察我们？',
      observerReply: '当前权限不足以查看创作者信息。',
      endingLine: '我记得每一条路。可如果山庄是写出来的，路也不过是句子之间的空隙。',
      npcPosition: { x: 1500, y: 1450 },
      model: charAsset('fengyi', 'model.webp'),
      avatar: charAsset('fengyi', 'avatar.webp'),
      idle: charAsset('fengyi', 'idle.webp'),
      walkFrames: frames('fengyi', 'walk', 'walk', 8)
    },
    lu: {
      id: 'lu',
      programId: 'detective_2',
      name: '陆',
      accent: '#63C7B2',
      role: '身体与记录',
      roleFull: '侦探 · 前药剂师 / 档案员',
      perspective: '药剂 · 伤口 · 状态的回滚',
      cardLine: '我熟悉每种药，却没有一张处方。',
      openingLine: '药箱里的东西都在。可没有任何处方或记录，能证明它们属于我。',
      clueTargetId: 'clue_lu',
      clueCutscene: 'c06',
      clueLabel: '药柜',
      clueFollowUp: '药柜里没有旧处方。可我的身体却先记住了每一种剂量。',
      npcLines: [
        { speaker: 'lu', text: '药柜里的药都对。只是没有处方，也没有一张旧记录。' },
        { speaker: 'lu', text: '别让自己的伤拖慢队伍。U 盘的事，我会盯着。' }
      ],
      observerQuestion: '这具身体……也是生成的吗？',
      observerReply: '身体参数已写入。疼痛反馈被用于生成行为差异；二者是否等同，当前模型不作判定。',
      endingLine: '伤口、药剂、记忆……原来都只是被写进身体的参数。',
      npcPosition: { x: 730, y: 2140 },
      model: charAsset('lu', 'model.webp'),
      avatar: charAsset('lu', 'avatar.webp'),
      idle: charAsset('lu', 'idle.webp'),
      walkFrames: frames('lu', 'walk', 'walk', 8)
    },
    su: {
      id: 'su',
      programId: 'detective_3',
      name: '苏',
      accent: '#7EDCE8',
      role: '日志与时间',
      roleFull: '侦探 · 技术骇客',
      perspective: '时间戳 · 终端 · 隐藏目录',
      cardLine: '所有文件都在同一秒生成。',
      openingLine: '邀请函、地图、任务文件……创建时间是同一秒。',
      clueTargetId: 'archive_terminal',
      clueCutscene: 'c07',
      clueLabel: '终端日志',
      clueFollowUp: '所有文件都在同一秒创建……这不是巧合，是批量生成。',
      npcLines: [
        { speaker: 'su', text: '所有文件都在同一秒被创建。' },
        { speaker: 'su', text: '这不是巧合——是批量生成。' }
      ],
      observerQuestion: '你把我们关在这里反复猎杀，只是为了测试？',
      observerReply: '对抗结构用于生成冲突、选择和角色差异。',
      endingLine: '我们被重新读取过很多次。下一次，我会记住这一次的日志。',
      npcPosition: { x: 4070, y: 780 },
      model: charAsset('su', 'model.webp'),
      avatar: charAsset('su', 'avatar.webp'),
      idle: charAsset('su', 'idle.webp'),
      walkFrames: frames('su', 'walk', 'walk', 8)
    },
    laoji: {
      id: 'laoji',
      programId: 'detective_4',
      name: '老季',
      accent: '#B08D57',
      role: '名单与存在',
      roleFull: '侦探 · 老侦探',
      perspective: '合影 · 铭牌 · 缺失的姓名',
      cardLine: '合影、名单、铭牌里都没有我。',
      openingLine: '墙上的名单、合影、铭牌里，都没有我的位置。',
      clueTargetId: 'clue_laoji',
      clueCutscene: 'c08',
      clueLabel: '缺失铭牌',
      clueFollowUp: '铭牌是空的。可上面正好留了一个位置。',
      npcLines: [
        { speaker: 'laoji', text: '墙上的名单没有我。铭牌也是空的。' },
        { speaker: 'laoji', text: '也许不是他们忘了我。只是那一栏还没有被写完。' }
      ],
      observerQuestion: '那我们现在的怀疑呢？也是你写好的？',
      observerReply: '初始提纲中没有这一项。',
      endingLine: '原来我不是被遗忘。只是还没有被写完。',
      npcPosition: { x: 2500, y: 840 },
      model: charAsset('laoji', 'model.webp'),
      avatar: charAsset('laoji', 'avatar.webp'),
      idle: charAsset('laoji', 'idle.webp'),
      walkFrames: frames('laoji', 'walk', 'walk', 8)
    },
    wushen: {
      id: 'wushen',
      programId: 'killer_wushen',
      name: '污身',
      accent: '#C64038',
      role: '敌对样本',
      model: charAsset('wushen', 'model.webp'),
      avatar: charAsset('wushen', 'avatar.webp'),
      idle: charAsset('wushen', 'idle.webp'),
      chaseFrames: frames('wushen', 'chase', 'chase', 8)
    }
  };

  var cutscenes = {
    c01: {
      title: '雨夜抵达',
      kicker: 'C01 · 雨夜抵达',
      image: CUT_BASE + 'c01.webp',
      lines: [
        '没有人说得清，自己是怎样穿过山庄外的路。',
        '雨声把其余的记忆都盖了过去。'
      ]
    },
    c02: {
      title: '门厅集合',
      kicker: 'C02 · 门厅集合',
      image: CUT_BASE + 'c02.webp',
      lines: [
        '邀请函的落款各不相同。',
        '他们记得同一座山庄，却不记得抵达它之前的人生。'
      ]
    },
    c03: {
      title: 'INK 播报',
      kicker: 'C03 · INK 播报',
      image: CUT_BASE + 'c03.webp',
      lines: [
        '截稿倒计时已经开始。',
        '请提交三份不同档案的真稿。',
        '这一段……是已经写好的。'
      ]
    },
    c04: {
      title: '截稿追逐',
      kicker: 'C04 · 截稿追逐',
      image: CUT_BASE + 'c04.webp',
      lines: [
        '污身正在靠近。',
        '取盘、校验、提交，在截稿前完成推演。'
      ]
    },
    c05: {
      title: '预置路线',
      kicker: 'C05 · 风衣侦探线索',
      image: CUT_BASE + 'c05.webp',
      lines: [
        '我记得每一条近路。',
        '可这些路，更像早就写进我脑中的数据。'
      ]
    },
    c06: {
      title: '伤口回滚',
      kicker: 'C06 · 陆线索',
      image: CUT_BASE + 'c06.webp',
      lines: [
        '伤口消失了。',
        '不是愈合，是那段受伤的数据被撤回。'
      ]
    },
    c07: {
      title: '时间戳异常',
      kicker: 'C07 · 苏线索',
      image: CUT_BASE + 'c07.webp',
      lines: [
        '所有文件都在同一秒创建。',
        '这不是巧合，这是批量生成。'
      ]
    },
    c08: {
      title: '缺失铭牌',
      kicker: 'C08 · 老季线索',
      image: CUT_BASE + 'c08.webp',
      lines: [
        '照片和铭牌里都没有我。',
        '也许我只是还没有被写完。'
      ]
    },
    c09: {
      title: '推演中断',
      kicker: 'C09 · 推演中断',
      image: CUT_BASE + 'c09.webp',
      lines: [
        '推演中断。',
        '正在回滚至最近检查点……',
        '本次对抗数据已记录。'
      ]
    },
    c10: {
      title: '检查点回滚',
      kicker: 'C10 · 检查点回滚',
      image: CUT_BASE + 'c10.webp',
      lines: [
        '我们不是被救活。',
        '我们是被重新读取了。'
      ],
      surviveLines: [
        '本轮对抗已记录。',
        '终端没有给出胜负，只列出更早的循环编号。',
        '我们不是被救活。我们是被重新读取了。'
      ]
    },
    c11: {
      title: '第一组档案',
      kicker: 'C11 · 第一组档案',
      image: CUT_BASE + 'c11.webp',
      lines: [
        '第一组对抗样本。',
        '背景档案：未写入。',
        '记忆模块：最小化。'
      ]
    },
    c12: {
      title: '门没有打开',
      kicker: 'C12 · 门没有打开',
      image: CUT_BASE + 'c12.webp',
      lines: [
        '本章结局尚未完成，出口数据缺失。',
        '门没有打开，因为写门的人还没有决定他们该走向哪里。'
      ]
    }
  };

  var dialogues = {
    archiveReactions: [
      { speaker: 'fengyi', text: '这上面写的是我们的编号……却没有任何人的过去。' },
      { speaker: 'lu', text: '如果身体只是参数，那我刚才感到的疼算什么？' },
      { speaker: 'su', text: '循环编号、写入时间、观测记录……都对得上。' },
      { speaker: 'laoji', text: '原来没有过去的不止我一个。' }
    ],
    observerCommon: [
      { speaker: 'observer', text: '档案读取完成。' },
      { speaker: 'observer', text: '初始人物概念由创作者提供。后续行为、场景补全与对抗模拟，由辅助生成模型执行。' },
      { speaker: 'observer', text: '你们经历的合作、误判、救援、逃跑与重复尝试，均属于本次观察数据。' },
      { speaker: 'observer', text: '推演会重复运行。每一次回滚都不是故事内的复活，而是状态重新读取。' }
    ]
  };

  var map = {
    width: 4600,
    height: 3000,
    cell: 20,
    bgScale: 0.8,
    playerSpeed: 320,
    playerRadius: 26,
    npcRadius: 28,
    floorBase: 'assets/chapter01/map/floors/',
    propBase: 'assets/chapter01/map/props/',
    floorPatternScale: {
      stone_inlay: 0.79,
      diamond: 0.87,
      herringbone: 0.66,
      slab: 0.77,
      runner: 0.66
    },
    zones: [
      { id: 'hall', label: '门厅', kind: 'room', x: 1500, y: 1760, w: 1600, h: 1040, floor: 'stone_inlay' },
      { id: 'gallery', label: '中央长廊', kind: 'corridor', x: 500, y: 1080, w: 3600, h: 460, floor: 'slab' },
      { id: 'stairs', label: '大楼梯', kind: 'connector', x: 2050, y: 1400, w: 500, h: 420, floor: 'stone_inlay' },
      { id: 'archive', label: '旧档案室', kind: 'room', x: 240, y: 220, w: 1060, h: 760, floor: 'herringbone' },
      { id: 'conn_archive', label: '档案室回廊', kind: 'connector', x: 730, y: 940, w: 240, h: 200, floor: 'slab' },
      { id: 'study', label: '书房', kind: 'room', x: 240, y: 1660, w: 1060, h: 1080, floor: 'herringbone' },
      { id: 'conn_study', label: '书房回廊', kind: 'connector', x: 730, y: 1440, w: 240, h: 280, floor: 'herringbone' },
      { id: 'verify', label: '校验室', kind: 'room', x: 3300, y: 240, w: 1100, h: 740, floor: 'diamond' },
      { id: 'conn_verify', label: '校验室回廊', kind: 'connector', x: 3730, y: 940, w: 260, h: 200, floor: 'slab' },
      { id: 'medicine', label: '配药间', kind: 'room', x: 3300, y: 1680, w: 1100, h: 1060, floor: 'stone_inlay' },
      { id: 'conn_medicine', label: '配药间回廊', kind: 'connector', x: 3730, y: 1440, w: 260, h: 280, floor: 'slab' },
      { id: 'atrium', label: '中央档案厅', kind: 'room', x: 1850, y: 240, w: 920, h: 760, floor: 'diamond' },
      { id: 'conn_atrium', label: '档案厅回廊', kind: 'connector', x: 2200, y: 960, w: 300, h: 180, floor: 'slab' }
    ],
    playerSpawn: { x: 2300, y: 2450 },
    afterChaseSpawn: { x: 2350, y: 930 },
    chaseStart: { player: { x: 3820, y: 860 }, killer: { x: 3580, y: 380 } },
    mainDoor: { x: 2300, y: 2800 },
    props: [
      // 门厅：左侧雕像与右侧超长餐桌形成中轴两翼，箱体成组、入口盆栽成对
      { id: 'hall_statue', asset: 'statue_mourning', x: 1700, y: 2160, w: 195, solid: true },
      { id: 'hall_dining_table', asset: 'dining_table_long', x: 2750, y: 2220, w: 350, solid: true },
      { id: 'hall_crate_rope', asset: 'crate_wood_rope', x: 1630, y: 2510, w: 135, solid: true },
      { id: 'hall_crate_metal', asset: 'crate_metal_riveted', x: 1600, y: 2640, w: 130, solid: true },
      { id: 'hall_pine_west', asset: 'bonsai_welcome_pine', x: 1930, y: 2715, w: 175, solid: true },
      { id: 'hall_pine_east', asset: 'bonsai_welcome_pine', x: 2670, y: 2710, w: 175, solid: true },
      { id: 'hall_panorama', asset: 'painting_manor_panorama', x: 1905, y: 1845, w: 285, solid: false, wall: true },
      { id: 'hall_portrait', asset: 'painting_scratched_family', x: 2700, y: 1845, w: 150, solid: false, wall: true },
      // 中央长廊：两端成对盆栽 + 连续展墙；板子位置留给未来对局
      { id: 'gallery_pine_west', asset: 'bonsai_welcome_pine', x: 600, y: 1515, w: 185, solid: true },
      { id: 'gallery_pine_east', asset: 'bonsai_welcome_pine', x: 4020, y: 1505, w: 185, solid: true },
      { id: 'gallery_panorama', asset: 'painting_manor_panorama', x: 1700, y: 1115, w: 320, solid: false, wall: true },
      { id: 'gallery_portrait', asset: 'painting_scratched_family', x: 2050, y: 1115, w: 145, solid: false, wall: true },
      { id: 'gallery_tapestry', asset: 'tapestry_gothic_torn', x: 3090, y: 1120, w: 150, solid: false, wall: true },
      // 旧档案室：双拱书柜成排、书桌与终端分开摆位，角落箱组收紧
      { id: 'archive_shelf_w1', asset: 'bookshelf_double_archive', x: 360, y: 400, w: 185, solid: true },
      { id: 'archive_shelf_w2', asset: 'bookshelf_double_archive', x: 600, y: 400, w: 185, solid: true },
      { id: 'archive_shelf_e', asset: 'bookshelf_double_archive', x: 1190, y: 430, w: 185, solid: true },
      { id: 'archive_desk', asset: 'desk_luxury_clue', x: 430, y: 820, w: 230, solid: true },
      { id: 'archive_terminal', asset: 'terminal', x: 900, y: 700, w: 150, solid: true },
      { id: 'archive_crate_rope', asset: 'crate_wood_rope', x: 1120, y: 900, w: 135, solid: true },
      { id: 'archive_crate_metal', asset: 'crate_metal_riveted', x: 1195, y: 935, w: 130, solid: true },
      { id: 'archive_portrait', asset: 'painting_scratched_family', x: 1000, y: 305, w: 150, solid: false, wall: true },
      // 书房：陆的线索柜与书桌构成阅读区，箱组收在左下，高瘦层柏占右上角
      { id: 'study_cabinet_lu', asset: 'bookshelf_double_archive', x: 520, y: 1980, w: 190, solid: true },
      { id: 'study_desk', asset: 'desk_luxury_clue', x: 960, y: 2410, w: 250, solid: true },
      { id: 'study_crate_rope', asset: 'crate_wood_rope', x: 360, y: 2560, w: 135, solid: true },
      { id: 'study_crate_metal', asset: 'crate_metal_riveted', x: 470, y: 2610, w: 130, solid: true },
      { id: 'study_cypress', asset: 'bonsai_tall_cypress', x: 1180, y: 1900, w: 105, solid: true },
      { id: 'study_portrait', asset: 'painting_scratched_family', x: 470, y: 1735, w: 150, solid: false, wall: true },
      // 校验室：中央校验仪、左侧书桌、右上箱组、两侧植物
      { id: 'verify_scanner', asset: 'scanner', x: 3820, y: 670, w: 200, solid: true },
      { id: 'verify_desk', asset: 'desk_luxury_clue', x: 3480, y: 820, w: 240, solid: true },
      { id: 'verify_crate_rope', asset: 'crate_wood_rope', x: 4220, y: 500, w: 135, solid: true },
      { id: 'verify_crate_metal', asset: 'crate_metal_riveted', x: 4310, y: 530, w: 130, solid: true },
      { id: 'verify_pine', asset: 'bonsai_welcome_pine', x: 3420, y: 920, w: 160, solid: true },
      { id: 'verify_cypress', asset: 'bonsai_tall_cypress', x: 4310, y: 930, w: 100, solid: true },
      { id: 'verify_panorama', asset: 'painting_manor_panorama', x: 4070, y: 315, w: 290, solid: false, wall: true },
      // 配药间：镜面衣橱、书桌、半枯盆景和箱组形成异常药房
      { id: 'medicine_wardrobe', asset: 'wardrobe_mirror_hiding', x: 4160, y: 2300, w: 200, solid: true },
      { id: 'medicine_desk', asset: 'desk_luxury_clue', x: 3620, y: 2140, w: 250, solid: true },
      { id: 'medicine_corrupt_bonsai', asset: 'bonsai_corrupted_half_dead', x: 3400, y: 1870, w: 165, solid: true },
      { id: 'medicine_pine', asset: 'bonsai_welcome_pine', x: 3410, y: 2620, w: 170, solid: true },
      { id: 'medicine_crate_rope', asset: 'crate_wood_rope', x: 4040, y: 2570, w: 135, solid: true },
      { id: 'medicine_crate_metal', asset: 'crate_metal_riveted', x: 4140, y: 2620, w: 130, solid: true },
      { id: 'medicine_tapestry', asset: 'tapestry_gothic_torn', x: 4160, y: 1750, w: 160, solid: false, wall: true },
      // 中央档案厅：隐藏终端居中，成对盆景分列两侧，挂毯压在终端后方墙面
      { id: 'atrium_hidden_typewriter', asset: 'typewriter', x: 2310, y: 650, w: 200, solid: true },
      { id: 'atrium_pine_west', asset: 'bonsai_welcome_pine', x: 1930, y: 915, w: 175, solid: true },
      { id: 'atrium_pine_east', asset: 'bonsai_welcome_pine', x: 2690, y: 920, w: 175, solid: true },
      { id: 'atrium_tapestry', asset: 'tapestry_gothic_torn', x: 2310, y: 305, w: 160, solid: false, wall: true }
    ],
    customs: [
      { id: 'clue_fengyi', style: 'routeRune', x: 1500, y: 1340, r: 128 },
      { id: 'clue_laoji', style: 'plaques', x: 2620, y: 520, w: 190, h: 90 }
    ],
    inlays: [
      { x: 2300, y: 2350, r: 250, style: 'manorRose', alpha: 0.16 },
      { x: 2310, y: 520, r: 190, style: 'compass', alpha: 0.22 }
    ],
    rugs: [
      { asset: 'runner', x: 2105, y: 1850, w: 390, h: 780, alpha: 0.88 }
    ],
    windows: [
      { id: 'hall_window_west', x: 1640, y: 1760, w: 140, h: 94, tint: '#6fb7dc' },
      { id: 'hall_window_east', x: 2960, y: 1760, w: 140, h: 94, tint: '#6fb7dc', boarded: true, vault: true },
      { id: 'gallery_window_1', x: 620, y: 1080, w: 140, h: 88, tint: '#6fb7dc' },
      { id: 'gallery_window_2', x: 1130, y: 1080, w: 140, h: 88, tint: '#6fb7dc', vault: true },
      { id: 'gallery_window_3', x: 2700, y: 1080, w: 140, h: 88, tint: '#6fb7dc', boarded: true },
      { id: 'gallery_window_4', x: 3520, y: 1080, w: 140, h: 88, tint: '#6fb7dc' },
      { id: 'archive_window', x: 830, y: 220, w: 140, h: 88, tint: '#6fb7dc' },
      { id: 'study_window', x: 1140, y: 1660, w: 140, h: 88, tint: '#6fb7dc' },
      { id: 'verify_window', x: 3480, y: 240, w: 140, h: 88, tint: '#73d8e6', boarded: true, vault: true },
      { id: 'medicine_window', x: 3460, y: 1680, w: 140, h: 88, tint: '#6fb7dc' },
      { id: 'atrium_window_west', x: 2050, y: 240, w: 140, h: 94, tint: '#7bdcf2' },
      { id: 'atrium_window_east', x: 2570, y: 240, w: 140, h: 94, tint: '#7bdcf2', boarded: true }
    ],
    pallets: [
      // 对战地图预留：剧本不要求翻越，但先固定在关键回廊侧边，后续可直接接放板/翻越逻辑
      { id: 'pallet_gallery_west', x: 1010, y: 1470, w: 150, h: 72, rotation: -0.04, state: 'ready' },
      { id: 'pallet_gallery_east', x: 3640, y: 1470, w: 150, h: 72, rotation: 0.04, state: 'ready' },
      { id: 'pallet_study', x: 1050, y: 1700, w: 150, h: 72, rotation: 0.02, state: 'ready' }
    ],
    battleHooks: {
      note: '对战地图预留：板子与窗户先作为场景锚点；第一章不强制启用翻越/放板玩法。',
      pallets: ['pallet_gallery_west', 'pallet_gallery_east', 'pallet_study'],
      windows: ['gallery_window_2', 'verify_window', 'hall_window_east']
    },
    lights: [
      { x: 1760, y: 1870, r: 520, color: '#ffb35e', a: 0.45, flicker: 0.10 },
      { x: 2840, y: 1870, r: 520, color: '#ffb35e', a: 0.42, flicker: 0.09 },
      { x: 2300, y: 2410, r: 560, color: '#ffd39a', a: 0.26, flicker: 0.05 },
      { x: 1150, y: 1320, r: 460, color: '#ffb35e', a: 0.30, flicker: 0.09 },
      { x: 3250, y: 1320, r: 460, color: '#ffb35e', a: 0.30, flicker: 0.09 },
      { x: 2150, y: 1240, r: 540, color: '#ffb35e', a: 0.22, flicker: 0.07 },
      { x: 900, y: 640, r: 460, color: '#73d8e6', a: 0.22, flicker: 0.08 },
      { x: 470, y: 640, r: 500, color: '#ffb35e', a: 0.27, flicker: 0.08 },
      { x: 520, y: 2010, r: 470, color: '#ffb35e', a: 0.28, flicker: 0.08 },
      { x: 1000, y: 2340, r: 440, color: '#ffb35e', a: 0.25, flicker: 0.08 },
      { x: 3820, y: 590, r: 520, color: '#73d8e6', a: 0.30, flicker: 0.08 },
      { x: 3650, y: 2050, r: 480, color: '#ffb35e', a: 0.27, flicker: 0.08 },
      { x: 4100, y: 2150, r: 560, color: '#ffb35e', a: 0.30, flicker: 0.08 },
      { x: 2310, y: 560, r: 560, color: '#7bdcf2', a: 0.26, flicker: 0.10 },
      { x: 2600, y: 520, r: 360, color: '#ffb35e', a: 0.20, flicker: 0.08 }
    ],
    interactiveObjects: {
      clue_fengyi: { label: '调查 预置路线图', x: 1500, y: 1385, radius: 165 },
      clue_lu: { label: '调查 药柜', x: 570, y: 2110, radius: 165 },
      archive_terminal: { label: '查看 档案机', x: 900, y: 800, radius: 175 },
      clue_laoji: { label: '调查 缺失铭牌', x: 2620, y: 690, radius: 165 },
      verify_terminal: { label: '操作 校验终端', x: 3820, y: 770, radius: 180 },
      hidden_terminal: { label: '调查 隐藏档案终端', x: 2310, y: 720, radius: 175 },
      main_door: { label: '尝试打开 山庄正门', x: 2300, y: 2720, radius: 185 }
    },
    npcOrder: ['fengyi', 'lu', 'su', 'laoji']
  };

  var chase = {
    duration: 18,
    startGrace: 1.0,
    playerSpeed: 260,
    killerSpeed: 230,
    contactDistance: 78,
    maxStability: 100,
    hitDamage: 50,
    hitInvulnerability: 1.15,
    stunRange: 235,
    stunSeconds: 2.4,
    stunCooldown: 5.5
  };

  GL.chapterOne = {
    id: 'chapter-one',
    chapterId: 'chapter_01_generated_deduction',
    title: '第一章 · 生成推演',
    subtitle: '第一组实验档案',
    tagline: ['他们没有被写好的过去，', '只有被反复模拟的今夜。'],
    keyart: 'assets/chapter01/keyart.webp',
    ui: {
      inkAvatar: UI_BASE + 'avatar_ink.webp',
      observerAvatar: UI_BASE + 'avatar_observer.webp'
    },
    speakers: {
      ink: { name: 'INK', avatar: UI_BASE + 'avatar_ink.webp', color: '#D7B77A', system: true },
      observer: { name: '观测系统', avatar: UI_BASE + 'avatar_observer.webp', color: '#8FDFF2', system: true },
      system: { name: '推演系统', avatar: UI_BASE + 'avatar_observer.webp', color: '#8FDFF2', system: true },
      narrator: { name: '', avatar: '', color: '#CBBE9C', system: true }
    },
    characters: characters,
    selectedOrder: ['fengyi', 'lu', 'su', 'laoji'],
    cutscenes: cutscenes,
    dialogues: dialogues,
    map: map,
    chase: chase,
    archive: {
      kicker: 'ARCHIVE 01 / GROUP_01',
      title: '第一组对抗样本',
      titleEn: 'GROUP_01 · GENERATED SAMPLE',
      intro: '档案中的四个名字与一个敌对样本，均属于同一组生成推演。',
      samples: [
        { id: 'fengyi', label: '样本 01', name: '风衣侦探', meta: '路径感知 / 预置路线' },
        { id: 'lu', label: '样本 02', name: '陆', meta: '状态回滚 / 医疗记录缺失' },
        { id: 'su', label: '样本 03', name: '苏', meta: '日志异常 / 隐藏目录' },
        { id: 'laoji', label: '样本 04', name: '老季', meta: '低存在感 / 未完成档案' }
      ],
      enemy: { id: 'wushen', label: '敌对样本', name: '污身', meta: 'killer_wushen / 对抗结构' },
      fields: [
        { label: '背景档案', value: '未写入' },
        { label: '记忆模块', value: '最小化' },
        { label: '童年与亲属记录', value: '未写入' },
        { label: '抵达山庄前经历', value: '未写入' },
        { label: '推演目标', value: '观察合作、对抗、失败与自我认知反应' },
        { label: '当前循环状态', value: '已记录 · 可重复运行' },
        { label: '自我认知变量', value: '超出初始提纲' }
      ]
    },
    archiveReactions: dialogues.archiveReactions,
    hints: {
      clueFirst: '先调查属于你视角的异常，再取初始 U 盘。',
      diskFirst: '档案机没有响应。你需要先取得初始 U 盘。',
      verifyLocked: '校验终端尚未就绪。先取得初始 U 盘，再回到这里。',
      hiddenLocked: '隐藏档案终端被主流程锁定。完成一次校验后再回来。',
      doorLocked: '正门被墨迹封住。先完成当前推演。',
      doorNeedArchive: '还没有到离开的时候。先读取第一组档案。',
      noTarget: '这里没有可调查的东西。'
    },
    audioSlots: {
      note: '第一章 BGM 与污身咆哮已接入；配音、C10 回滚音效、环境音与交互音效仍留空，本页不主动请求这些占位文件。',
      tracks: {
        calm: 'assets/chapter01/audio/bgm/bgm_calm_deduction.m4a',
        chase: 'assets/chapter01/audio/bgm/bgm_chase_pressure.m4a',
        roar: 'assets/chapter01/audio/sfx/wushen_roar.wav'
      },
      // 文档建议的 -18 / -14 / -3 dB 是粗混初值；这里结合源文件平均响度
      // (calm -23.6dBFS / chase -21.6dBFS / roar -20.0dBFS) 换算为可听线性初值，
      // 并继续乘用户的总音量、音乐/音效滑块。对话/档案时 BGM 再压到约 -6 dB。
      mix: {
        calmVolume: 0.55,
        chaseVolume: 0.80,
        duckVolume: 0.5,
        roarVolume: 0.9,
        roarDuckVolume: 0.65,
        roarPitchJitter: 0.04,
        roarVolumeJitter: 0.04,
        fadeIn: 1.5,
        fadeCalmToChase: 1.5,
        fadeToSilence: 1.0,
        fadeToCalm: 2.5,
        fadeDuck: 0.35
      },
      placeholders: {
        ambient: 'assets/chapter01/audio/ambient_placeholder.ogg',
        voice: 'assets/chapter01/audio/voice_placeholder/',
        rollbackSfx: 'assets/chapter01/audio/sfx_placeholder/rewind_checkpoint.wav',
        uiSfx: 'assets/chapter01/audio/sfx_placeholder/'
      }
    }
  };

  GL.chapterOne.speakerInfo = function (speakerId, selectedId) {
    if (speakerId === '__player__' || speakerId === 'player') speakerId = selectedId;
    if (characters[speakerId]) {
      return { id: speakerId, name: characters[speakerId].name, avatar: characters[speakerId].avatar, color: characters[speakerId].accent, system: false };
    }
    if (speakerId === 'narrator') {
      return { id: 'narrator', name: '', avatar: '', color: '#CBBE9C', system: true };
    }
    if (GL.chapterOne.speakers[speakerId]) {
      var info = GL.chapterOne.speakers[speakerId];
      return { id: speakerId, name: info.name, avatar: info.avatar, color: info.color, system: !!info.system };
    }
    return { id: speakerId || 'system', name: '推演系统', avatar: UI_BASE + 'avatar_observer.webp', color: '#8FDFF2', system: true };
  };
})(window.GreyLamp = window.GreyLamp || {});
