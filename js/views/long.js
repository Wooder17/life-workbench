/* =========================================================
   视图 · 长期
   每一行是一条「主线」，主线下面是各个「阶段」（按月份铺成甘特条）
   同一条主线的阶段按顺序排；时间重叠的自动分层，不会盖住
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const h = WB.ui.el;
  const views = (WB.views = WB.views || {});

  views.long = { render: render };

  function render(root, params) {
    params = params || {};
    const s = WB.store;
    const state = s.get();
    const today = U.todayISO();
    const nowKey = U.monthKey(today);
    const lines = state.settings.domains;
    const stages = state.stages.filter(function (st) { return st.start && st.end; });
    const tentativeCount = stages.filter(isTentative).length;

    /* ---- 时间范围 ---- */
    let minKey = null;
    let maxKey = null;
    stages.forEach(function (st) {
      if (!minKey || st.start < minKey) minKey = st.start;
      if (!maxKey || st.end > maxKey) maxKey = st.end;
    });
    if (!minKey) {
      minKey = U.monthAdd(nowKey, -3);
      maxKey = U.monthAdd(nowKey, 9);
    }
    if (nowKey < minKey) minKey = nowKey;
    if (nowKey > maxKey) maxKey = nowKey;
    const months = U.monthsBetween(minKey, maxKey);
    const cols = 'repeat(' + months.length + ', minmax(46px, 1fr))';

    /* ---- 按主线分组 ---- */
    const byLine = {};
    lines.forEach(function (line) { byLine[line.id] = []; });
    stages.forEach(function (st) {
      if (!byLine[st.domainId]) byLine[st.domainId] = [];
      byLine[st.domainId].push(st);
    });

    const headTrack = h('div', { class: 'tl-track', style: { gridTemplateColumns: cols } }, months.map(function (m) {
      return h('div', { class: 'tl-month' + (m === nowKey ? ' now' : ''), title: U.fmtMonth(m) }, U.monthLabel(m));
    }));

    const timelineRows = lines.map(function (line) {
      const list = (byLine[line.id] || []).slice().sort(function (a, b) {
        return String(a.start).localeCompare(String(b.start));
      });
      const placed = placeInLanes(months, list);
      const laneCount = Math.max(1, placed.laneCount);
      const track = h('div', {
        class: 'tl-track tl-lane-track',
        style: { gridTemplateColumns: cols, minHeight: (laneCount * 28) + 'px' }
      }, placed.items.map(function (p) {
        const d = s.domainById(p.stage.domainId);
        const stats = s.stageStats(p.stage.id);
        const tentative = isTentative(p.stage);
        const certText = stageCertaintyText(p.stage);
        return h('div', {
          class: 'tl-bar' + (tentative ? ' tentative' : ''),
          style: Object.assign({
            gridColumn: (p.startIdx + 1) + ' / span ' + (p.endIdx - p.startIdx + 1),
            gridRow: (p.lane + 1)
          }, tentative ? {} : {
            background: d.soft,
            color: d.color,
            borderColor: d.color
          }),
          title: p.stage.title + '｜' + U.fmtMonth(p.stage.start) + ' – ' + U.fmtMonth(p.stage.end)
            + '｜任务 ' + stats.done + '/' + stats.total
            + (certText ? '｜' + certText : '')
            + (p.stage.goal ? '｜' + p.stage.goal : ''),
          onclick: function () { WB.ui.stageDetail(p.stage); }
        }, p.stage.title + (certText ? ' · ' + certText : ''));
      }).concat(placed.items.length ? [] : [
        h('button', {
          class: 'tl-ghost',
          style: { gridColumn: '1 / span ' + Math.min(months.length, 6), gridRow: 1 },
          onclick: function () { WB.ui.stageEditor(null, { domainId: line.id }); }
        }, '＋ 添加阶段')
      ]));

      return h('div', { class: 'tl-row tl-line-row' + (params.line === line.id ? ' focus' : ''), dataset: { line: line.id } }, [
        h('div', {
          class: 'tl-label clickable',
          title: '点击编辑这条主线',
          onclick: function () { WB.ui.lineEditor(line); }
        }, [
          h('i', { class: 'line-dot', style: { background: line.color } }),
          h('span', { class: 'tl-name', title: line.name }, line.name),
          h('span', { class: 'tl-count' }, list.length ? list.length + ' 个阶段' : ''),
          h('span', { class: 'tl-actions' }, [
            h('button', {
              class: 'tl-add',
              title: '编辑这条主线（改名 / 换色 / 删除）',
              onclick: function (e) { e.stopPropagation(); WB.ui.lineEditor(line); }
            }, '改'),
            h('button', {
              class: 'tl-add',
              title: '在这条主线下添加阶段',
              onclick: function (e) { e.stopPropagation(); WB.ui.stageEditor(null, { domainId: line.id }); }
            }, '＋')
          ])
        ]),
        track
      ]);
    });

    const headerRow = h('div', { class: 'tl-row' }, [
      h('div', { class: 'tl-label muted', style: { fontSize: '11.5px' } }, '主线'),
      headTrack
    ]);

    const timelineCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '长期 · 主线与阶段'),
        h('span', { class: 'card-sub' }, lines.length + ' 条主线 · ' + stages.length + ' 个阶段'
          + (tentativeCount ? ' · 未确定 ' + tentativeCount : '')
          + ' · 当前 ' + U.fmtMonth(nowKey)),
        h('div', { class: 'card-actions' }, [
          h('button', {
            class: 'btn small primary',
            onclick: function () { WB.ui.lineEditor(null); }
          }, '＋ 新主线')
        ])
      ]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'timeline' }, [headerRow].concat(timelineRows)),
        h('div', { class: 'muted', style: { marginTop: '8px' } },
          '每一行是一条主线；色条是主线里的阶段（如「德语 A1」两个月、「A2」四个月）。点色条或 ＋ 可以加/改阶段；时间有重叠时会自动叠成两层，不会互相盖住。灰色虚线条 = 计划中 / 可能，尚未完全确定的阶段。')
      ])
    ]);

    /* ---- 按主线列阶段清单 ---- */
    const lineBlocks = lines.map(function (line) {
      const list = (byLine[line.id] || []).slice().sort(function (a, b) {
        return String(a.start).localeCompare(String(b.start));
      });
      const items = list.map(function (st) {
        const stats = s.stageStats(st.id);
        const tentative = isTentative(st);
        const certText = stageCertaintyText(st);
        return h('div', {
          class: 'stage-item' + (tentative ? ' tentative' : ''),
          onclick: function () { WB.ui.stageDetail(st); }
        }, [
          h('span', { class: 'stage-item-title' }, st.title),
          certText ? h('span', { class: 'stage-item-certainty ' + st.certainty }, certText) : null,
          h('span', { class: 'stage-item-range' }, U.monthLabel(st.start) + ' – ' + U.monthLabel(st.end)),
          h('span', { class: 'stage-item-stats', title: '已完成 / 全部任务' }, '任务 ' + stats.done + '/' + stats.total),
          h('span', { class: 'stage-item-goal', title: st.goal || '' }, st.goal || ''),
          h('button', {
            class: 'btn small ghost', style: { flex: '0 0 auto' },
            onclick: function (e) { e.stopPropagation(); WB.ui.stageEditor(st); }
          }, '编辑')
        ]);
      });
      if (!items.length) {
        items.push(h('div', {
          class: 'stage-item empty',
          onclick: function () { WB.ui.stageEditor(null, { domainId: line.id }); }
        }, '还没有阶段，点这里添加'));
      }
      return h('div', {
        class: 'stage-line-block' + (params.line === line.id ? ' highlight' : ''),
        id: 'line-block-' + line.id
      }, [
        h('div', { class: 'stage-line-head' }, [
          WB.ui.chip(line.id),
          h('span', { class: 'muted' }, list.length + ' 个阶段'),
          h('button', {
            class: 'btn small ghost', style: { marginLeft: 'auto' },
            onclick: function () { WB.ui.lineEditor(line); }
          }, '编辑主线'),
          h('button', {
            class: 'btn small ghost',
            onclick: function () { WB.ui.stageEditor(null, { domainId: line.id }); }
          }, '＋ 添加阶段')
        ]),
        h('div', { class: 'stage-item-list' }, items)
      ]);
    });

    const listCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '按主线看阶段'),
        h('span', { class: 'card-sub' }, '点任意阶段编辑；每条主线可以继续加阶段')
      ]),
      h('div', { class: 'card-body' }, [h('div', { class: 'stage-lines' }, lineBlocks)])
    ]);

    root.replaceChildren(timelineCard, listCard);
    if (params.line) {
      setTimeout(function () {
        const el = document.getElementById('line-block-' + params.line);
        if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, 80);
    }
  }

  /* 把同一主线的阶段按时间分到不同层，避免重叠时互相遮挡 */
  function placeInLanes(months, list) {
    const laneEnds = [];
    const items = [];
    list.forEach(function (st) {
      const startIdx = monthIndex(months, st.start);
      const endIdx = Math.min(months.length - 1, startIdx + U.monthsSpan(st.start, st.end) - 1);
      let lane = 0;
      while (lane < laneEnds.length && laneEnds[lane] >= startIdx) lane += 1;
      laneEnds[lane] = endIdx;
      items.push({ stage: st, lane: lane, startIdx: startIdx, endIdx: Math.max(startIdx, endIdx) });
    });
    return { items: items, laneCount: laneEnds.length };
  }

  function monthIndex(months, key) {
    const i = months.indexOf(key);
    if (i >= 0) return i;
    for (let k = 0; k < months.length; k++) {
      if (months[k] >= key) return k;
    }
    return months.length - 1;
  }

  function isTentative(st) {
    return !!(st && (st.certainty === 'planned' || st.certainty === 'possible'));
  }

  function stageCertaintyText(st) {
    if (st && st.certainty === 'planned') return '计划中';
    if (st && st.certainty === 'possible') return '可能';
    return '';
  }
})();
