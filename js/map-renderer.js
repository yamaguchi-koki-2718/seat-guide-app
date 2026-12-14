/**
 * フロアマップ SVG 動的レンダラー（Single Source of Truth）
 *
 * data/layout.json の構造定義から SVG フロアマップを描画し、
 * 同時に全座席のパーセント座標辞書 { "101": { x, y }, ... } を自動算出します。
 * これにより、座席レイアウトの変更時に「図面」と「ハイライト座標」がズレるのを防ぎます。
 */

window.FloorMapRenderer = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs = {}, textContent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    if (textContent !== null) {
      node.textContent = String(textContent);
    }
    return node;
  }

  function resolveColor(palette, nameOrHex, fallback = '#1e293b') {
    if (!nameOrHex) return fallback;
    return palette[nameOrHex] || nameOrHex;
  }

  /**
   * layout オブジェクトを targetSvg に描画し、計算済み座席座標 { [seatId]: { x, y } } を返す
   */
  function render(targetSvg, layout) {
    const W = layout.viewBox.width;
    const H = layout.viewBox.height;
    const P = layout.palette || {};
    const seats = {};

    targetSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    targetSvg.innerHTML = '';

    const regSeat = (id, cx, cy) => {
      seats[String(id)] = {
        x: Math.round((cx / W) * 10000) / 100,
        y: Math.round((cy / H) * 10000) / 100,
      };
    };

    const addText = (x, y, txt, size = 18, color = P.darkText || '#1e293b', weight = '700') => {
      targetSvg.appendChild(
        el(
          'text',
          {
            x: x.toFixed(1),
            y: y.toFixed(1),
            'font-family': "-apple-system, BlinkMacSystemFont, 'Hiragino Sans', sans-serif",
            'font-size': size,
            'font-weight': weight,
            fill: color,
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
          },
          txt
        )
      );
    };

    // 1. 背景枠
    targetSvg.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: '#f8fafc' }));
    targetSvg.appendChild(
      el('rect', {
        x: 14,
        y: 14,
        width: W - 28,
        height: H - 28,
        rx: 14,
        fill: '#ffffff',
        stroke: '#cbd5e1',
        'stroke-width': 3,
      })
    );

    // 2. テーブル＆座席
    (layout.tables || []).forEach((t) => {
      const stroke = resolveColor(P, t.color, '#1e3a6e');
      const fill = t.fill ? resolveColor(P, t.fill, '#ffffff') : '#ffffff';
      const txtColor = resolveColor(P, t.textColor, P.darkText || '#1e293b');
      const sw = t.sw || 4;

      if (t.type === 'single') {
        targetSvg.appendChild(
          el('rect', { x: t.x, y: t.y, width: t.w, height: t.h, rx: 4, fill, stroke, 'stroke-width': sw })
        );
        const cx = t.x + t.w / 2;
        const cy = t.y + t.h / 2;
        addText(cx, cy, t.seat, t.h < 36 ? 15 : 18, txtColor);
        regSeat(t.seat, cx, cy);
      } else if (t.type === 'hPair') {
        targetSvg.appendChild(
          el('rect', { x: t.x, y: t.y, width: t.w, height: t.h, rx: 4, fill, stroke, 'stroke-width': sw })
        );
        const c1x = t.x + t.w * 0.27;
        const c2x = t.x + t.w * 0.73;
        const cy = t.y + t.h / 2;
        const sz = t.w < 86 ? 17 : 19;
        addText(c1x, cy, t.seats[0], sz, txtColor);
        addText(c2x, cy, t.seats[1], sz, txtColor);
        regSeat(t.seats[0], c1x, cy);
        regSeat(t.seats[1], c2x, cy);
      } else if (t.type === 'vPair') {
        targetSvg.appendChild(
          el('rect', { x: t.x, y: t.y, width: t.w, height: t.h, rx: 4, fill, stroke, 'stroke-width': sw })
        );
        const cx = t.x + t.w / 2;
        const c1y = t.y + t.h * 0.28;
        const c2y = t.y + t.h * 0.72;
        addText(cx, c1y, t.seats[0], 19, txtColor);
        addText(cx, c2y, t.seats[1], 19, txtColor);
        regSeat(t.seats[0], cx, c1y);
        regSeat(t.seats[1], cx, c2y);
      } else if (t.type === 'hStrip') {
        targetSvg.appendChild(
          el('rect', { x: t.x, y: t.y, width: t.w, height: t.h, rx: 4, fill, stroke, 'stroke-width': sw })
        );
        const n = t.seats.length;
        const cw = t.w / n;
        t.seats.forEach((s, i) => {
          if (i > 0) {
            targetSvg.appendChild(
              el('line', {
                x1: t.x + i * cw,
                y1: t.y + 3,
                x2: t.x + i * cw,
                y2: t.y + t.h - 3,
                stroke: '#cbd5e1',
                'stroke-width': 1.5,
              })
            );
          }
          const cx = t.x + (i + 0.5) * cw;
          const cy = t.y + t.h / 2;
          addText(cx, cy, s, 19, txtColor);
          regSeat(s, cx, cy);
        });
      } else if (t.type === 'grid') {
        targetSvg.appendChild(
          el('rect', { x: t.x, y: t.y, width: t.w, height: t.h, rx: 4, fill, stroke, 'stroke-width': 4.5 })
        );
        if (t.innerDivider === 'vertical') {
          targetSvg.appendChild(
            el('line', {
              x1: t.x + t.w / 2,
              y1: t.y + 2,
              x2: t.x + t.w / 2,
              y2: t.y + t.h - 2,
              stroke,
              'stroke-width': 3,
            })
          );
        } else if (t.innerDivider === 'horizontal') {
          targetSvg.appendChild(
            el('line', {
              x1: t.x + 2,
              y1: t.y + t.h / 2,
              x2: t.x + t.w - 2,
              y2: t.y + t.h / 2,
              stroke,
              'stroke-width': 3,
            })
          );
        }
        const cw = t.w / t.cols;
        const ch = t.h / t.rows;
        t.seats.forEach((s, idx) => {
          const r = Math.floor(idx / t.cols);
          const c = idx % t.cols;
          const cx = t.x + (c + 0.5) * cw;
          const cy = t.y + (r + 0.5) * ch;
          addText(cx, cy, s, 18, txtColor);
          regSeat(s, cx, cy);
        });
      } else if (t.type === 'booth') {
        targetSvg.appendChild(
          el('rect', { x: t.x, y: t.y, width: t.w, height: t.h, rx: 4, fill, stroke, 'stroke-width': 4.5 })
        );
        (t.dividers || []).forEach(([x1, y1, x2, y2]) => {
          const isCenterHoriz = Math.abs(y1 - y2) < 1 && Math.abs(y1 - (t.y + t.h / 2)) < 4;
          targetSvg.appendChild(
            el('line', {
              x1,
              y1,
              x2,
              y2,
              stroke: isCenterHoriz ? stroke : '#cbd5e1',
              'stroke-width': isCenterHoriz ? 3 : 1.5,
            })
          );
        });
        (t.seats || []).forEach((s) => {
          addText(s.x, s.y, s.id, 17, txtColor);
          regSeat(s.id, s.x, s.y);
        });
      } else if (t.type === 'circle') {
        targetSvg.appendChild(
          el('circle', { cx: t.cx, cy: t.cy, r: t.r, fill, stroke, 'stroke-width': sw })
        );
        if (t.seats.length === 1) {
          addText(t.cx, t.cy, t.seats[0], 18, txtColor);
          regSeat(t.seats[0], t.cx, t.cy);
        } else {
          addText(t.cx, t.cy - t.r * 0.34, t.seats[0], 17, txtColor);
          addText(t.cx, t.cy + t.r * 0.36, t.seats[1], 17, txtColor);
          regSeat(t.seats[0], t.cx, t.cy - t.r * 0.34);
          regSeat(t.seats[1], t.cx, t.cy + t.r * 0.36);
        }
      } else if (t.type === 'ellipse') {
        targetSvg.appendChild(
          el('ellipse', { cx: t.cx, cy: t.cy, rx: t.rx, ry: t.ry, fill, stroke, 'stroke-width': sw })
        );
        addText(t.cx, t.cy, t.seat, 18, txtColor);
        regSeat(t.seat, t.cx, t.cy);
      }
    });

    // 3. 構造物（柱・仕切り壁・現在地カウンターバー）
    const wallColor = P.wall || '#1e293b';
    (layout.structures || []).forEach((st) => {
      if (st.type === 'wall') {
        targetSvg.appendChild(
          el('rect', { x: st.x, y: st.y, width: st.w, height: st.h, rx: 2, fill: wallColor })
        );
      } else if (st.type === 'uturnPillar') {
        targetSvg.appendChild(
          el('rect', { x: st.x, y: st.y, width: st.w, height: st.h, rx: 4, fill: wallColor })
        );
        const mx = st.x + st.w / 2;
        const my = st.y + st.h / 2;
        targetSvg.appendChild(
          el('path', {
            d: `M ${mx - 12} ${my + 10} L ${mx - 12} ${my - 4} A 12 12 0 0 1 ${mx + 12} ${my - 4} L ${mx + 12} ${my + 6}`,
            fill: 'none',
            stroke: '#ffffff',
            'stroke-width': 4,
            'stroke-linecap': 'round',
          })
        );
        targetSvg.appendChild(
          el('polygon', {
            points: `${mx + 6},${my + 4} ${mx + 18},${my + 4} ${mx + 12},${my + 14}`,
            fill: '#ffffff',
          })
        );
      } else if (st.type === 'lPillar') {
        targetSvg.appendChild(
          el('rect', {
            x: st.x,
            y: st.y,
            width: st.w,
            height: st.h,
            rx: 3,
            fill: '#bfdbfe',
            stroke: '#3b82f6',
            'stroke-width': 2.5,
          })
        );
        targetSvg.appendChild(
          el('rect', {
            x: st.x + 28,
            y: st.y + 2,
            width: st.w - 30,
            height: st.h - 24,
            rx: 2,
            fill: wallColor,
          })
        );
      } else if (st.type === 'counterBar') {
        targetSvg.appendChild(
          el('rect', { x: st.x, y: st.y, width: st.w, height: st.h, rx: 6, fill: wallColor })
        );
        addText(st.x + st.w / 2, st.y + st.h / 2, st.label || '★ 現在地', 16, '#facc15', '800');
      }
    });

    // 4. ゾーン番号バッジ
    (layout.badges || []).forEach((b) => {
      const bg = resolveColor(P, b.color, '#1e3a6e');
      const fg = b.textColor || '#ffffff';
      targetSvg.appendChild(el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 5, fill: bg }));
      addText(b.x + b.w / 2, b.y + b.h / 2, b.label, 15, fg, '800');
    });

    // 5. 設定モードから追加・上書きされた customSeats をマージ
    const custom = layout.customSeats || {};
    for (const [seatId, pos] of Object.entries(custom)) {
      if (pos === null) {
        delete seats[seatId];
      } else if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
        seats[seatId] = { x: pos.x, y: pos.y };
      }
    }

    return seats;
  }

  return { render };
})();
