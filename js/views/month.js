/* =========================================================
   视图 · 月历
   一个月的任务排期总览：点某天进入「今日」，点任务直接编辑
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const h = WB.ui.el;
  const views = (WB.views = WB.views || {});

  views.month = { render: render };

  let cursor = null; // {y, m}，m 从 1 开始

  function currentCursor() {
    if (!cursor) {
      const d = U.parseISO(U.todayISO());
      cursor = { y: d.getFullYear(), m: d.getMonth() + 1 };
    }
    return cursor;
  }

  function shift(n) {
    const c = currentCursor();
    const d = new Date(c.y, c.m - 1 + n, 1);
    cursor = { y: d.getFullYear(), m: d.getMonth() + 1 };
  }

  function render(root) {
    const s = WB.store;
    const state = s.get();
    const today = U.todayISO();
    const cur = currentCursor();
    const monthKey = cur.y + '-' + U.pad(cur.m);
    const firstISO = monthKey + '-01';
    const daysInMonth = new Date(cur.y, cur.m, 0).getDate();
    const offset = (U.weekdayIndex(firstISO) + 6) % 7; // 周一为第一列

    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(monthKey + '-' + U.pad(d));
    while (cells.length % 7 !== 0) cells.push(null);

    /* ---- 月度汇总 ---- */
    const start = firstISO;
    const end = monthKey + '-' + U.pad(daysInMonth);
    const st = s.statsRange(start, end);

    const nav = h('div', { class: 'week-nav' }, [
      h('div', {}, [
        h('div', { class: 'week-title' }, cur.y + ' 年 ' + cur.m + ' 月'),
        h('div', { class: 'week-range' }, '共 ' + daysInMonth + ' 天 · 本月 ' + st.total + ' 项任务，已完成 ' + st.done + ' 项')
      ]),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn ghost small', onclick: function () { shift(-1); render(root); } }, '‹ 上月'),
      h('button', { class: 'btn small', onclick: function () { cursor = null; render(root); } }, '本月'),
      h('button', { class: 'btn ghost small', onclick: function () { shift(1); render(root); } }, '下月 ›'),
      h('button', {
        class: 'btn small primary',
        onclick: function () { WB.ui.taskEditor(null, { date: today }); }
      }, '＋ 新任务')
    ]);

    const summary = h('div', { class: 'stat-strip', style: { marginBottom: '14px' } }, [
      h('span', { class: 'stat-chip' }, ['计划', h('b', {}, st.total + ' 项')]),
      h('span', { class: 'stat-chip' }, ['完成', h('b', {}, st.done + ' 项')]),
      h('span', { class: 'stat-chip' }, ['完成率', h('b', {}, st.total ? Math.round(st.done / st.total * 100) + '%' : '—')]),
      h('span', { class: 'stat-chip' }, ['计划时长', h('b', {}, U.minutesText(st.plannedMinutes))]),
      h('span', { class: 'stat-chip' }, ['已完成时长', h('b', {}, U.minutesText(st.doneMinutes))])
    ]);

    const headRow = h('div', { class: 'month-head' }, ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map(function (w) {
      return h('div', { class: 'month-dow' }, w);
    }));

    const grid = h('div', { class: 'month-grid' }, cells.map(function (date) {
      if (!date) return h('div', { class: 'month-cell empty' });
      const tasks = s.tasksOn(date);
      const totals = U.sum(tasks, function (t) { return t.minutes; });
      const isToday = date === today;
      const doneCount = tasks.filter(function (t) { return t.status === 'done'; }).length;
      const shown = tasks.slice(0, 3);
      const more = tasks.length - shown.length;
      return h('div', {
        class: 'month-cell' + (isToday ? ' today' : ''),
        onclick: function (e) {
          if (e.target.closest('.month-task')) return;
          if (e.target.closest('.month-add')) return;
          WB.app.go('today', { date: date });
        }
      }, [
        h('div', { class: 'month-day' }, [
          h('span', { class: 'month-day-num' }, String(Number(date.slice(8)))),
          isToday ? h('span', { class: 'month-today' }, '今天') : null,
          h('span', { class: 'month-count' }, tasks.length ? doneCount + '/' + tasks.length : '')
        ]),
        h('div', { class: 'month-tasks' }, shown.map(function (t) {
          const d = s.domainById(t.domainId);
          return h('div', {
            class: 'month-task' + (t.status === 'done' ? ' done' : ''),
            title: t.title + (t.note ? '\n批注：' + t.note : ''),
            onclick: function (e) { e.stopPropagation(); WB.ui.taskEditor(t); }
          }, [
            h('i', { class: 'month-dot', style: { background: d.color } }),
            h('span', { class: 'month-task-title' }, t.title),
            t.note ? h('span', { class: 'month-note' }, '📝') : null
          ]);
        })),
        more > 0 ? h('div', { class: 'month-more' }, '还有 ' + more + ' 项') : null,
        h('div', { class: 'month-foot' }, [
          h('span', { class: 'month-minutes' }, totals ? U.minutesText(totals) : ''),
          h('button', {
            class: 'month-add',
            title: '在这天添加任务',
            onclick: function (e) { e.stopPropagation(); WB.ui.taskEditor(null, { date: date }); }
          }, '＋')
        ])
      ]);
    }));

    const calCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-body', style: { padding: '10px' } }, [
        h('div', { class: 'month-wrap' }, [headRow, grid])
      ])
    ]);

    root.replaceChildren(nav, summary, calCard);
  }
})();
