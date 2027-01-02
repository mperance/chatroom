// Auto-generated offline-safe manifest for 《三角舟行动》 (file:/// compatible)
window.SAIL_GAME_MANIFEST = {
  "project": "sail-raiders",
  "version": "pxl-truepixel-v2",
  "artStack": "uilianks/pxl + patch-gg/pixelfx (0% AI diffusion)",
  "generatedAt": "2027-01-02T05:16:15.040Z",
  "counts": {
    "shipClasses": 11,
    "shipDirSprites": 44,
    "islands": 12,
    "monsters": 6,
    "props": 114,
    "goods": 29,
    "modules": 32,
    "portraits": 10,
    "vfx": 47
  },
  "ships": [
    {
      "id": "ship_skiff",
      "pack": "delta_rigs_and_skiff",
      "name": "轻木帆艇",
      "tier": 1,
      "armorTier": 1,
      "role": "player",
      "price": 800,
      "hp": 115,
      "armor": 0.05,
      "speed": 130,
      "turn": 2.9,
      "reqShipyardLv": 0,
      "grid": [
        4,
        3
      ],
      "armoryGrid": [
        3,
        3
      ],
      "desc": "【1级白船 · 1级甲】最轻最脆的入门帆艇，航速最慢，应急与跑刀专用",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/ship_skiff_e.png",
          "w": 52,
          "h": 44
        },
        "se": {
          "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/ship_skiff_se.png",
          "w": 52,
          "h": 44
        },
        "s": {
          "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/ship_skiff_s.png",
          "w": 46,
          "h": 46
        },
        "n": {
          "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/ship_skiff_n.png",
          "w": 46,
          "h": 46
        }
      },
      "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/ship_skiff_e.png",
      "w": 52,
      "h": 44
    },
    {
      "id": "ship_sloop",
      "pack": "ships_player",
      "name": "翡翠轻帆船",
      "tier": 2,
      "armorTier": 2,
      "role": "player",
      "price": 3200,
      "hp": 175,
      "armor": 0.12,
      "speed": 142,
      "turn": 2.75,
      "reqShipyardLv": 0,
      "grid": [
        5,
        4
      ],
      "armoryGrid": [
        4,
        3
      ],
      "desc": "【2级绿船 · 2级甲】开局赠送 2 艘小绿船！可抵挡 1 级白弹，前期过渡主力",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_player/sprites/ship_sloop_e.png",
          "w": 60,
          "h": 50
        },
        "se": {
          "file": "assets/pxl/out/ships_player/sprites/ship_sloop_se.png",
          "w": 60,
          "h": 50
        },
        "s": {
          "file": "assets/pxl/out/ships_player/sprites/ship_sloop_s.png",
          "w": 50,
          "h": 50
        },
        "n": {
          "file": "assets/pxl/out/ships_player/sprites/ship_sloop_n.png",
          "w": 50,
          "h": 50
        }
      },
      "file": "assets/pxl/out/ships_player/sprites/ship_sloop_e.png",
      "w": 60,
      "h": 50
    },
    {
      "id": "ship_merchant",
      "pack": "ships_player",
      "name": "重壳铁杉商船",
      "tier": 3,
      "armorTier": 3,
      "role": "player",
      "price": 14000,
      "hp": 290,
      "armor": 0.22,
      "speed": 172,
      "turn": 2.4,
      "reqShipyardLv": 0,
      "grid": [
        6,
        4
      ],
      "armoryGrid": [
        4,
        3
      ],
      "desc": "【3级蓝船 · 3级甲】3 级硬甲大幅免疫 1~2 级低阶弹药，航速迅捷、稳健推进",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_player/sprites/ship_merchant_e.png",
          "w": 74,
          "h": 62
        },
        "se": {
          "file": "assets/pxl/out/ships_player/sprites/ship_merchant_se.png",
          "w": 74,
          "h": 62
        },
        "s": {
          "file": "assets/pxl/out/ships_player/sprites/ship_merchant_s.png",
          "w": 60,
          "h": 62
        },
        "n": {
          "file": "assets/pxl/out/ships_player/sprites/ship_merchant_n.png",
          "w": 60,
          "h": 62
        }
      },
      "file": "assets/pxl/out/ships_player/sprites/ship_merchant_e.png",
      "w": 74,
      "h": 62
    },
    {
      "id": "ship_clipper",
      "pack": "ships_bonus",
      "name": "极速飞剪快船",
      "tier": 3,
      "armorTier": 3,
      "role": "player",
      "price": 18000,
      "hp": 230,
      "armor": 0.2,
      "speed": 180,
      "turn": 2.95,
      "reqShipyardLv": 0,
      "grid": [
        6,
        4
      ],
      "armoryGrid": [
        4,
        3
      ],
      "desc": "【3级蓝船 · 3级甲】高机动突击剪帆艇，航速名列前茅，中前期搜撤利器",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_clipper_e.png",
          "w": 76,
          "h": 60
        },
        "se": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_clipper_se.png",
          "w": 76,
          "h": 60
        },
        "s": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_clipper_s.png",
          "w": 56,
          "h": 60
        },
        "n": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_clipper_n.png",
          "w": 56,
          "h": 60
        }
      },
      "file": "assets/pxl/out/ships_bonus/sprites/ship_clipper_e.png",
      "w": 76,
      "h": 60
    },
    {
      "id": "ship_frigate",
      "pack": "ships_player",
      "name": "皇家重装护卫舰",
      "tier": 4,
      "armorTier": 4,
      "role": "player",
      "price": 55000,
      "hp": 390,
      "armor": 0.32,
      "speed": 206,
      "turn": 2.8,
      "reqShipyardLv": 1,
      "grid": [
        7,
        5
      ],
      "armoryGrid": [
        5,
        3
      ],
      "desc": "【4级紫船 · 4级甲 · 全海极速之王！】最高航速 206 + 4 级重甲免疫低级子弹！",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_player/sprites/ship_frigate_e.png",
          "w": 82,
          "h": 66
        },
        "se": {
          "file": "assets/pxl/out/ships_player/sprites/ship_frigate_se.png",
          "w": 82,
          "h": 66
        },
        "s": {
          "file": "assets/pxl/out/ships_player/sprites/ship_frigate_s.png",
          "w": 64,
          "h": 66
        },
        "n": {
          "file": "assets/pxl/out/ships_player/sprites/ship_frigate_n.png",
          "w": 64,
          "h": 66
        }
      },
      "file": "assets/pxl/out/ships_player/sprites/ship_frigate_e.png",
      "w": 82,
      "h": 66
    },
    {
      "id": "ship_galleon",
      "pack": "ships_player",
      "name": "传奇黄金巨帆舰",
      "tier": 5,
      "armorTier": 5,
      "role": "player",
      "price": 165000,
      "hp": 560,
      "armor": 0.44,
      "speed": 176,
      "turn": 2.25,
      "reqShipyardLv": 2,
      "grid": [
        8,
        5
      ],
      "armoryGrid": [
        5,
        4
      ],
      "desc": "【5级金船 · 5级甲】黄金 5 级重甲令 1~4 级子弹难以破甲，兼具 176 高航速！",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_player/sprites/ship_galleon_e.png",
          "w": 90,
          "h": 74
        },
        "se": {
          "file": "assets/pxl/out/ships_player/sprites/ship_galleon_se.png",
          "w": 90,
          "h": 74
        },
        "s": {
          "file": "assets/pxl/out/ships_player/sprites/ship_galleon_s.png",
          "w": 70,
          "h": 74
        },
        "n": {
          "file": "assets/pxl/out/ships_player/sprites/ship_galleon_n.png",
          "w": 70,
          "h": 74
        }
      },
      "file": "assets/pxl/out/ships_player/sprites/ship_galleon_e.png",
      "w": 90,
      "h": 74
    },
    {
      "id": "ship_leviathan",
      "pack": "ships_bonus",
      "name": "黑曜龙骨战列舰",
      "tier": 6,
      "armorTier": 6,
      "role": "player",
      "price": 450000,
      "hp": 820,
      "armor": 0.58,
      "speed": 156,
      "turn": 2,
      "reqShipyardLv": 3,
      "grid": [
        9,
        6
      ],
      "armoryGrid": [
        6,
        4
      ],
      "desc": "【6级红船 · 6级终极重甲】全海最硬 6 级神甲，非 6 级红弹难以碎甲，造价高达 450K！",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_leviathan_e.png",
          "w": 94,
          "h": 76
        },
        "se": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_leviathan_se.png",
          "w": 94,
          "h": 76
        },
        "s": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_leviathan_s.png",
          "w": 74,
          "h": 76
        },
        "n": {
          "file": "assets/pxl/out/ships_bonus/sprites/ship_leviathan_n.png",
          "w": 74,
          "h": 76
        }
      },
      "file": "assets/pxl/out/ships_bonus/sprites/ship_leviathan_e.png",
      "w": 94,
      "h": 76
    },
    {
      "id": "ship_pirate",
      "pack": "ships_rival",
      "name": "骷髅海盗船",
      "tier": 2,
      "armorTier": 2,
      "role": "rival",
      "hp": 210,
      "speed": 165,
      "turn": 2.6,
      "desc": "2~3级甲嗜血海盗船，机动敏捷且配备实装火炮与火药",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_pirate_e.png",
          "w": 76,
          "h": 62
        },
        "se": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_pirate_se.png",
          "w": 76,
          "h": 62
        },
        "s": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_pirate_s.png",
          "w": 60,
          "h": 62
        },
        "n": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_pirate_n.png",
          "w": 60,
          "h": 62
        }
      },
      "file": "assets/pxl/out/ships_rival/sprites/ship_pirate_e.png",
      "w": 76,
      "h": 62
    },
    {
      "id": "ship_ironclad",
      "pack": "ships_rival",
      "name": "蒸汽铁甲猎舰",
      "tier": 4,
      "armorTier": 4,
      "role": "rival",
      "hp": 420,
      "speed": 162,
      "turn": 2.1,
      "desc": "4~5级厚甲蒸汽猎舰，低级子弹几乎无法破甲，需高穿弹药迎战",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ironclad_e.png",
          "w": 80,
          "h": 64
        },
        "se": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ironclad_se.png",
          "w": 80,
          "h": 64
        },
        "s": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ironclad_s.png",
          "w": 62,
          "h": 64
        },
        "n": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ironclad_n.png",
          "w": 62,
          "h": 64
        }
      },
      "file": "assets/pxl/out/ships_rival/sprites/ship_ironclad_e.png",
      "w": 80,
      "h": 64
    },
    {
      "id": "ship_ghost",
      "pack": "ships_rival",
      "name": "幽灵风暴舰",
      "tier": 5,
      "armorTier": 5,
      "role": "rival",
      "hp": 560,
      "speed": 184,
      "turn": 2.5,
      "desc": "5~6级甲深海幽灵旗舰，极高航速与紫金重炮压制，残骸产出珍稀高阶装",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ghost_e.png",
          "w": 84,
          "h": 68
        },
        "se": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ghost_se.png",
          "w": 84,
          "h": 68
        },
        "s": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ghost_s.png",
          "w": 66,
          "h": 68
        },
        "n": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_ghost_n.png",
          "w": 66,
          "h": 68
        }
      },
      "file": "assets/pxl/out/ships_rival/sprites/ship_ghost_e.png",
      "w": 84,
      "h": 68
    },
    {
      "id": "ship_raider",
      "pack": "ships_rival",
      "name": "暗影走私快艇",
      "tier": 3,
      "armorTier": 3,
      "role": "rival",
      "hp": 220,
      "speed": 202,
      "turn": 3,
      "desc": "3~4级甲极速劫掠快艇，202 极速紧咬撤离商船",
      "dirs": {
        "e": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_raider_e.png",
          "w": 66,
          "h": 54
        },
        "se": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_raider_se.png",
          "w": 66,
          "h": 54
        },
        "s": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_raider_s.png",
          "w": 52,
          "h": 54
        },
        "n": {
          "file": "assets/pxl/out/ships_rival/sprites/ship_raider_n.png",
          "w": 52,
          "h": 54
        }
      },
      "file": "assets/pxl/out/ships_rival/sprites/ship_raider_e.png",
      "w": 66,
      "h": 54
    }
  ],
  "islands": [
    {
      "id": "port_sunhaven",
      "pack": "islands",
      "name": "晨光自由港",
      "zone": "nw_7",
      "region": "nw_7",
      "x": 1420,
      "y": 1180,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_firstmate",
      "greeting": "欢迎来到[7]号晨光自由港！九宫格四角仅出没 1~2 级轻船，积攒装备再向四正中危与正中核心区挺进！",
      "desc": "[7号出生角] 新手安全港 · 盛产朗姆酒与丝绸，仅1~2级船",
      "file": "assets/pxl/out/islands/sprites/port_sunhaven.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_ironforge",
      "pack": "islands",
      "name": "铁锚蒸汽港",
      "zone": "nw_7",
      "region": "nw_7",
      "x": 2780,
      "y": 1820,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_shipwright",
      "greeting": "哈哈！想换高阶重甲战船闯进正中[5]号核心禁区吗？铁锚船坞给你把装备拉满！",
      "desc": "[7号出生角] 蒸汽船坞港 · 盛产皇家金锭，紧邻4/8/5航道枢纽",
      "file": "assets/pxl/out/islands/sprites/port_ironforge.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_frost",
      "pack": "islands",
      "name": "极冰白鲸港",
      "zone": "n_8",
      "region": "n_8",
      "x": 5380,
      "y": 1340,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_frost_warden",
      "greeting": "极地海风刺骨！正北[8]号极冰峡常年出没 3~4 级精锐战船，往南就是 5~6 级核心龙渊区！",
      "desc": "[8号中危区] 极冰贸易港 · 盛产万年极寒冰与龙涎香，3~4级船",
      "file": "assets/pxl/out/islands/sprites/port_frost.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_sakura",
      "pack": "islands_mega",
      "name": "樱花东方港",
      "zone": "ne_9",
      "region": "ne_9",
      "x": 8940,
      "y": 1260,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_firstmate",
      "greeting": "樱花漫天飞舞的[9]号东方出生港！这里仅出没 1~2 级轻船，往西[8]或往南[6]即可挑战 3~4 级强敌！",
      "desc": "[9号出生角] 东方绯红宝塔港 · 盛产锦缎丝与青花瓷，仅1~2级船",
      "file": "assets/pxl/out/islands_mega/sprites/port_sakura.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_spice",
      "pack": "islands",
      "name": "翡翠香料岛",
      "zone": "w_4",
      "region": "w_4",
      "x": 1980,
      "y": 3580,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_spice_merchant",
      "greeting": "正西[4]号翡翠香料海可是 3~4 级战船的必争商道！再往东一步就直插中央[5]号核心禁区！",
      "desc": "[4号中危区] 热带香料集市 · 盛产番红花与咖啡豆，3~4级船",
      "file": "assets/pxl/out/islands/sprites/port_spice.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "landmark_shipwreck",
      "pack": "islands",
      "name": "龙渊沉船核心礁",
      "zone": "core_5",
      "region": "core_5",
      "x": 5400,
      "y": 3560,
      "dockRadius": 0,
      "islandRadius": 108,
      "npc": "npc_ghost_captain",
      "greeting": "敢闯入九宫格正中[5]号核心禁区的船长，准备好直面 5~6 级重甲旗舰与深海霸主吧！",
      "desc": "[5号核心禁区] 全图中心终极宝库 · 5~6级红金强舰与海怪霸主盘踞！",
      "file": "assets/pxl/out/islands/sprites/landmark_shipwreck.png",
      "w": 134,
      "h": 102
    },
    {
      "id": "port_volcano_outpost",
      "pack": "islands_mega",
      "name": "火山黑曜哨站",
      "zone": "core_5",
      "region": "core_5",
      "x": 6460,
      "y": 4140,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_shipwright",
      "greeting": "你竟杀进了中央[5]号核心禁区的黑曜哨站！这里遍地 5~6 级重甲战船，高价值残骸与大红也在核心区等着勇者！",
      "desc": "[5号核心禁区] 核心前哨堡垒 · 5~6级终极险地补给与销赃点",
      "file": "assets/pxl/out/islands_mega/sprites/port_volcano_outpost.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_blackmarket",
      "pack": "islands",
      "name": "骷髅黑市堡",
      "zone": "e_6",
      "region": "e_6",
      "x": 8420,
      "y": 3260,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_blackmarket",
      "greeting": "嘘……[6]号正东黑礁海聚集着大批 3~4 级海盗猎舰，往西就是 5~6 级中央核心区，满载大红可就近撤离！",
      "desc": "[6号中危区] 黑礁地下黑市 · 违禁魔药与高危销赃，3~4级船",
      "file": "assets/pxl/out/islands/sprites/port_blackmarket.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_tortuga",
      "pack": "islands_mega",
      "name": "海盗王自由城",
      "zone": "e_6",
      "region": "e_6",
      "x": 9380,
      "y": 4180,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_blackmarket",
      "greeting": "欢迎来到[6]号海盗王自由城！整备好 4 级以上穿甲弹再冲向正中[5]号龙渊核心区吧！",
      "desc": "[6号中危区] 传奇海盗堡垒 · 3~4级重装海盗集结地",
      "file": "assets/pxl/out/islands_mega/sprites/port_tortuga.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_oasis",
      "pack": "islands_mega",
      "name": "黄金沙丘港",
      "zone": "sw_1",
      "region": "sw_1",
      "x": 1660,
      "y": 5920,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_spice_merchant",
      "greeting": "欢迎来到[1]号西南沙丘出生角！周围仅出没 1~2 级轻船，安全稳健、随时可就近绿色灯塔撤离！",
      "desc": "[1号出生角] 沙漠穹顶绿洲港 · 盛产番红花与星图，仅1~2级船",
      "file": "assets/pxl/out/islands_mega/sprites/port_oasis.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_mistisle",
      "pack": "islands_mega",
      "name": "迷雾翡翠港",
      "zone": "s_2",
      "region": "s_2",
      "x": 5380,
      "y": 5860,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_raft_hermit",
      "greeting": "透过[2]号正南迷雾海的星象望远镜，正北方向就是全海最凶险的[5]号核心禁区！这里出没 3~4 级战舰！",
      "desc": "[2号中危区] 迷雾观星古港 · 盛产远古星图与咖啡，3~4级船",
      "file": "assets/pxl/out/islands_mega/sprites/port_mistisle.png",
      "w": 162,
      "h": 126
    },
    {
      "id": "port_coralbay",
      "pack": "islands_mega",
      "name": "珊瑚珍珠湾",
      "zone": "se_3",
      "region": "se_3",
      "x": 8940,
      "y": 5880,
      "dockRadius": 245,
      "islandRadius": 126,
      "npc": "npc_spice_merchant",
      "greeting": "欢迎来到[3]号东南珊瑚出生角！碧蓝泻湖中仅有 1~2 级轻船，备足弹药再向北[6]或向西[2]进军吧！",
      "desc": "[3号出生角] 热带珊瑚泻湖港 · 盛产蜜酒与蓝鳍鱼，仅1~2级船",
      "file": "assets/pxl/out/islands_mega/sprites/port_coralbay.png",
      "w": 162,
      "h": 126
    }
  ],
  "monsters": [
    {
      "id": "monster_kraken",
      "name": "深海海盗章鱼王",
      "zone": "danger",
      "hp": 520,
      "file": "assets/pxl/out/sea_life/sprites/monster_kraken.png",
      "w": 90,
      "h": 78
    },
    {
      "id": "kraken_tentacle",
      "name": "章鱼王触手",
      "zone": "danger",
      "hp": 90,
      "file": "assets/pxl/out/sea_life/sprites/kraken_tentacle.png",
      "w": 30,
      "h": 34
    },
    {
      "id": "monster_serpent",
      "name": "翡翠海龙王",
      "zone": "danger",
      "hp": 460,
      "file": "assets/pxl/out/sea_life/sprites/monster_serpent.png",
      "w": 90,
      "h": 74
    },
    {
      "id": "monster_frostcrab",
      "name": "极冰水晶巨蟹王",
      "zone": "frost",
      "hp": 490,
      "file": "assets/pxl/out/arctic_expansion/sprites/monster_frostcrab.png",
      "w": 76,
      "h": 58
    },
    {
      "id": "monster_lavaturtle",
      "name": "熔岩火山海龙龟",
      "zone": "danger",
      "hp": 560,
      "file": "assets/pxl/out/gauntlet_and_trident/sprites/monster_lavaturtle.png",
      "w": 76,
      "h": 64
    },
    {
      "id": "monster_whale_phantom",
      "name": "幽灵星海巨鲸王",
      "zone": "danger",
      "hp": 580,
      "file": "assets/pxl/out/spectral_finale/sprites/monster_whale_phantom.png",
      "w": 78,
      "h": 60
    }
  ],
  "props": [
    {
      "id": "prop_loot_cluster",
      "name": "漂浮沉船宝货堆",
      "file": "assets/pxl/out/sea_life/sprites/prop_loot_cluster.png",
      "w": 36,
      "h": 30
    },
    {
      "id": "prop_coral_reef",
      "name": "热带珊瑚礁群",
      "file": "assets/pxl/out/sea_life/sprites/prop_coral_reef.png",
      "w": 50,
      "h": 34
    },
    {
      "id": "prop_storm_spires",
      "name": "风暴火山尖岩",
      "file": "assets/pxl/out/sea_life/sprites/prop_storm_spires.png",
      "w": 54,
      "h": 46
    },
    {
      "id": "prop_harbor_buoy",
      "name": "海上撤离灯塔浮标",
      "file": "assets/pxl/out/sea_life/sprites/prop_harbor_buoy.png",
      "w": 32,
      "h": 44
    },
    {
      "id": "prop_barrel_mine",
      "name": "漂浮黑火药水雷",
      "file": "assets/pxl/out/sea_life/sprites/prop_barrel_mine.png",
      "w": 24,
      "h": 24
    },
    {
      "id": "prop_ice_floe",
      "name": "极地晶莹浮冰",
      "file": "assets/pxl/out/sea_life/sprites/prop_ice_floe.png",
      "w": 46,
      "h": 30
    },
    {
      "id": "prop_wreck_hull",
      "name": "沉船龙骨残骸",
      "file": "assets/pxl/out/sea_life/sprites/prop_wreck_hull.png",
      "w": 50,
      "h": 36
    },
    {
      "id": "prop_message_bottle",
      "name": "奇遇漂流瓶",
      "file": "assets/pxl/out/sea_life/sprites/prop_message_bottle.png",
      "w": 24,
      "h": 24
    },
    {
      "id": "prop_whale_tail",
      "name": "极地白鲸跃浪尾",
      "file": "assets/pxl/out/extras/sprites/prop_whale_tail.png",
      "w": 48,
      "h": 36
    },
    {
      "id": "prop_windmill_blades",
      "name": "香料岛旋转风车翼",
      "file": "assets/pxl/out/extras/sprites/prop_windmill_blades.png",
      "w": 46,
      "h": 46
    },
    {
      "id": "title_emblem",
      "name": "黄金船锚双炮纹章",
      "file": "assets/pxl/out/extras/sprites/title_emblem.png",
      "w": 74,
      "h": 36
    },
    {
      "id": "badge_crew_gunner",
      "name": "炮手大副徽章",
      "file": "assets/pxl/out/extras/sprites/badge_crew_gunner.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "badge_crew_trader",
      "name": "黄金精算师徽章",
      "file": "assets/pxl/out/extras/sprites/badge_crew_trader.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "badge_crew_navigator",
      "name": "老海狼领航员徽章",
      "file": "assets/pxl/out/extras/sprites/badge_crew_navigator.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "badge_crew_engineer",
      "name": "蒸汽船匠徽章",
      "file": "assets/pxl/out/extras/sprites/badge_crew_engineer.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "prop_supply_raft",
      "name": "荒海木筏补给驿站",
      "file": "assets/pxl/out/story_props/sprites/prop_supply_raft.png",
      "w": 68,
      "h": 52
    },
    {
      "id": "prop_lighthouse_rock",
      "name": "航道中继灯塔礁",
      "file": "assets/pxl/out/story_props/sprites/prop_lighthouse_rock.png",
      "w": 44,
      "h": 56
    },
    {
      "id": "prop_ghost_buoy",
      "name": "风暴边界鬼灯浮标",
      "file": "assets/pxl/out/story_props/sprites/prop_ghost_buoy.png",
      "w": 28,
      "h": 40
    },
    {
      "id": "icon_coin_pixel",
      "name": "像素金币",
      "file": "assets/pxl/out/story_props/sprites/icon_coin_pixel.png",
      "w": 18,
      "h": 18
    },
    {
      "id": "wonder_turtle_isle",
      "name": "万年巨龟浮岛",
      "file": "assets/pxl/out/story_wonders/sprites/wonder_turtle_isle.png",
      "w": 66,
      "h": 54
    },
    {
      "id": "wonder_mermaid_rock",
      "name": "人鱼海螺歌礁",
      "file": "assets/pxl/out/story_wonders/sprites/wonder_mermaid_rock.png",
      "w": 56,
      "h": 52
    },
    {
      "id": "wonder_sea_obelisk",
      "name": "远古海神碑",
      "file": "assets/pxl/out/story_wonders/sprites/wonder_sea_obelisk.png",
      "w": 48,
      "h": 60
    },
    {
      "id": "prop_floating_lanterns",
      "name": "海面祈愿水灯群",
      "file": "assets/pxl/out/story_wonders/sprites/prop_floating_lanterns.png",
      "w": 42,
      "h": 32
    },
    {
      "id": "prop_dolphin_pod",
      "name": "跃浪蓝海豚群",
      "file": "assets/pxl/out/story_wonders/sprites/prop_dolphin_pod.png",
      "w": 46,
      "h": 30
    },
    {
      "id": "wonder_volcano_arch",
      "name": "风暴火山拱礁",
      "file": "assets/pxl/out/story_wonders/sprites/wonder_volcano_arch.png",
      "w": 62,
      "h": 54
    },
    {
      "id": "flag_sunhaven",
      "name": "晨光商盟金日旗",
      "file": "assets/pxl/out/flags_emblems/sprites/flag_sunhaven.png",
      "w": 26,
      "h": 18
    },
    {
      "id": "flag_emerald",
      "name": "翡翠香料商帮旗",
      "file": "assets/pxl/out/flags_emblems/sprites/flag_emerald.png",
      "w": 26,
      "h": 18
    },
    {
      "id": "flag_crimson",
      "name": "绯红骷髅劫掠旗",
      "file": "assets/pxl/out/flags_emblems/sprites/flag_crimson.png",
      "w": 26,
      "h": 18
    },
    {
      "id": "flag_royal",
      "name": "皇家蓝金狮冠旗",
      "file": "assets/pxl/out/flags_emblems/sprites/flag_royal.png",
      "w": 26,
      "h": 18
    },
    {
      "id": "flag_ghost",
      "name": "幽灵青焰诡秘旗",
      "file": "assets/pxl/out/flags_emblems/sprites/flag_ghost.png",
      "w": 26,
      "h": 18
    },
    {
      "id": "flag_dragon",
      "name": "碧海龙王传世旗",
      "file": "assets/pxl/out/flags_emblems/sprites/flag_dragon.png",
      "w": 26,
      "h": 18
    },
    {
      "id": "fort_pirate_bastion",
      "name": "骷髅海盗炮台要塞",
      "file": "assets/pxl/out/sea_fort/sprites/fort_pirate_bastion.png",
      "w": 80,
      "h": 66
    },
    {
      "id": "prop_treasure_vault",
      "name": "黄金秘宝浮标箱",
      "file": "assets/pxl/out/sea_fort/sprites/prop_treasure_vault.png",
      "w": 36,
      "h": 34
    },
    {
      "id": "rank_novice",
      "name": "见习船长银锚徽",
      "file": "assets/pxl/out/portraits_extra/sprites/rank_novice.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "rank_captain",
      "name": "黄金船长舵轮徽",
      "file": "assets/pxl/out/portraits_extra/sprites/rank_captain.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "rank_tycoon",
      "name": "碧海大亨翠金星徽",
      "file": "assets/pxl/out/portraits_extra/sprites/rank_tycoon.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "rank_seaking",
      "name": "传奇海王皇冠徽",
      "file": "assets/pxl/out/portraits_extra/sprites/rank_seaking.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "medal_victory",
      "name": "秘宝宗师金杯徽",
      "file": "assets/pxl/out/portraits_extra/sprites/medal_victory.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "prop_harbor_tug",
      "name": "港口引航小汽艇",
      "file": "assets/pxl/out/harbor_deco/sprites/prop_harbor_tug.png",
      "w": 40,
      "h": 32
    },
    {
      "id": "prop_seagull_post",
      "name": "海鸥信使木桩",
      "file": "assets/pxl/out/harbor_deco/sprites/prop_seagull_post.png",
      "w": 34,
      "h": 42
    },
    {
      "id": "prop_mermaid_statue",
      "name": "晨光海神女神像",
      "file": "assets/pxl/out/fleet_and_treasures/sprites/prop_mermaid_statue.png",
      "w": 46,
      "h": 58
    },
    {
      "id": "badge_escort_fleet",
      "name": "护航舰队提督徽章",
      "file": "assets/pxl/out/fleet_and_treasures/sprites/badge_escort_fleet.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "prop_gauntlet_bell",
      "name": "海王试炼战钟碑",
      "file": "assets/pxl/out/gauntlet_and_trident/sprites/prop_gauntlet_bell.png",
      "w": 54,
      "h": 60
    },
    {
      "id": "prop_wandering_bazaar",
      "name": "月光黑帆流动集市舰",
      "file": "assets/pxl/out/moonlight_bazaar/sprites/prop_wandering_bazaar.png",
      "w": 78,
      "h": 66
    },
    {
      "id": "prop_sunken_ship_arch",
      "name": "沉船古骨拱门",
      "file": "assets/pxl/out/sonar_and_landmarks/sprites/prop_sunken_ship_arch.png",
      "w": 62,
      "h": 50
    },
    {
      "id": "prop_sea_shrine",
      "name": "碧海风铃灯笼龛",
      "file": "assets/pxl/out/sonar_and_landmarks/sprites/prop_sea_shrine.png",
      "w": 50,
      "h": 52
    },
    {
      "id": "prop_octopus_idol",
      "name": "深海章鱼海妖石雕",
      "file": "assets/pxl/out/sonar_and_landmarks/sprites/prop_octopus_idol.png",
      "w": 46,
      "h": 50
    },
    {
      "id": "prop_polar_beacon",
      "name": "极冰水晶灯柱",
      "file": "assets/pxl/out/sonar_and_landmarks/sprites/prop_polar_beacon.png",
      "w": 46,
      "h": 54
    },
    {
      "id": "badge_grand_voyager",
      "name": "百九宗师黄金罗盘徽",
      "file": "assets/pxl/out/sonar_and_landmarks/sprites/badge_grand_voyager.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "pet_macaw",
      "name": "伴航金刚鹦鹉·波利",
      "file": "assets/pxl/out/companions_and_charm/sprites/pet_macaw.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "pet_seadragon",
      "name": "翡翠迷你海龙宝宝",
      "file": "assets/pxl/out/companions_and_charm/sprites/pet_seadragon.png",
      "w": 28,
      "h": 26
    },
    {
      "id": "pet_ghostcat",
      "name": "月光幽灵小黑猫",
      "file": "assets/pxl/out/companions_and_charm/sprites/pet_ghostcat.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "fig_lion",
      "name": "黄金狮王船首像",
      "file": "assets/pxl/out/companions_and_charm/sprites/fig_lion.png",
      "w": 30,
      "h": 30
    },
    {
      "id": "fig_mermaid",
      "name": "碧海人鱼船首像",
      "file": "assets/pxl/out/companions_and_charm/sprites/fig_mermaid.png",
      "w": 30,
      "h": 30
    },
    {
      "id": "fig_kraken",
      "name": "深海海妖船首像",
      "file": "assets/pxl/out/companions_and_charm/sprites/fig_kraken.png",
      "w": 30,
      "h": 30
    },
    {
      "id": "prop_sky_balloon",
      "name": "碧海邮递热气球",
      "file": "assets/pxl/out/companions_and_charm/sprites/prop_sky_balloon.png",
      "w": 44,
      "h": 56
    },
    {
      "id": "prop_penguins",
      "name": "浮冰小企鹅三口之家",
      "file": "assets/pxl/out/companions_and_charm/sprites/prop_penguins.png",
      "w": 38,
      "h": 30
    },
    {
      "id": "prop_regatta_boat",
      "name": "港湾悠闲小帆艇",
      "file": "assets/pxl/out/companions_and_charm/sprites/prop_regatta_boat.png",
      "w": 34,
      "h": 32
    },
    {
      "id": "prop_cursed_coffer",
      "name": "传说神话漂浮宝匣",
      "file": "assets/pxl/out/companions_and_charm/sprites/prop_cursed_coffer.png",
      "w": 32,
      "h": 30
    },
    {
      "id": "prop_fishing_bobber",
      "name": "复古红白垂钓木浮标",
      "file": "assets/pxl/out/fishing_trophies/sprites/prop_fishing_bobber.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "fish_sun_koi",
      "name": "晨光金锦鲤",
      "file": "assets/pxl/out/fishing_trophies/sprites/fish_sun_koi.png",
      "w": 38,
      "h": 30
    },
    {
      "id": "fish_emerald_marlin",
      "name": "翡翠旗鱼王",
      "file": "assets/pxl/out/fishing_trophies/sprites/fish_emerald_marlin.png",
      "w": 44,
      "h": 28
    },
    {
      "id": "fish_aurora_whale",
      "name": "极光水晶幼鲸鱼灯",
      "file": "assets/pxl/out/fishing_trophies/sprites/fish_aurora_whale.png",
      "w": 42,
      "h": 30
    },
    {
      "id": "fish_abyss_angler",
      "name": "深渊提灯鮟鱇王",
      "file": "assets/pxl/out/fishing_trophies/sprites/fish_abyss_angler.png",
      "w": 40,
      "h": 32
    },
    {
      "id": "badge_master_angler",
      "name": "碧海金竿垂钓宗师徽",
      "file": "assets/pxl/out/fishing_trophies/sprites/badge_master_angler.png",
      "w": 32,
      "h": 32
    },
    {
      "id": "prop_treasure_x",
      "name": "黄金「X」沉船藏宝环礁",
      "file": "assets/pxl/out/harbor_festival/sprites/prop_treasure_x.png",
      "w": 38,
      "h": 30
    },
    {
      "id": "prop_sea_turtle_family",
      "name": "碧海绿海龟母子群",
      "file": "assets/pxl/out/harbor_festival/sprites/prop_sea_turtle_family.png",
      "w": 38,
      "h": 30
    },
    {
      "id": "prop_jelly_lantern_reef",
      "name": "月光荧光水母珊瑚花礁",
      "file": "assets/pxl/out/harbor_festival/sprites/prop_jelly_lantern_reef.png",
      "w": 40,
      "h": 36
    },
    {
      "id": "prop_royal_archway",
      "name": "晨光黄金凯旋海门",
      "file": "assets/pxl/out/harbor_festival/sprites/prop_royal_archway.png",
      "w": 58,
      "h": 46
    },
    {
      "id": "prop_starlight_bell",
      "name": "极光星海祈福钟塔",
      "file": "assets/pxl/out/spectral_finale/sprites/prop_starlight_bell.png",
      "w": 38,
      "h": 44
    },
    {
      "id": "prop_ghost_lantern_boat",
      "name": "幽灵提灯引路小舟",
      "file": "assets/pxl/out/spectral_finale/sprites/prop_ghost_lantern_boat.png",
      "w": 36,
      "h": 28
    },
    {
      "id": "badge_abyss_legend",
      "name": "双百二十宗师海皇冠徽",
      "file": "assets/pxl/out/spectral_finale/sprites/badge_abyss_legend.png",
      "w": 32,
      "h": 32
    },
    {
      "id": "prop_harbor_crane",
      "name": "铁锚蒸汽黄金吊机礁",
      "file": "assets/pxl/out/living_harbors/sprites/prop_harbor_crane.png",
      "w": 38,
      "h": 42
    },
    {
      "id": "prop_spice_bazaar_boat",
      "name": "翡翠香料彩篷花船",
      "file": "assets/pxl/out/living_harbors/sprites/prop_spice_bazaar_boat.png",
      "w": 38,
      "h": 30
    },
    {
      "id": "prop_ice_narwhal_arch",
      "name": "极冰独角鲸水晶门",
      "file": "assets/pxl/out/living_harbors/sprites/prop_ice_narwhal_arch.png",
      "w": 46,
      "h": 40
    },
    {
      "id": "prop_skull_totem_flame",
      "name": "骷髅黑市鬼火图腾柱",
      "file": "assets/pxl/out/living_harbors/sprites/prop_skull_totem_flame.png",
      "w": 36,
      "h": 44
    },
    {
      "id": "prop_aurora_jelly_swarm",
      "name": "极光彩翼水母花群",
      "file": "assets/pxl/out/living_harbors/sprites/prop_aurora_jelly_swarm.png",
      "w": 38,
      "h": 30
    },
    {
      "id": "prop_golden_compass_monument",
      "name": "碧海中央黄金罗盘神坛",
      "file": "assets/pxl/out/living_harbors/sprites/prop_golden_compass_monument.png",
      "w": 42,
      "h": 44
    },
    {
      "id": "prop_harbor_arch_banner",
      "name": "晨光欢庆彩旗凯旋门",
      "file": "assets/pxl/out/harbor_celebration/sprites/prop_harbor_arch_banner.png",
      "w": 48,
      "h": 30
    },
    {
      "id": "prop_golden_anchor_shrine",
      "name": "碧海黄金船锚祈福坛",
      "file": "assets/pxl/out/harbor_celebration/sprites/prop_golden_anchor_shrine.png",
      "w": 38,
      "h": 42
    },
    {
      "id": "disc_coral_palace",
      "name": "世界发现物 · 沉没珊瑚贝壳神殿",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_coral_palace.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "disc_sunken_buddha",
      "name": "世界发现物 · 东方海禅金佛礁",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_sunken_buddha.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "disc_aurora_spire",
      "name": "世界发现物 · 极北星穹冰晶塔",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_aurora_spire.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "disc_leviathan_rib",
      "name": "世界发现物 · 远古巨兽白骨峡",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_leviathan_rib.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "disc_pyramid",
      "name": "世界发现物 · 沉没太阳金字塔",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_pyramid.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "disc_atlantis",
      "name": "世界发现物 · 亚特兰蒂斯水晶门",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_atlantis.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "disc_ghost_bell",
      "name": "世界发现物 · 迷雾断桥古钟礁",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_ghost_bell.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "disc_obsidian_crown",
      "name": "世界发现物 · 火山熔岩王座礁",
      "file": "assets/pxl/out/world_discoveries/sprites/disc_obsidian_crown.png",
      "w": 58,
      "h": 52
    },
    {
      "id": "prop_wreck_crate_std",
      "name": "漂浮残骸补给箱",
      "file": "assets/pxl/out/delta_red_treasures/sprites/prop_wreck_crate_std.png",
      "w": 38,
      "h": 34
    },
    {
      "id": "prop_wreck_crate_elite",
      "name": "精英铁箍军械残骸箱",
      "file": "assets/pxl/out/delta_red_treasures/sprites/prop_wreck_crate_elite.png",
      "w": 44,
      "h": 38
    },
    {
      "id": "prop_wreck_crate_boss",
      "name": "传奇红金沉船秘宝残骸",
      "file": "assets/pxl/out/delta_red_treasures/sprites/prop_wreck_crate_boss.png",
      "w": 52,
      "h": 46
    },
    {
      "id": "ammo_t1",
      "name": "1级黑火药",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/ammo_t1.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "ammo_t2",
      "name": "2级精炼火药",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/ammo_t2.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "ammo_t3",
      "name": "3级蓝焰火药",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/ammo_t3.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "ammo_t4",
      "name": "4级紫晶火药",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/ammo_t4.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "ammo_t5",
      "name": "5级黄金爆裂粉",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/ammo_t5.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "ammo_t6",
      "name": "6级龙炎红火药",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/ammo_t6.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "ammo_t7",
      "name": "7级虹光弑神弹",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/ammo_t7.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "pack_t1",
      "name": "1级帆布轻舱袋",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/pack_t1.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "pack_t2",
      "name": "2级橡木商旅舱",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/pack_t2.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "pack_t3",
      "name": "3级铁箍远洋舱",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/pack_t3.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "pack_t4",
      "name": "4级秘银扩容巨舱",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/pack_t4.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "pack_t5",
      "name": "5级皇家黄金大货舱",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/pack_t5.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "pack_t6",
      "name": "6级海皇重型巨舱",
      "file": "assets/pxl/out/delta_packs_ammo/sprites/pack_t6.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "rig_t1",
      "name": "1级木架轻型武装舱",
      "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/rig_t1.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "rig_t2",
      "name": "2级铜箍标准武装舱",
      "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/rig_t2.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "rig_t3",
      "name": "3级精钢海军武装舱",
      "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/rig_t3.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "rig_t4",
      "name": "4级秘银重装弹药舱",
      "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/rig_t4.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "rig_t5",
      "name": "5级皇家黄金军械舱",
      "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/rig_t5.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "rig_t6",
      "name": "6级海皇终极战备舱",
      "file": "assets/pxl/out/delta_rigs_and_skiff/sprites/rig_t6.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "kit_t2",
      "name": "简易木板维修包",
      "file": "assets/pxl/out/tactical_kits_and_gear/sprites/kit_t2.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "kit_t3",
      "name": "海军应急抢修箱",
      "file": "assets/pxl/out/tactical_kits_and_gear/sprites/kit_t3.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "kit_t4",
      "name": "炼金蒸汽维修箱",
      "file": "assets/pxl/out/tactical_kits_and_gear/sprites/kit_t4.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "kit_t5",
      "name": "皇家海神金修箱",
      "file": "assets/pxl/out/tactical_kits_and_gear/sprites/kit_t5.png",
      "w": 34,
      "h": 34
    }
  ],
  "goods": [
    {
      "id": "good_rum",
      "name": "陈酿朗姆酒",
      "size": [
        1,
        2
      ],
      "tag": "饮品",
      "synergy": "紧邻火炮时船员士气+20%装填",
      "file": "assets/pxl/out/items_goods/sprites/good_rum.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_spice",
      "name": "黄金番红花",
      "size": [
        1,
        1
      ],
      "tag": "香料",
      "synergy": "相邻每件不同特产使售价+15%",
      "file": "assets/pxl/out/items_goods/sprites/good_spice.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_silk",
      "name": "皇家锦缎丝",
      "size": [
        2,
        2
      ],
      "tag": "奢侈品",
      "synergy": "远距离跨港运送享双倍溢价",
      "file": "assets/pxl/out/items_goods/sprites/good_silk.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "good_porcelain",
      "name": "青花御瓷瓶",
      "size": [
        2,
        2
      ],
      "tag": "易碎品",
      "synergy": "无伤靠港额外+60%完美品相奖",
      "file": "assets/pxl/out/items_goods/sprites/good_porcelain.png",
      "w": 26,
      "h": 46
    },
    {
      "id": "good_tuna",
      "name": "深海蓝鳍鱼",
      "size": [
        2,
        1
      ],
      "tag": "海鲜",
      "synergy": "贴着「万年极寒冰」保鲜翻2倍价",
      "file": "assets/pxl/out/items_goods/sprites/good_tuna.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "good_ice",
      "name": "万年极寒冰",
      "size": [
        2,
        1
      ],
      "tag": "保鲜",
      "synergy": "上下左右相邻海鲜/饮品售价×2",
      "file": "assets/pxl/out/items_goods/sprites/good_ice.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_coffee",
      "name": "烘焙咖啡豆",
      "size": [
        1,
        1
      ],
      "tag": "提神",
      "synergy": "贴着「疾风副帆」航速额外+12%",
      "file": "assets/pxl/out/items_goods/sprites/good_coffee.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_pearl",
      "name": "巨型夜明珠",
      "size": [
        1,
        2
      ],
      "tag": "珍宝",
      "synergy": "1格超高价值，沉船区极品战利品",
      "file": "assets/pxl/out/items_goods/sprites/good_pearl.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_goldbar",
      "name": "皇家金锭堆",
      "size": [
        2,
        2
      ],
      "tag": "重金",
      "synergy": "超值但较重，吃水增加略降航速",
      "file": "assets/pxl/out/items_goods/sprites/good_goldbar.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "good_contraband",
      "name": "违禁紫魔药",
      "size": [
        2,
        2
      ],
      "tag": "走私",
      "synergy": "黑市暴利5倍，携带会提高悬赏度",
      "file": "assets/pxl/out/items_goods/sprites/good_contraband.png",
      "w": 46,
      "h": 46
    },
    {
      "id": "good_relic",
      "name": "诅咒黄金像",
      "size": [
        2,
        3
      ],
      "tag": "遗物",
      "synergy": "天价古董，但会吸引海怪与幽灵船",
      "file": "assets/pxl/out/items_goods/sprites/good_relic.png",
      "w": 26,
      "h": 46
    },
    {
      "id": "good_chest",
      "name": "满载藏宝箱",
      "size": [
        2,
        3
      ],
      "tag": "传奇",
      "synergy": "【2×3 绝密大红】成功带回安全港直接开箱爆巨款！",
      "file": "assets/pxl/out/items_goods/sprites/good_chest.png",
      "w": 46,
      "h": 46
    },
    {
      "id": "good_dragonscale",
      "name": "海龙翠鳞",
      "size": [
        2,
        2
      ],
      "tag": "小金",
      "synergy": "【小金神材】紧邻珍宝/遗物/大红时，相邻藏品售价暴涨+40%！",
      "file": "assets/pxl/out/items_bonus/sprites/good_dragonscale.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_ambrosia",
      "name": "黄金蜜酒",
      "size": [
        2,
        2
      ],
      "tag": "精蓝",
      "synergy": "紧邻朗姆酒与咖啡豆使其售价各+35%！",
      "file": "assets/pxl/out/items_bonus/sprites/good_ambrosia.png",
      "w": 26,
      "h": 46
    },
    {
      "id": "good_ambergris",
      "name": "极地龙涎香",
      "size": [
        2,
        1
      ],
      "tag": "精蓝",
      "synergy": "紧邻番红花或皇家丝绸时，彼此售价各暴涨+45%！",
      "file": "assets/pxl/out/arctic_expansion/sprites/good_ambergris.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "good_star_chart",
      "name": "远古星图卷轴",
      "size": [
        2,
        2
      ],
      "tag": "精蓝",
      "synergy": "紧邻任意紫/金/红珍宝时，星图售价+45%且全船航速+6%！",
      "file": "assets/pxl/out/fleet_and_treasures/sprites/good_star_chart.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "good_royal_crown",
      "name": "沉没黄金海王冠",
      "size": [
        2,
        3
      ],
      "tag": "大红",
      "synergy": "【2×3 绝密大红】上下左右紧邻的每一件贸易货物售价直接+35%！",
      "file": "assets/pxl/out/fleet_and_treasures/sprites/good_royal_crown.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "good_chalice",
      "name": "海王黄金圣杯",
      "size": [
        2,
        2
      ],
      "tag": "小金",
      "synergy": "【小金圣杯】紧邻朗姆酒或黄金蜜酒时，双方售价各暴涨+45%！",
      "file": "assets/pxl/out/gauntlet_and_trident/sprites/good_chalice.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "good_cat_idol",
      "name": "招财黑猫金偶",
      "size": [
        2,
        2
      ],
      "tag": "史诗紫",
      "synergy": "在舱即享击沉敌舰赏金+15%！紧邻任意2件货物自身售价+40%！",
      "file": "assets/pxl/out/moonlight_bazaar/sprites/good_cat_idol.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "good_siren_harp",
      "name": "人鱼金竖琴",
      "size": [
        2,
        3
      ],
      "tag": "史诗紫",
      "synergy": "携舱每时每刻温柔恢复+3HP/s！紧邻夜明珠/星图/圣杯，双方售价各+40%！",
      "file": "assets/pxl/out/sonar_and_landmarks/sprites/good_siren_harp.png",
      "w": 28,
      "h": 48
    },
    {
      "id": "good_whale_crystal",
      "name": "星海鲸魄晶石",
      "size": [
        2,
        2
      ],
      "tag": "小金",
      "synergy": "【小金晶石】紧邻人鱼竖琴/星图/夜明珠/人鱼星泪，双方售价+45%！",
      "file": "assets/pxl/out/spectral_finale/sprites/good_whale_crystal.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_phoenix_feather",
      "name": "烈焰火凤羽",
      "size": [
        2,
        2
      ],
      "tag": "小金",
      "synergy": "【小金火羽】紧邻海王冠/龙涎香/番红花/大红藏品，双方售价+45%！",
      "file": "assets/pxl/out/living_harbors/sprites/good_phoenix_feather.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_mermaid_tear",
      "name": "人鱼碧蓝星泪",
      "size": [
        1,
        2
      ],
      "tag": "小金",
      "synergy": "【小金星泪】携舱温柔回血+2HP/s！紧邻人鱼竖琴/鲸魄/火凤羽/海洋之泪，双方售价+50%！",
      "file": "assets/pxl/out/harbor_celebration/sprites/good_mermaid_tear.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "good_seawater_filter",
      "name": "海水过滤器",
      "size": [
        3,
        3
      ],
      "tag": "唯一3×3红",
      "synergy": "【唯一 3×3 绝密大红 · 庇护所满级升级必要产物】无法在任何商店购买！仅可在 [5] 核心区击败 Boss 或搜索核心区无人岛摸出！携舱净水续航 +3HP/s，每项庇护所设施升至满级消耗 1 个！",
      "file": "assets/pxl/out/delta_red_treasures/sprites/good_seawater_filter.png",
      "w": 58,
      "h": 58
    },
    {
      "id": "good_ocean_tear",
      "name": "海洋之泪",
      "size": [
        1,
        1
      ],
      "tag": "绝密1格红",
      "synergy": "【1×1 至高绝密大红 · 价值密度之王！】极小1格可直塞秘密保险箱！四邻所有珍宝售价+35%，携舱自带全船航速+8%！",
      "file": "assets/pxl/out/delta_red_treasures/sprites/good_ocean_tear.png",
      "w": 30,
      "h": 30
    },
    {
      "id": "good_atlantis_astrolabe",
      "name": "亚特兰蒂斯黄金浑天仪",
      "size": [
        2,
        3
      ],
      "tag": "大红",
      "synergy": "【2×3 绝密大红】古文明星象仪！携舱测绘视野+200，四邻星图/珍宝售价+30%！",
      "file": "assets/pxl/out/delta_red_treasures/sprites/good_atlantis_astrolabe.png",
      "w": 58,
      "h": 58
    },
    {
      "id": "good_poseidon_statue",
      "name": "海神三叉戟黄金巨像",
      "size": [
        2,
        3
      ],
      "tag": "大红",
      "synergy": "【2×3 绝密大红】海神圣像！携舱全船暴击伤害+15%，四邻货物售价+30%！",
      "file": "assets/pxl/out/delta_red_treasures/sprites/good_poseidon_statue.png",
      "w": 58,
      "h": 58
    },
    {
      "id": "good_dragon_amber",
      "name": "深海巨龙琥珀心",
      "size": [
        2,
        3
      ],
      "tag": "大红",
      "synergy": "【2×3 绝密大红】封印远古龙心的巨型琥珀！紧邻海龙翠鳞/火凤羽双方售价狂涨+45%！",
      "file": "assets/pxl/out/delta_red_treasures/sprites/good_dragon_amber.png",
      "w": 58,
      "h": 58
    },
    {
      "id": "good_golden_flagship",
      "name": "皇家传国金帆船模",
      "size": [
        2,
        3
      ],
      "tag": "大红",
      "synergy": "【2×3 绝密大红】纯金传世船模！紧邻皇家金锭/丝绸/青花瓷使其售价暴涨+40%！",
      "file": "assets/pxl/out/delta_red_treasures/sprites/good_golden_flagship.png",
      "w": 58,
      "h": 58
    }
  ],
  "modules": [
    {
      "id": "mod_cannon",
      "name": "铜制侧舷炮",
      "size": [
        2,
        2
      ],
      "tag": "火炮",
      "synergy": "左右侧舷齐射，贴着火药桶射速+45%",
      "file": "assets/pxl/out/items_modules/sprites/mod_cannon.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "mod_mortar",
      "name": "重型迫击炮",
      "size": [
        3,
        3
      ],
      "tag": "重炮",
      "synergy": "高抛燃烧弹大范围轰炸，重创海怪",
      "file": "assets/pxl/out/items_modules/sprites/mod_mortar.png",
      "w": 46,
      "h": 46
    },
    {
      "id": "mod_scatter",
      "name": "三管葡萄炮",
      "size": [
        2,
        2
      ],
      "tag": "散射",
      "synergy": "近距扇形爆发，专克贴脸海盗船",
      "file": "assets/pxl/out/items_modules/sprites/mod_scatter.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "mod_harpoon",
      "name": "夺宝鱼叉炮",
      "size": [
        3,
        1
      ],
      "tag": "控场",
      "synergy": "命中减速敌船并直接扯落1件浮货！",
      "file": "assets/pxl/out/items_modules/sprites/mod_harpoon.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "mod_powder",
      "name": "黑火药桶",
      "size": [
        1,
        1
      ],
      "tag": "连携",
      "synergy": "相邻火炮射速+45%伤害+25%，小心起火",
      "file": "assets/pxl/out/items_modules/sprites/mod_powder.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_sail",
      "name": "疾风副帆",
      "size": [
        1,
        2
      ],
      "tag": "机动",
      "synergy": "大幅提升满载航速与顺风冲刺爆发",
      "file": "assets/pxl/out/items_modules/sprites/mod_sail.png",
      "w": 26,
      "h": 46
    },
    {
      "id": "mod_armor",
      "name": "铆钉铁甲板",
      "size": [
        1,
        2
      ],
      "tag": "防御",
      "synergy": "船体护甲+45，保护紧邻的易碎青花瓷",
      "file": "assets/pxl/out/items_modules/sprites/mod_armor.png",
      "w": 26,
      "h": 46
    },
    {
      "id": "mod_repair",
      "name": "修船木锤包",
      "size": [
        1,
        1
      ],
      "tag": "续航",
      "synergy": "脱战自动抢修船体并扑灭甲板火焰",
      "file": "assets/pxl/out/items_modules/sprites/mod_repair.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_lantern",
      "name": "驱雾黄金灯",
      "size": [
        1,
        1
      ],
      "tag": "视野",
      "synergy": "驱散风暴与夜海迷雾，提前发现伏兵",
      "file": "assets/pxl/out/items_modules/sprites/mod_lantern.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_compass",
      "name": "行情金罗盘",
      "size": [
        1,
        1
      ],
      "tag": "情报",
      "synergy": "实时高亮全海暴涨港口与稀有沉船点",
      "file": "assets/pxl/out/items_modules/sprites/mod_compass.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_magnet",
      "name": "吸货磁力钩",
      "size": [
        1,
        1
      ],
      "tag": "搜刮",
      "synergy": "打捞浮货范围翻倍，边跑边吸战利品",
      "file": "assets/pxl/out/items_modules/sprites/mod_magnet.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_bell",
      "name": "避煞幽灵铃",
      "size": [
        1,
        1
      ],
      "tag": "秘宝",
      "synergy": "大幅降低诅咒神像与夜海海怪仇恨",
      "file": "assets/pxl/out/items_modules/sprites/mod_bell.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_swivel",
      "name": "铁制回旋小炮",
      "size": [
        2,
        1
      ],
      "tag": "白装",
      "synergy": "【2×1 轻便回旋炮】体积最小、轻松塞进武器库边角！紧邻任意火药弹药盒即享弹药联动加成！",
      "file": "assets/pxl/out/low_tier_weapons/sprites/mod_swivel.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_musket_rack",
      "name": "燧发齐射枪架",
      "size": [
        2,
        2
      ],
      "tag": "白装",
      "synergy": "【2×2 白装近战齐射】一次喷出3发燧发弹丸！紧邻火药弹药或黑火药桶大幅增强近距压制力！",
      "file": "assets/pxl/out/low_tier_weapons/sprites/mod_musket_rack.png",
      "w": 26,
      "h": 46
    },
    {
      "id": "mod_culverin",
      "name": "铸铁长管蛇炮",
      "size": [
        3,
        1
      ],
      "tag": "绿装",
      "synergy": "【3×1 长管远程狙击】超远射程与高速弹道，放风筝压制海盗利器！紧邻火药或望远镜再增伤！",
      "file": "assets/pxl/out/low_tier_weapons/sprites/mod_culverin.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "mod_chain_shot",
      "name": "铁链破帆双子炮",
      "size": [
        2,
        2
      ],
      "tag": "绿装",
      "synergy": "【2×2 控场破帆炮】发射旋转链弹撕裂敌帆并减速32%，追击商船与风筝敌舰神炮！",
      "file": "assets/pxl/out/low_tier_weapons/sprites/mod_chain_shot.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "mod_carronade",
      "name": "短管重击臼炮",
      "size": [
        2,
        2
      ],
      "tag": "蓝装",
      "synergy": "【2×2 蓝装重锤炮】近中距单发重伤并击退敌舰，紧邻高阶火药弹药破甲爆表！",
      "file": "assets/pxl/out/low_tier_weapons/sprites/mod_carronade.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "mod_twin_brass",
      "name": "双联青铜速射炮",
      "size": [
        3,
        2
      ],
      "tag": "蓝装",
      "synergy": "【3×2 蓝装双管重炮】并排双联青铜重炮高速双发齐射，配火药弹药联动堪称中期输出王！",
      "file": "assets/pxl/out/low_tier_weapons/sprites/mod_twin_brass.png",
      "w": 46,
      "h": 46
    },
    {
      "id": "mod_abacus",
      "name": "黄金大算盘",
      "size": [
        1,
        1
      ],
      "tag": "暴利",
      "synergy": "【武器库贸易光环】装入武器库即可令全船卖货收益+10%！紧邻行情金罗盘额外再+8%！",
      "file": "assets/pxl/out/items_bonus/sprites/mod_abacus.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_ram",
      "name": "精钢破浪撞角",
      "size": [
        2,
        1
      ],
      "tag": "冲撞",
      "synergy": "顺风疾驰时直接撞击敌舰造成95点破甲撞伤+强力击退！紧邻疾风副帆/涡轮增压+25%撞伤！",
      "file": "assets/pxl/out/items_bonus/sprites/mod_ram.png",
      "w": 46,
      "h": 26
    },
    {
      "id": "mod_freezer",
      "name": "寒晶冰霜重炮",
      "size": [
        3,
        2
      ],
      "tag": "冰炮",
      "synergy": "【3×2 紫装重冰炮】发射减速42%的寒晶冰锥；武器库紧邻火药桶或海神定风锚符伤害暴增+35%！",
      "file": "assets/pxl/out/arctic_expansion/sprites/mod_freezer.png",
      "w": 48,
      "h": 28
    },
    {
      "id": "mod_flamethrower",
      "name": "希腊火龙炎炮",
      "size": [
        3,
        2
      ],
      "tag": "龙炎",
      "synergy": "【3×2 紫装龙炎重炮】喷射希腊龙炎灼烧敌舰4秒；武器库紧邻火药桶+50%伤害，紧邻铁甲板/望远镜+30%伤害！",
      "file": "assets/pxl/out/fleet_and_treasures/sprites/mod_flamethrower.png",
      "w": 48,
      "h": 28
    },
    {
      "id": "mod_spyglass",
      "name": "提督黄铜望远镜",
      "size": [
        1,
        1
      ],
      "tag": "暴击",
      "synergy": "武器库紧邻的每一门火炮射程+25%且获得+15%暴击率（1.8倍黄金暴击！）",
      "file": "assets/pxl/out/fleet_and_treasures/sprites/mod_spyglass.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "mod_trident",
      "name": "海神三叉戟雷炮",
      "size": [
        4,
        2
      ],
      "tag": "雷炮",
      "synergy": "【4×2 传奇巨型雷炮】发射跳跃电弧连锁攻击最多2艘邻近敌舰！武器库紧邻晶盾仪/金声纳伤害+40%且连锁+1目标！",
      "file": "assets/pxl/out/gauntlet_and_trident/sprites/mod_trident.png",
      "w": 48,
      "h": 28
    },
    {
      "id": "mod_anchor_charm",
      "name": "海神定风锚符",
      "size": [
        1,
        1
      ],
      "tag": "定风",
      "synergy": "完全免疫大漩涡拉扯！船体上限+45HP，武器库紧邻火炮装填射速+18%！",
      "file": "assets/pxl/out/moonlight_bazaar/sprites/mod_anchor_charm.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "mod_sonar_bell",
      "name": "深海寻宝金声纳",
      "size": [
        1,
        1
      ],
      "tag": "声纳",
      "synergy": "按[X]海底寻宝声纳冷却减半至15秒，必浮起高阶可搜索沉船秘宝箱！",
      "file": "assets/pxl/out/sonar_and_landmarks/sprites/mod_sonar_bell.png",
      "w": 28,
      "h": 28
    },
    {
      "id": "mod_soul_cannon",
      "name": "幽灵青焰噬魂魔炮",
      "size": [
        3,
        3
      ],
      "tag": "噬魂",
      "synergy": "【3×3 传奇旗舰巨炮】发射翠青噬魂魔弹并实时吸血18%！武器库紧邻静默海神铃/晶盾仪伤害+45%且吸血飙至30%！",
      "file": "assets/pxl/out/spectral_finale/sprites/mod_soul_cannon.png",
      "w": 38,
      "h": 24
    },
    {
      "id": "mod_prism_laser",
      "name": "天枢聚能激光炮",
      "size": [
        3,
        2
      ],
      "tag": "红武激光",
      "synergy": "【绝密红武 · 3×2 贯穿高能激光炮】庇护所军需工坊 Lv.5 限定制造！发射瞬间贯穿激光束横扫敌舰与 Boss！配 7 级虹光彩弹触发彩虹激光毁灭打击！紧邻火药/望远镜/晶盾仪大幅增伤！",
      "file": "assets/pxl/out/delta_red_treasures/sprites/mod_prism_laser.png",
      "w": 50,
      "h": 34
    },
    {
      "id": "mod_aegis_shield",
      "name": "海神庇护晶盾仪",
      "size": [
        1,
        1
      ],
      "tag": "晶盾",
      "synergy": "赋予全舰+85点可再生碧青晶盾（脱战自动充能吸收炮火与Boss震波！）紧邻铁甲/修船台再+35HP！",
      "file": "assets/pxl/out/living_harbors/sprites/mod_aegis_shield.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_overclock_turbine",
      "name": "蒸汽涡轮增压器",
      "size": [
        1,
        1
      ],
      "tag": "涡轮",
      "synergy": "解锁[Space]顺风疾驰！全船航速+32节、疾驰冷却缩短25%！紧邻疾风副帆/破浪撞角额外+25%撞角巨伤！",
      "file": "assets/pxl/out/harbor_celebration/sprites/mod_overclock_turbine.png",
      "w": 26,
      "h": 26
    },
    {
      "id": "mod_smoke_gen",
      "name": "海雾烟幕发生器",
      "size": [
        2,
        1
      ],
      "tag": "烟幕",
      "synergy": "【解锁 [Q] 海雾烟幕技能】装备在武器库后方可释放大范围海雾烟幕隐身脱战，掩护打血与撤离！",
      "file": "assets/pxl/out/tactical_kits_and_gear/sprites/mod_smoke_gen.png",
      "w": 34,
      "h": 34
    },
    {
      "id": "mod_torpedo_rack",
      "name": "潜航鱼雷水雷架",
      "size": [
        2,
        2
      ],
      "tag": "鱼雷",
      "synergy": "【解锁 [E] 鱼雷水雷技能】装备在武器库后方可投放高爆追踪鱼雷水雷，重创追击敌舰！",
      "file": "assets/pxl/out/tactical_kits_and_gear/sprites/mod_torpedo_rack.png",
      "w": 34,
      "h": 34
    }
  ],
  "portraits": [
    {
      "id": "npc_captain",
      "name": "见习船长",
      "role": "主角形象",
      "file": "assets/pxl/out/portraits/sprites/npc_captain.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_firstmate",
      "name": "红胡子大副",
      "role": "酒馆情报/护航提示",
      "file": "assets/pxl/out/portraits/sprites/npc_firstmate.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_spice_merchant",
      "name": "香料女豪商",
      "role": "翡翠香料岛交易所",
      "file": "assets/pxl/out/portraits/sprites/npc_spice_merchant.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_shipwright",
      "name": "蒸汽船坞长",
      "role": "铁锚港造船与改装",
      "file": "assets/pxl/out/portraits/sprites/npc_shipwright.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_blackmarket",
      "name": "黑市独眼龙",
      "role": "骷髅黑市堡悬赏官",
      "file": "assets/pxl/out/portraits/sprites/npc_blackmarket.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_ghost_captain",
      "name": "幽灵骷髅王",
      "role": "风暴区Boss通缉令",
      "file": "assets/pxl/out/portraits/sprites/npc_ghost_captain.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_frost_warden",
      "name": "极冰港长老白鲸",
      "role": "极冰白鲸港主 · 极地冰贸掌柜",
      "file": "assets/pxl/out/portraits_extra/sprites/npc_frost_warden.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_raft_hermit",
      "name": "木筏补给老波波",
      "role": "荒海木筏驿站 · 补给老水手",
      "file": "assets/pxl/out/portraits_extra/sprites/npc_raft_hermit.png",
      "w": 48,
      "h": 48
    },
    {
      "id": "npc_admiral",
      "name": "皇家总提督·雷恩",
      "role": "海王试炼战钟碑 · 皇家海军总提督",
      "file": "assets/pxl/out/gauntlet_and_trident/sprites/npc_admiral.png",
      "w": 50,
      "h": 50
    },
    {
      "id": "npc_bazaar_cat",
      "name": "黑猫大掌柜·墨墨",
      "role": "月光黑帆流动集市 · 神秘猫商船长",
      "file": "assets/pxl/out/moonlight_bazaar/sprites/npc_bazaar_cat.png",
      "w": 50,
      "h": 50
    }
  ],
  "vfx": {
    "fx_alert_mark": {
      "file": "assets/vfx/fx_alert_mark.png",
      "frames": 20,
      "columns": 5,
      "frameSize": [
        84,
        104
      ],
      "sheetSize": [
        420,
        416
      ],
      "fps": 15,
      "loop": false,
      "pivot": [
        42,
        92
      ]
    },
    "fx_broadside_flash": {
      "file": "assets/vfx/fx_broadside_flash.png",
      "frames": 24,
      "columns": 4,
      "frameSize": [
        160,
        88
      ],
      "sheetSize": [
        640,
        528
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        44,
        82
      ]
    },
    "fx_cannon_shot": {
      "file": "assets/vfx/fx_cannon_shot.png",
      "frames": 25,
      "columns": 4,
      "frameSize": [
        208,
        116
      ],
      "sheetSize": [
        832,
        812
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        48,
        102
      ]
    },
    "fx_cannon_tracer": {
      "file": "assets/vfx/fx_cannon_tracer.png",
      "frames": 18,
      "columns": 2,
      "frameSize": [
        200,
        40
      ],
      "sheetSize": [
        400,
        360
      ],
      "fps": 30,
      "loop": true,
      "pivot": [
        184,
        18
      ]
    },
    "fx_coin_spin": {
      "file": "assets/vfx/fx_coin_spin.png",
      "frames": 24,
      "columns": 5,
      "frameSize": [
        56,
        56
      ],
      "sheetSize": [
        280,
        280
      ],
      "fps": 15,
      "loop": true,
      "pivot": [
        28,
        48
      ]
    },
    "fx_ghost_fireball": {
      "file": "assets/vfx/fx_ghost_fireball.png",
      "frames": 36,
      "columns": 4,
      "frameSize": [
        136,
        56
      ],
      "sheetSize": [
        544,
        504
      ],
      "fps": 30,
      "loop": true,
      "pivot": [
        112,
        28
      ]
    },
    "fx_ghost_lantern": {
      "file": "assets/vfx/fx_ghost_lantern.png",
      "frames": 30,
      "columns": 7,
      "frameSize": [
        80,
        124
      ],
      "sheetSize": [
        560,
        620
      ],
      "fps": 10,
      "loop": true,
      "pivot": [
        40,
        94
      ]
    },
    "fx_hull_hit": {
      "file": "assets/vfx/fx_hull_hit.png",
      "frames": 26,
      "columns": 5,
      "frameSize": [
        300,
        240
      ],
      "sheetSize": [
        1500,
        1440
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        150,
        196
      ]
    },
    "fx_kraken_tentacles": {
      "file": "assets/vfx/fx_kraken_tentacles.png",
      "frames": 23,
      "columns": 4,
      "frameSize": [
        208,
        130
      ],
      "sheetSize": [
        832,
        780
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        104,
        106
      ]
    },
    "fx_loot_beacon": {
      "file": "assets/vfx/fx_loot_beacon.png",
      "frames": 36,
      "columns": 9,
      "frameSize": [
        96,
        176
      ],
      "sheetSize": [
        864,
        704
      ],
      "fps": 15,
      "loop": true,
      "pivot": [
        48,
        162
      ]
    },
    "fx_loot_chest": {
      "file": "assets/vfx/fx_loot_chest.png",
      "frames": 27,
      "columns": 5,
      "frameSize": [
        176,
        112
      ],
      "sheetSize": [
        880,
        672
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        88,
        96
      ]
    },
    "fx_loot_collect": {
      "file": "assets/vfx/fx_loot_collect.png",
      "frames": 15,
      "columns": 4,
      "frameSize": [
        112,
        108
      ],
      "sheetSize": [
        448,
        432
      ],
      "fps": 15,
      "loop": false,
      "pivot": [
        56,
        94
      ]
    },
    "fx_mortar_fireball": {
      "file": "assets/vfx/fx_mortar_fireball.png",
      "frames": 36,
      "columns": 4,
      "frameSize": [
        136,
        56
      ],
      "sheetSize": [
        544,
        504
      ],
      "fps": 30,
      "loop": true,
      "pivot": [
        112,
        28
      ]
    },
    "fx_powder_keg": {
      "file": "assets/vfx/fx_powder_keg.png",
      "frames": 32,
      "columns": 6,
      "frameSize": [
        300,
        240
      ],
      "sheetSize": [
        1800,
        1440
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        150,
        204
      ]
    },
    "fx_ship_fire": {
      "file": "assets/vfx/fx_ship_fire.png",
      "frames": 36,
      "columns": 7,
      "frameSize": [
        72,
        80
      ],
      "sheetSize": [
        504,
        480
      ],
      "fps": 30,
      "loop": true,
      "pivot": [
        36,
        70
      ]
    },
    "fx_ship_repair": {
      "file": "assets/vfx/fx_ship_repair.png",
      "frames": 28,
      "columns": 4,
      "frameSize": [
        256,
        136
      ],
      "sheetSize": [
        1024,
        952
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        128,
        104
      ]
    },
    "fx_ship_sink": {
      "file": "assets/vfx/fx_ship_sink.png",
      "frames": 30,
      "columns": 5,
      "frameSize": [
        360,
        300
      ],
      "sheetSize": [
        1800,
        1800
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        180,
        262
      ]
    },
    "fx_signal_flare": {
      "file": "assets/vfx/fx_signal_flare.png",
      "frames": 30,
      "columns": 7,
      "frameSize": [
        152,
        232
      ],
      "sheetSize": [
        1064,
        1160
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        76,
        226
      ]
    },
    "fx_smokescreen": {
      "file": "assets/vfx/fx_smokescreen.png",
      "frames": 29,
      "columns": 5,
      "frameSize": [
        260,
        176
      ],
      "sheetSize": [
        1300,
        1056
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        130,
        156
      ]
    },
    "fx_storm_cloud": {
      "file": "assets/vfx/fx_storm_cloud.png",
      "frames": 30,
      "columns": 6,
      "frameSize": [
        168,
        176
      ],
      "sheetSize": [
        1008,
        880
      ],
      "fps": 10,
      "loop": true,
      "pivot": [
        84,
        164
      ]
    },
    "fx_storm_lightning": {
      "file": "assets/vfx/fx_storm_lightning.png",
      "frames": 30,
      "columns": 6,
      "frameSize": [
        240,
        264
      ],
      "sheetSize": [
        1440,
        1320
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        120,
        228
      ]
    },
    "sea_bubbles": {
      "file": "assets/vfx/sea_bubbles.png",
      "frames": 30,
      "columns": 6,
      "frameSize": [
        104,
        112
      ],
      "sheetSize": [
        624,
        560
      ],
      "fps": 10,
      "loop": true,
      "pivot": [
        52,
        104
      ]
    },
    "sea_fish_school": {
      "file": "assets/vfx/sea_fish_school.png",
      "frames": 36,
      "columns": 5,
      "frameSize": [
        136,
        80
      ],
      "sheetSize": [
        680,
        640
      ],
      "fps": 10,
      "loop": true,
      "pivot": [
        68,
        40
      ]
    },
    "sea_geyser": {
      "file": "assets/vfx/sea_geyser.png",
      "frames": 29,
      "columns": 6,
      "frameSize": [
        184,
        168
      ],
      "sheetSize": [
        1104,
        840
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        92,
        146
      ]
    },
    "sea_jellyfish": {
      "file": "assets/vfx/sea_jellyfish.png",
      "frames": 32,
      "columns": 7,
      "frameSize": [
        96,
        120
      ],
      "sheetSize": [
        672,
        600
      ],
      "fps": 10,
      "loop": true,
      "pivot": [
        48,
        38
      ]
    },
    "sea_ripples": {
      "file": "assets/vfx/sea_ripples.png",
      "frames": 30,
      "columns": 4,
      "frameSize": [
        136,
        52
      ],
      "sheetSize": [
        544,
        416
      ],
      "fps": 15,
      "loop": true,
      "pivot": [
        68,
        30
      ]
    },
    "sea_seagull": {
      "file": "assets/vfx/sea_seagull.png",
      "frames": 36,
      "columns": 6,
      "frameSize": [
        112,
        80
      ],
      "sheetSize": [
        672,
        480
      ],
      "fps": 15,
      "loop": true,
      "pivot": [
        56,
        40
      ]
    },
    "sea_ship_wake": {
      "file": "assets/vfx/sea_ship_wake.png",
      "frames": 29,
      "columns": 5,
      "frameSize": [
        128,
        72
      ],
      "sheetSize": [
        640,
        432
      ],
      "fps": 24,
      "loop": true,
      "pivot": [
        112,
        36
      ]
    },
    "sea_splash": {
      "file": "assets/vfx/sea_splash.png",
      "frames": 24,
      "columns": 4,
      "frameSize": [
        176,
        100
      ],
      "sheetSize": [
        704,
        600
      ],
      "fps": 10,
      "loop": false,
      "pivot": [
        88,
        78
      ]
    },
    "sea_whirlpool": {
      "file": "assets/vfx/sea_whirlpool.png",
      "frames": 30,
      "columns": 5,
      "frameSize": [
        128,
        84
      ],
      "sheetSize": [
        640,
        504
      ],
      "fps": 10,
      "loop": true,
      "pivot": [
        64,
        42
      ]
    },
    "fx_extraction_beam": {
      "id": "custom/sea-extraction-beam",
      "name": "Sea Extraction Beam",
      "file": "assets/vfx/fx_extraction_beam.png",
      "frames": 24,
      "fps": 16,
      "loop": true,
      "frameSize": [
        112,
        168
      ],
      "sheetSize": [
        672,
        672
      ],
      "pivot": [
        56,
        144
      ],
      "columns": 6
    },
    "fx_boss_shockwave": {
      "id": "custom/sea-boss-shockwave",
      "name": "Sea Boss Shockwave",
      "file": "assets/vfx/fx_boss_shockwave.png",
      "frames": 14,
      "fps": 24,
      "loop": false,
      "frameSize": [
        128,
        96
      ],
      "sheetSize": [
        512,
        384
      ],
      "pivot": [
        64,
        50
      ],
      "columns": 4
    },
    "fx_tailwind_burst": {
      "id": "custom/sea-tailwind-burst",
      "name": "Sea Tailwind Burst",
      "file": "assets/vfx/fx_tailwind_burst.png",
      "frames": 10,
      "fps": 24,
      "loop": false,
      "frameSize": [
        112,
        84
      ],
      "sheetSize": [
        336,
        336
      ],
      "pivot": [
        72,
        42
      ],
      "columns": 3
    },
    "fx_gold_fountain": {
      "id": "custom/sea-gold-fountain",
      "name": "Sea Gold Fountain",
      "file": "assets/vfx/fx_gold_fountain.png",
      "frames": 21,
      "fps": 24,
      "loop": false,
      "frameSize": [
        112,
        96
      ],
      "sheetSize": [
        560,
        480
      ],
      "pivot": [
        56,
        76
      ],
      "columns": 5
    },
    "fx_greek_fire": {
      "id": "custom/sea-greek-fire",
      "name": "Sea Greek Fire",
      "file": "assets/vfx/fx_greek_fire.png",
      "frames": 12,
      "fps": 24,
      "loop": false,
      "frameSize": [
        128,
        72
      ],
      "sheetSize": [
        384,
        288
      ],
      "pivot": [
        22,
        36
      ],
      "columns": 3
    },
    "fx_frost_nova": {
      "id": "custom/sea-frost-nova",
      "name": "Sea Frost Nova",
      "file": "assets/vfx/fx_frost_nova.png",
      "frames": 13,
      "fps": 24,
      "loop": false,
      "frameSize": [
        128,
        96
      ],
      "sheetSize": [
        512,
        384
      ],
      "pivot": [
        64,
        48
      ],
      "columns": 4
    },
    "fx_crit_burst": {
      "id": "custom/sea-crit-burst",
      "name": "Sea Crit Burst",
      "file": "assets/vfx/fx_crit_burst.png",
      "frames": 9,
      "fps": 24,
      "loop": false,
      "frameSize": [
        96,
        96
      ],
      "sheetSize": [
        288,
        288
      ],
      "pivot": [
        48,
        48
      ],
      "columns": 3
    },
    "fx_chain_lightning": {
      "id": "custom/sea-chain-lightning",
      "name": "Sea Chain Lightning",
      "file": "assets/vfx/fx_chain_lightning.png",
      "frames": 10,
      "fps": 24,
      "loop": false,
      "frameSize": [
        112,
        112
      ],
      "sheetSize": [
        448,
        336
      ],
      "pivot": [
        56,
        56
      ],
      "columns": 4
    },
    "fx_bazaar_sparkle": {
      "id": "custom/sea-bazaar-sparkle",
      "name": "Sea Bazaar Sparkle",
      "file": "assets/vfx/fx_bazaar_sparkle.png",
      "frames": 16,
      "fps": 16,
      "loop": true,
      "frameSize": [
        112,
        96
      ],
      "sheetSize": [
        448,
        384
      ],
      "pivot": [
        56,
        68
      ],
      "columns": 4
    },
    "fx_sonar_pulse": {
      "id": "custom/sea-sonar-pulse",
      "name": "Sea Sonar Pulse",
      "file": "assets/vfx/fx_sonar_pulse.png",
      "frames": 14,
      "fps": 24,
      "loop": false,
      "frameSize": [
        144,
        104
      ],
      "sheetSize": [
        576,
        416
      ],
      "pivot": [
        72,
        52
      ],
      "columns": 4
    },
    "fx_fish_catch": {
      "id": "custom/sea-fish-catch",
      "name": "Sea Fish Catch Splash",
      "file": "assets/vfx/fx_fish_catch.png",
      "frames": 13,
      "fps": 24,
      "loop": false,
      "frameSize": [
        112,
        96
      ],
      "sheetSize": [
        448,
        384
      ],
      "pivot": [
        56,
        68
      ],
      "columns": 4
    },
    "fx_treasure_dig": {
      "id": "custom/sea-treasure-dig",
      "name": "Sea Treasure Dig Burst",
      "file": "assets/vfx/fx_treasure_dig.png",
      "frames": 14,
      "fps": 24,
      "loop": false,
      "frameSize": [
        128,
        104
      ],
      "sheetSize": [
        512,
        416
      ],
      "pivot": [
        64,
        70
      ],
      "columns": 4
    },
    "fx_spectral_maelstrom": {
      "id": "custom/sea-spectral-maelstrom",
      "name": "Sea Spectral Maelstrom",
      "file": "assets/vfx/fx_spectral_maelstrom.png",
      "frames": 14,
      "fps": 24,
      "loop": false,
      "frameSize": [
        144,
        108
      ],
      "sheetSize": [
        576,
        432
      ],
      "pivot": [
        72,
        58
      ],
      "columns": 4
    },
    "fx_soul_leech": {
      "id": "custom/sea-soul-leech",
      "name": "Sea Soul Leech Burst",
      "file": "assets/vfx/fx_soul_leech.png",
      "frames": 12,
      "fps": 24,
      "loop": false,
      "frameSize": [
        96,
        96
      ],
      "sheetSize": [
        384,
        288
      ],
      "pivot": [
        48,
        48
      ],
      "columns": 4
    },
    "fx_aegis_shield": {
      "id": "custom/sea-aegis-shield",
      "name": "Sea Aegis Shield Ripple",
      "file": "assets/vfx/fx_aegis_shield.png",
      "frames": 12,
      "fps": 24,
      "loop": false,
      "frameSize": [
        112,
        112
      ],
      "sheetSize": [
        448,
        336
      ],
      "pivot": [
        56,
        56
      ],
      "columns": 4
    },
    "fx_phoenix_nova": {
      "id": "custom/sea-phoenix-nova",
      "name": "Sea Phoenix Nova",
      "file": "assets/vfx/fx_phoenix_nova.png",
      "frames": 13,
      "fps": 24,
      "loop": false,
      "frameSize": [
        128,
        96
      ],
      "sheetSize": [
        512,
        384
      ],
      "pivot": [
        64,
        56
      ],
      "columns": 4
    },
    "fx_victory_fireworks": {
      "id": "custom/sea-victory-fireworks",
      "name": "Sea Victory Fireworks",
      "file": "assets/vfx/fx_victory_fireworks.png",
      "frames": 16,
      "fps": 24,
      "loop": false,
      "frameSize": [
        144,
        128
      ],
      "sheetSize": [
        576,
        512
      ],
      "pivot": [
        72,
        74
      ],
      "columns": 4
    }
  }
};
