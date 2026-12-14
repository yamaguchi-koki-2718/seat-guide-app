/**
 * data/layout.json のフォールバック（file:// で直接開いた場合などに使用）
 * 通常運用（HTTP/GitHub Pages）では data/layout.json がキャッシュ無効で最新取得されます。
 */
window.DEFAULT_LAYOUT_DATA = {
  "version": "2026.12.14-02",
  "updatedAt": "2026-12-14",
  "viewBox": {
    "width": 1520,
    "height": 1060
  },
  "counter": {
    "x": 17.5,
    "y": 97.2,
    "label": "現在地（カウンター）"
  },
  "palette": {
    "navy": "#1e3a6e",
    "green": "#4d8b31",
    "red": "#c53030",
    "amber": "#d99b1e",
    "purple": "#3b2f5c",
    "blue": "#2563a8",
    "dgreen": "#234e38",
    "gold": "#e6c36a",
    "redText": "#dc2626",
    "darkText": "#1e293b",
    "greyFill": "#94a3b8",
    "wall": "#1e293b"
  },
  "structures": [
    {
      "type": "uturnPillar",
      "x": 106,
      "y": 86,
      "w": 68,
      "h": 48
    },
    {
      "type": "wall",
      "x": 102,
      "y": 400,
      "w": 64,
      "h": 54
    },
    {
      "type": "wall",
      "x": 102,
      "y": 792,
      "w": 64,
      "h": 54
    },
    {
      "type": "counterBar",
      "x": 88,
      "y": 1012,
      "w": 336,
      "h": 34,
      "label": "★  現在地（カウンター）"
    },
    {
      "type": "wall",
      "x": 472,
      "y": 108,
      "w": 558,
      "h": 12
    },
    {
      "type": "wall",
      "x": 745,
      "y": 108,
      "w": 12,
      "h": 62
    },
    {
      "type": "wall",
      "x": 704,
      "y": 404,
      "w": 94,
      "h": 60
    },
    {
      "type": "wall",
      "x": 743,
      "y": 530,
      "w": 16,
      "h": 278
    },
    {
      "type": "wall",
      "x": 488,
      "y": 794,
      "w": 526,
      "h": 14
    },
    {
      "type": "wall",
      "x": 1294,
      "y": 100,
      "w": 58,
      "h": 56
    },
    {
      "type": "lPillar",
      "x": 1264,
      "y": 414,
      "w": 84,
      "h": 76
    },
    {
      "type": "wall",
      "x": 1286,
      "y": 814,
      "w": 60,
      "h": 62
    }
  ],
  "badges": [
    {
      "x": 96,
      "y": 978,
      "w": 96,
      "h": 26,
      "label": "101-132",
      "color": "navy"
    },
    {
      "x": 350,
      "y": 978,
      "w": 96,
      "h": 26,
      "label": "141-160",
      "color": "green"
    },
    {
      "x": 438,
      "y": 24,
      "w": 94,
      "h": 26,
      "label": "230-249",
      "color": "blue"
    },
    {
      "x": 480,
      "y": 506,
      "w": 94,
      "h": 26,
      "label": "201-228",
      "color": "purple"
    },
    {
      "x": 488,
      "y": 758,
      "w": 84,
      "h": 26,
      "label": "180-199",
      "color": "amber",
      "textColor": "#1e293b"
    },
    {
      "x": 520,
      "y": 978,
      "w": 94,
      "h": 26,
      "label": "161-178",
      "color": "red"
    },
    {
      "x": 1216,
      "y": 914,
      "w": 206,
      "h": 30,
      "label": "251-259・276-289",
      "color": "dgreen"
    }
  ],
  "tables": [
    {
      "type": "grid",
      "x": 90,
      "y": 136,
      "w": 100,
      "h": 232,
      "color": "navy",
      "cols": 2,
      "rows": 4,
      "innerDivider": "vertical",
      "seats": [
        128,
        129,
        127,
        130,
        126,
        131,
        125,
        132
      ]
    },
    {
      "type": "booth",
      "x": 50,
      "y": 398,
      "w": 168,
      "h": 114,
      "color": "navy",
      "dividers": [
        [
          52,
          436,
          102,
          436
        ],
        [
          166,
          436,
          216,
          436
        ],
        [
          104,
          454,
          104,
          510
        ],
        [
          164,
          454,
          164,
          510
        ]
      ],
      "seats": [
        {
          "id": "118",
          "x": 76,
          "y": 420
        },
        {
          "id": "119",
          "x": 76,
          "y": 458
        },
        {
          "id": "120",
          "x": 78,
          "y": 492
        },
        {
          "id": "121",
          "x": 134,
          "y": 492
        },
        {
          "id": "122",
          "x": 190,
          "y": 492
        },
        {
          "id": "123",
          "x": 192,
          "y": 458
        },
        {
          "id": "124",
          "x": 192,
          "y": 420
        }
      ]
    },
    {
      "type": "hPair",
      "x": 36,
      "y": 546,
      "w": 90,
      "h": 66,
      "color": "navy",
      "seats": [
        116,
        117
      ]
    },
    {
      "type": "hPair",
      "x": 148,
      "y": 546,
      "w": 92,
      "h": 66,
      "color": "gold",
      "textColor": "redText",
      "seats": [
        260,
        261
      ]
    },
    {
      "type": "hPair",
      "x": 36,
      "y": 638,
      "w": 90,
      "h": 66,
      "color": "navy",
      "seats": [
        112,
        113
      ]
    },
    {
      "type": "hPair",
      "x": 148,
      "y": 638,
      "w": 92,
      "h": 66,
      "color": "navy",
      "seats": [
        114,
        115
      ]
    },
    {
      "type": "booth",
      "x": 50,
      "y": 734,
      "w": 168,
      "h": 114,
      "color": "navy",
      "dividers": [
        [
          104,
          736,
          104,
          792
        ],
        [
          164,
          736,
          164,
          792
        ],
        [
          52,
          810,
          102,
          810
        ],
        [
          166,
          810,
          216,
          810
        ]
      ],
      "seats": [
        {
          "id": "107",
          "x": 78,
          "y": 756
        },
        {
          "id": "108",
          "x": 134,
          "y": 756
        },
        {
          "id": "109",
          "x": 190,
          "y": 756
        },
        {
          "id": "106",
          "x": 76,
          "y": 792
        },
        {
          "id": "105",
          "x": 76,
          "y": 828
        },
        {
          "id": "110",
          "x": 192,
          "y": 792
        },
        {
          "id": "111",
          "x": 192,
          "y": 828
        }
      ]
    },
    {
      "type": "vPair",
      "x": 46,
      "y": 866,
      "w": 66,
      "h": 70,
      "color": "navy",
      "seats": [
        102,
        101
      ]
    },
    {
      "type": "vPair",
      "x": 160,
      "y": 866,
      "w": 66,
      "h": 70,
      "color": "navy",
      "seats": [
        104,
        103
      ]
    },
    {
      "type": "single",
      "x": 46,
      "y": 944,
      "w": 66,
      "h": 28,
      "color": "navy",
      "sw": 2,
      "seat": 133
    },
    {
      "type": "single",
      "x": 160,
      "y": 944,
      "w": 66,
      "h": 28,
      "color": "navy",
      "sw": 2,
      "seat": 134
    },
    {
      "type": "circle",
      "cx": 420,
      "cy": 114,
      "r": 27,
      "color": "blue",
      "seats": [
        230
      ]
    },
    {
      "type": "grid",
      "x": 280,
      "y": 160,
      "w": 168,
      "h": 70,
      "color": "green",
      "cols": 2,
      "rows": 2,
      "innerDivider": "horizontal",
      "seats": [
        159,
        160,
        157,
        158
      ]
    },
    {
      "type": "grid",
      "x": 280,
      "y": 252,
      "w": 168,
      "h": 70,
      "color": "green",
      "cols": 2,
      "rows": 2,
      "innerDivider": "horizontal",
      "seats": [
        155,
        156,
        153,
        154
      ]
    },
    {
      "type": "hPair",
      "x": 246,
      "y": 348,
      "w": 82,
      "h": 66,
      "color": "gold",
      "textColor": "redText",
      "seats": [
        262,
        263
      ]
    },
    {
      "type": "hPair",
      "x": 344,
      "y": 348,
      "w": 104,
      "h": 70,
      "color": "green",
      "seats": [
        151,
        152
      ]
    },
    {
      "type": "single",
      "x": 286,
      "y": 450,
      "w": 40,
      "h": 58,
      "color": "navy",
      "sw": 2,
      "seat": 139
    },
    {
      "type": "hPair",
      "x": 344,
      "y": 444,
      "w": 104,
      "h": 70,
      "color": "green",
      "seats": [
        149,
        150
      ]
    },
    {
      "type": "single",
      "x": 286,
      "y": 566,
      "w": 40,
      "h": 58,
      "color": "navy",
      "sw": 2,
      "seat": 138
    },
    {
      "type": "hPair",
      "x": 344,
      "y": 560,
      "w": 104,
      "h": 70,
      "color": "green",
      "seats": [
        147,
        148
      ]
    },
    {
      "type": "single",
      "x": 286,
      "y": 680,
      "w": 40,
      "h": 58,
      "color": "navy",
      "sw": 2,
      "seat": 137
    },
    {
      "type": "hPair",
      "x": 344,
      "y": 674,
      "w": 104,
      "h": 70,
      "color": "green",
      "seats": [
        145,
        146
      ]
    },
    {
      "type": "single",
      "x": 286,
      "y": 786,
      "w": 40,
      "h": 58,
      "color": "navy",
      "sw": 2,
      "seat": 136
    },
    {
      "type": "hPair",
      "x": 344,
      "y": 780,
      "w": 104,
      "h": 70,
      "color": "green",
      "seats": [
        143,
        144
      ]
    },
    {
      "type": "single",
      "x": 286,
      "y": 896,
      "w": 40,
      "h": 58,
      "color": "navy",
      "sw": 2,
      "seat": 135
    },
    {
      "type": "hPair",
      "x": 344,
      "y": 890,
      "w": 104,
      "h": 70,
      "color": "green",
      "seats": [
        141,
        142
      ]
    },
    {
      "type": "single",
      "x": 472,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 249
    },
    {
      "type": "single",
      "x": 544,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 248
    },
    {
      "type": "single",
      "x": 616,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 247
    },
    {
      "type": "single",
      "x": 688,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 246
    },
    {
      "type": "single",
      "x": 760,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 245
    },
    {
      "type": "single",
      "x": 832,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 244
    },
    {
      "type": "single",
      "x": 904,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 243
    },
    {
      "type": "single",
      "x": 976,
      "y": 58,
      "w": 54,
      "h": 46,
      "color": "blue",
      "seat": 242
    },
    {
      "type": "hStrip",
      "x": 472,
      "y": 122,
      "w": 273,
      "h": 48,
      "color": "blue",
      "seats": [
        231,
        232,
        233,
        234,
        235
      ]
    },
    {
      "type": "hStrip",
      "x": 757,
      "y": 122,
      "w": 273,
      "h": 48,
      "color": "blue",
      "seats": [
        236,
        237,
        238,
        239,
        240
      ]
    },
    {
      "type": "circle",
      "cx": 1076,
      "cy": 116,
      "r": 27,
      "color": "blue",
      "seats": [
        241
      ]
    },
    {
      "type": "hPair",
      "x": 488,
      "y": 192,
      "w": 96,
      "h": 58,
      "color": "gold",
      "textColor": "redText",
      "seats": [
        266,
        267
      ]
    },
    {
      "type": "hPair",
      "x": 622,
      "y": 192,
      "w": 96,
      "h": 58,
      "color": "gold",
      "textColor": "redText",
      "seats": [
        268,
        269
      ]
    },
    {
      "type": "hPair",
      "x": 784,
      "y": 192,
      "w": 96,
      "h": 58,
      "color": "purple",
      "seats": [
        228,
        227
      ]
    },
    {
      "type": "hPair",
      "x": 918,
      "y": 192,
      "w": 96,
      "h": 58,
      "color": "purple",
      "seats": [
        226,
        224
      ]
    },
    {
      "type": "hPair",
      "x": 488,
      "y": 270,
      "w": 96,
      "h": 58,
      "color": "purple",
      "seats": [
        213,
        215
      ]
    },
    {
      "type": "hPair",
      "x": 622,
      "y": 270,
      "w": 96,
      "h": 58,
      "color": "purple",
      "seats": [
        216,
        217
      ]
    },
    {
      "type": "hPair",
      "x": 784,
      "y": 270,
      "w": 96,
      "h": 58,
      "color": "purple",
      "seats": [
        218,
        219
      ]
    },
    {
      "type": "hPair",
      "x": 918,
      "y": 270,
      "w": 96,
      "h": 58,
      "color": "purple",
      "seats": [
        220,
        223
      ]
    },
    {
      "type": "booth",
      "x": 524,
      "y": 374,
      "w": 454,
      "h": 122,
      "color": "purple",
      "dividers": [
        [
          526,
          435,
          704,
          435
        ],
        [
          798,
          435,
          976,
          435
        ],
        [
          624,
          376,
          624,
          494
        ],
        [
          704,
          376,
          704,
          494
        ],
        [
          751,
          376,
          751,
          404
        ],
        [
          751,
          464,
          751,
          494
        ],
        [
          798,
          376,
          798,
          494
        ],
        [
          878,
          376,
          878,
          494
        ]
      ],
      "seats": [
        {
          "id": "212",
          "x": 574,
          "y": 404
        },
        {
          "id": "211",
          "x": 664,
          "y": 404
        },
        {
          "id": "210",
          "x": 727,
          "y": 390
        },
        {
          "id": "209",
          "x": 775,
          "y": 390
        },
        {
          "id": "208",
          "x": 838,
          "y": 404
        },
        {
          "id": "207",
          "x": 928,
          "y": 404
        },
        {
          "id": "201",
          "x": 574,
          "y": 466
        },
        {
          "id": "202",
          "x": 664,
          "y": 466
        },
        {
          "id": "203",
          "x": 727,
          "y": 480
        },
        {
          "id": "204",
          "x": 775,
          "y": 480
        },
        {
          "id": "205",
          "x": 838,
          "y": 466
        },
        {
          "id": "206",
          "x": 928,
          "y": 466
        }
      ]
    },
    {
      "type": "hPair",
      "x": 506,
      "y": 566,
      "w": 98,
      "h": 68,
      "color": "amber",
      "seats": [
        182,
        183
      ]
    },
    {
      "type": "hPair",
      "x": 506,
      "y": 680,
      "w": 98,
      "h": 68,
      "color": "amber",
      "seats": [
        180,
        181
      ]
    },
    {
      "type": "vPair",
      "x": 659,
      "y": 532,
      "w": 82,
      "h": 72,
      "color": "amber",
      "seats": [
        189,
        188
      ]
    },
    {
      "type": "vPair",
      "x": 659,
      "y": 624,
      "w": 82,
      "h": 72,
      "color": "amber",
      "seats": [
        187,
        186
      ]
    },
    {
      "type": "vPair",
      "x": 659,
      "y": 718,
      "w": 82,
      "h": 72,
      "color": "amber",
      "seats": [
        185,
        184
      ]
    },
    {
      "type": "vPair",
      "x": 761,
      "y": 532,
      "w": 82,
      "h": 72,
      "color": "amber",
      "seats": [
        195,
        194
      ]
    },
    {
      "type": "vPair",
      "x": 761,
      "y": 624,
      "w": 82,
      "h": 72,
      "color": "amber",
      "seats": [
        193,
        192
      ]
    },
    {
      "type": "vPair",
      "x": 761,
      "y": 718,
      "w": 82,
      "h": 72,
      "color": "amber",
      "seats": [
        191,
        190
      ]
    },
    {
      "type": "hPair",
      "x": 894,
      "y": 566,
      "w": 100,
      "h": 68,
      "color": "amber",
      "seats": [
        198,
        199
      ]
    },
    {
      "type": "hPair",
      "x": 894,
      "y": 680,
      "w": 100,
      "h": 68,
      "color": "amber",
      "seats": [
        196,
        197
      ]
    },
    {
      "type": "hStrip",
      "x": 488,
      "y": 814,
      "w": 244,
      "h": 54,
      "color": "red",
      "seats": [
        171,
        172,
        173,
        174
      ]
    },
    {
      "type": "hStrip",
      "x": 770,
      "y": 814,
      "w": 244,
      "h": 54,
      "color": "red",
      "seats": [
        175,
        176,
        177,
        178
      ]
    },
    {
      "type": "hPair",
      "x": 496,
      "y": 908,
      "w": 84,
      "h": 56,
      "color": "red",
      "seats": [
        161,
        162
      ]
    },
    {
      "type": "hPair",
      "x": 604,
      "y": 908,
      "w": 84,
      "h": 56,
      "color": "red",
      "seats": [
        163,
        164
      ]
    },
    {
      "type": "hPair",
      "x": 770,
      "y": 914,
      "w": 82,
      "h": 56,
      "color": "red",
      "seats": [
        165,
        166
      ]
    },
    {
      "type": "single",
      "x": 866,
      "y": 914,
      "w": 48,
      "h": 56,
      "color": "red",
      "seat": 167
    },
    {
      "type": "hPair",
      "x": 928,
      "y": 914,
      "w": 88,
      "h": 56,
      "color": "red",
      "seats": [
        168,
        169
      ]
    },
    {
      "type": "circle",
      "cx": 1256,
      "cy": 128,
      "r": 30,
      "color": "dgreen",
      "seats": [
        288,
        289
      ]
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 156,
      "w": 96,
      "h": 54,
      "color": "dgreen",
      "seats": [
        286,
        287
      ]
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 226,
      "w": 96,
      "h": 54,
      "color": "dgreen",
      "seats": [
        284,
        285
      ]
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 296,
      "w": 96,
      "h": 54,
      "color": "dgreen",
      "seats": [
        282,
        283
      ]
    },
    {
      "type": "single",
      "x": 1028,
      "y": 370,
      "w": 50,
      "h": 60,
      "color": "dgreen",
      "seat": 279
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 370,
      "w": 96,
      "h": 60,
      "color": "dgreen",
      "seats": [
        280,
        281
      ]
    },
    {
      "type": "single",
      "x": 1028,
      "y": 456,
      "w": 50,
      "h": 60,
      "color": "dgreen",
      "seat": 276
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 456,
      "w": 96,
      "h": 60,
      "color": "dgreen",
      "seats": [
        277,
        278
      ]
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 572,
      "w": 96,
      "h": 68,
      "color": "dgreen",
      "seats": [
        258,
        259
      ]
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 688,
      "w": 96,
      "h": 68,
      "color": "dgreen",
      "seats": [
        256,
        257
      ]
    },
    {
      "type": "hPair",
      "x": 1106,
      "y": 806,
      "w": 96,
      "h": 68,
      "color": "dgreen",
      "seats": [
        254,
        255
      ]
    },
    {
      "type": "single",
      "x": 1050,
      "y": 914,
      "w": 52,
      "h": 60,
      "color": "dgreen",
      "seat": 251
    },
    {
      "type": "hPair",
      "x": 1116,
      "y": 914,
      "w": 88,
      "h": 60,
      "color": "dgreen",
      "seats": [
        252,
        253
      ]
    },
    {
      "type": "single",
      "x": 1288,
      "y": 234,
      "w": 56,
      "h": 46,
      "color": "gold",
      "fill": "greyFill",
      "textColor": "redText",
      "seat": 299
    },
    {
      "type": "single",
      "x": 1288,
      "y": 316,
      "w": 56,
      "h": 46,
      "color": "gold",
      "fill": "greyFill",
      "textColor": "redText",
      "seat": 298
    },
    {
      "type": "single",
      "x": 1280,
      "y": 586,
      "w": 56,
      "h": 46,
      "color": "gold",
      "fill": "greyFill",
      "textColor": "redText",
      "seat": 297
    },
    {
      "type": "single",
      "x": 1280,
      "y": 668,
      "w": 56,
      "h": 46,
      "color": "gold",
      "fill": "greyFill",
      "textColor": "redText",
      "seat": 296
    },
    {
      "type": "single",
      "x": 1280,
      "y": 750,
      "w": 56,
      "h": 46,
      "color": "gold",
      "fill": "greyFill",
      "textColor": "redText",
      "seat": 295
    },
    {
      "type": "ellipse",
      "cx": 1252,
      "cy": 846,
      "rx": 26,
      "ry": 34,
      "color": "gold",
      "textColor": "redText",
      "seat": 290
    }
  ],
  "customSeats": {}
};
