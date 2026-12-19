(function (GL) {
  'use strict';

  GL.content = {
    meta: {
      name: '灰灯山庄',
      enName: 'GREY LAMP MANOR',
      version: '0.4.2',
      edition: 'GENERAL RELEASE · CHAPTER 01'
    },

    modes: {
      story: {
        id: 'story',
        title: '剧情模式',
        en: 'STORY',
        status: '章节选择',
        description: '沿手稿中的推演路线推进，完成当前章节后解锁后续残稿。',
        meta: '五章走向 · 第一章可游玩',
        route: 'chapters'
      },
      competitive: {
        id: 'competitive',
        title: '自由模式 · 竞技',
        en: 'FREE MATCH',
        status: '可进入',
        description: '1 名恶灵对阵 4 名侦探。在截稿前提交三份真稿，或把对局拖入倒计时。',
        meta: '1 vs 4 · 7:00 截稿',
        launch: {
          mode: 'competitive',
          durationSec: 420,
          killer: 1,
          detectives: 4,
          archives: 5,
          requiredSubmissions: 3
        }
      }
    },

    story: {
      mapImage: 'assets/launcher/bg/kv_manuscript_board.webp',
      archiveLabel: '灰灯山庄 / 第一组实验档案',
      defaultChapterId: 'chapter-01',
      chapters: [
        {
          id: 'chapter-01',
          number: 1,
          label: '第一章',
          title: '第一章 · 生成推演',
          status: 'current',
          statusLabel: '当前可进入',
          eyebrow: 'CHAPTER 01 · 当前可进入',
          description: '选择侦探，进入第一章的章节推演。',
          cta: '进入推演',
          accessible: true,
          x: 47.9,
          y: 66.7
        },
        {
          id: 'chapter-02',
          number: 2,
          label: '第二章',
          title: '第二章',
          status: 'locked',
          statusLabel: '尚未解锁',
          eyebrow: 'CHAPTER 02 · 尚未解锁',
          description: '完成当前章节后，解锁后续残稿。',
          cta: '尚未解锁',
          accessible: false,
          x: 40,
          y: 50.2
        },
        {
          id: 'chapter-03',
          number: 3,
          label: '第三章',
          title: '第三章',
          status: 'locked',
          statusLabel: '尚未解锁',
          eyebrow: 'CHAPTER 03 · 尚未解锁',
          description: '完成当前章节后，解锁后续残稿。',
          cta: '尚未解锁',
          accessible: false,
          x: 54.6,
          y: 33.8
        },
        {
          id: 'chapter-04',
          number: 4,
          label: '第四章',
          title: '第四章',
          status: 'locked',
          statusLabel: '尚未解锁',
          eyebrow: 'CHAPTER 04 · 尚未解锁',
          description: '完成当前章节后，解锁后续残稿。',
          cta: '尚未解锁',
          accessible: false,
          x: 62.5,
          y: 45.7
        },
        {
          id: 'chapter-05',
          number: 5,
          label: '第五章',
          title: '第五章',
          status: 'locked',
          statusLabel: '尚未解锁',
          eyebrow: 'CHAPTER 05 · 尚未解锁',
          description: '完成当前章节后，解锁后续残稿。',
          cta: '尚未解锁',
          accessible: false,
          x: 77.2,
          y: 39.5
        }
      ]
    },

    characters: [
      {
        id: 'fengyi',
        programId: 'detective_1',
        fileNo: 'CF-01',
        name: '风衣侦探',
        enName: 'TRENCH COAT',
        role: '侦探 · 行走的地图记忆',
        accent: '#E2C47A',
        image: 'assets/launcher/characters/keyart_fengyi.webp',
        thumb: 'assets/launcher/characters/thumbs/thumb_fengyi.webp',
        summary: '冷静、过目不忘，脑中保存着整座山庄的路径。',
        skillTitle: '复活特性｜随机角落重生',
        skillDesc: '死亡后可利用自身技能绕过客房复活流程，直接出生在地图的随机角落。',
        bio: '头脑冷静的男人，话不多，习惯先观察再行动。他的大脑像一台精密的地图记忆机器，走过的房间、门廊、转角与捷径都会被完整记下。即使被污身击倒，他也能凭借对地形的记忆从山庄某处重新找到方向，而不是按常规路线回到客房。'
      },
      {
        id: 'lu',
        programId: 'detective_2',
        fileNo: 'CF-02',
        name: '陆',
        enName: 'LU',
        role: '侦探 · 前药剂师 / 档案员',
        accent: '#63C7B2',
        image: 'assets/launcher/characters/keyart_lu.webp',
        thumb: 'assets/launcher/characters/thumbs/thumb_lu.webp',
        summary: '曾是药剂师，能在受伤后用技能把自己拉回健康状态。',
        skillTitle: '恢复技能｜受伤转健康',
        skillDesc: '处于受伤状态时发动技能，可恢复至健康状态。',
        bio: '陆曾是一名药剂师，后来成为管理档案与钥匙的人。她习惯把重要文件抱在胸前，冷静、细致，对剂量、药材和身体反应都有近乎本能的判断。面对污身造成的伤口与污染，她比其他人更清楚如何快速处理伤势、重新站稳。'
      },
      {
        id: 'su',
        programId: 'detective_3',
        fileNo: 'CF-03',
        name: '苏',
        enName: 'SU',
        role: '侦探 · 技术骇客',
        accent: '#7EDCE8',
        image: 'assets/launcher/characters/keyart_su.webp',
        thumb: 'assets/launcher/characters/thumbs/thumb_su.webp',
        summary: '天才骇客，用烟雾与终端干扰污身的追捕。',
        skillTitle: '战术技能｜烟雾干扰',
        skillDesc: '释放烟雾弹，干扰污身的视野与追捕节奏，为队友争取转点或操作时间。',
        bio: '苏是骇客天才，长着一张充满阳光感的少年面孔，眼神里却带着多疑与叛逆的戾气。他相信数据、终端和自己的反应，不轻易相信同伴，却总在关键时刻用技术制造破绽。烟雾炸开时，污身的追捕线会被切断，而苏已经带着 U 盘或终端信息消失在走廊尽头。'
      },
      {
        id: 'laoji',
        programId: 'detective_4',
        fileNo: 'CF-04',
        name: '老季',
        enName: 'JI',
        role: '侦探 · 老侦探',
        accent: '#B08D57',
        image: 'assets/launcher/characters/keyart_laoji.webp',
        thumb: 'assets/launcher/characters/thumbs/thumb_laoji.webp',
        summary: '存在感稀薄的老人，能短暂隐身并混淆污身视野。',
        skillTitle: '隐匿技能｜短暂隐身',
        skillDesc: '短时间隐去身形或制造模糊残影，混淆污身的视野与判断。',
        bio: '老季年过半百，总是穿着磨旧的长外套，拄着手杖、抱着文件，安静得像走廊里的旧家具。他不抢眼，也很少解释自己的过去——因为草稿里本就没有写清。危急时，他的身影会像褪色墨迹一样变淡，让污身难以判断他究竟在哪里。'
      },
      {
        id: 'wushen',
        programId: 'killer_wushen',
        fileNo: 'CF-05',
        name: '污身',
        enName: 'THE INKBOUND',
        role: '恶灵 · 恶念聚合体',
        accent: '#C64038',
        image: 'assets/launcher/characters/keyart_wushen.webp',
        thumb: 'assets/launcher/characters/thumbs/thumb_wushen.webp',
        summary: '由侦探们的恶念与手稿碎片聚合而成，以猎杀侦探为唯一本能。',
        skillTitle: '阵营定位｜1 名恶灵 · 对阵 4 名侦探',
        skillDesc: '在竞技模式中固定担任恶灵，通过追击、击倒、毁盘与改写校验结果拖住侦探的截稿进度。',
        bio: '它没有可考证的身世，也不是某一个被写下的人。作者把侦探的阴暗面写得太用力，那些冷漠、多疑、暴戾与傲慢便脱离角色，和未完成的手稿碎片一起汇成流动的黑墨。污身不稳定、充满攻击性，存在的目标直接而明确：阻止侦探完稿，并杀死他们。',
        note: '污身是副本中的固定恶灵身份，不参与侦探之间的身份轮换。'
      }
    ],

    keyGroups: [
      {
        id: 'move',
        label: '移动',
        keys: [
          { action: 'moveUp', slot: 0, label: '上移' },
          { action: 'moveDown', slot: 0, label: '下移' },
          { action: 'moveLeft', slot: 0, label: '左移' },
          { action: 'moveRight', slot: 0, label: '右移' }
        ]
      },
      {
        id: 'interact',
        label: '交互 / 破译 / 提交',
        keys: [{ action: 'interact', slot: 0, label: '交互 / 破译 / 提交' }]
      },
      {
        id: 'drop',
        label: '丢弃 U 盘',
        keys: [{ action: 'drop', slot: 0, label: '丢弃 U 盘' }]
      },
      {
        id: 'boardOrAction',
        label: '板窗 / 翻越',
        keys: [
          { action: 'boardOrAction', slot: 0, label: '板窗 / 翻越（主键）' },
          { action: 'boardOrAction', slot: 1, label: '板窗 / 翻越（备用）' }
        ]
      },
      {
        id: 'submit',
        label: '选择文件甲 / 乙',
        keys: [
          { action: 'submitFileA', slot: 0, label: '选择文件甲' },
          { action: 'submitFileB', slot: 0, label: '选择文件乙' }
        ]
      },
      {
        id: 'cancel',
        label: '取消 / 返回 / 暂停',
        keys: [{ action: 'cancel', slot: 0, label: '取消 / 返回 / 暂停' }]
      },
      {
        id: 'mute',
        label: '静音',
        keys: [{ action: 'mute', slot: 0, label: '静音' }]
      },
      {
        id: 'help',
        label: '帮助',
        keys: [{ action: 'help', slot: 0, label: '帮助' }]
      }
    ],

    actionLabels: {
      moveUp: '上移',
      moveDown: '下移',
      moveLeft: '左移',
      moveRight: '右移',
      interact: '交互 / 破译 / 提交',
      drop: '丢弃 U 盘',
      boardOrAction: '板窗 / 翻越',
      submitFileA: '选择文件甲',
      submitFileB: '选择文件乙',
      cancel: '取消 / 返回 / 暂停',
      mute: '静音',
      help: '帮助'
    },

    defaultKeys: {
      moveUp: ['KeyW', 'ArrowUp'],
      moveDown: ['KeyS', 'ArrowDown'],
      moveLeft: ['KeyA', 'ArrowLeft'],
      moveRight: ['KeyD', 'ArrowRight'],
      interact: ['KeyE'],
      drop: ['KeyQ'],
      boardOrAction: ['Space', 'KeyF'],
      submitFileA: ['Digit1'],
      submitFileB: ['Digit2'],
      cancel: ['Escape'],
      mute: ['KeyM'],
      help: ['F1']
    },

    keyAlternateLabels: {
      moveUp: '↑',
      moveDown: '↓',
      moveLeft: '←',
      moveRight: '→'
    }
  };
})(window.GreyLamp = window.GreyLamp || {});
