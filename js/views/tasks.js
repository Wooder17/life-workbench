/* =========================================================
   视图 · 清单
   - 按主线：点主线展开，子分类并列成列，横向可拖动
   - 已完成与未完成分开，可一键隐藏已完成
   - 按日期：传统的按天分组
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const h = WB.ui.el;
  const views = (WB.views = WB.views || {});

  views.tasks = { render: render };

  /* 筛选 / 展开 / 隐藏状态放在模块里，重渲染后不丢 */
  const filters = { q: '', domain: 'all', status: 'all' };
  let groupMode = 'line'; // line | date
  let hideDone = false;
  const expandedLines = {};

  function render(root) {
    const state = WB.store.get();

    const search = h('input', {
      class: 'input', type: 'search', placeholder: '搜索任务标题…', value: filters.q,
      oninput: function () { filters.q = search.value; refresh(); }
    });
    const domainSel = WB.ui.selectEl(
      [{ value: 'all', label: '全部主线' }].concat(state.settings.domains.map(function (d) {
        return { value: d.id, label: d.name };
      })),
      filters.domain,
      function () { filters.domain = domainSel.value; refresh(); }
    );
    const statusSel = WB.ui.selectEl(
      [{ value: 'all', label: '全部状态' }].concat(WB.data.STATUS.map(function (s) {
        return { value: s.id, label: s.name };
      })),
      filters.status,
      function () { filters.status = statusSel.value; refresh(); }
    );
    const countLabel = h('span', { class: 'muted' }, '');

    const modeLine = h('button', {
      class: 'btn small' + (groupMode === 'line' ? ' primary' : ''),
      onclick: function () { groupMode = 'line'; render(root); }
    }, '按主线');
    const modeDate = h('button', {
      class: 'btn small' + (groupMode === 'date' ? ' primary' : ''),
      onclick: function () { groupMode = 'date'; render(root); }
    }, '按日期');

    const hideBtn = h('button', {
      class: 'btn small' + (hideDone ? ' primary' : ''),
      onclick: function () { hideDone = !hideDone; render(root); }
    }, hideDone ? '显示已完成' : '隐藏已完成');

    const expandBtn = h('button', {
      class: 'btn small ghost',
      onclick: function () {
        const st = WB.store.get();
        const lines = st.settings.domains.filter(function (line) {
          return st.tasks.some(function (t) { return t.domainId === line.id; });
        });
        const allOpen = lines.length && lines.every(function (l) { return expandedLines[l.id]; });
        lines.forEach(function (l) { expandedLines[l.id] = !allOpen; });
        render(root);
      }
    }, '展开 / 收起');

    const toolbar = h('div', { class: 'toolbar' }, [
      search, domainSel, statusSel,
      h('div', { class: 'seg' }, [modeLine, modeDate]),
      hideBtn, expandBtn,
      countLabel,
      h('button', { class: 'btn primary small', style: { marginLeft: 'auto' }, onclick: function () { WB.ui.taskEditor(null, { date: null }); } }, '＋ 新任务')
    ]);

    const list = h('div', {});
    const card = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '任务清单'),
        h('span', { class: 'card-sub' }, '点主线展开子分类，并列成列；列多时可左右拖动'),
        h('div', { class: 'card-actions' }, [
          h('button', {
            class: 'btn small ghost',
            onclick: function () { WB.ui.categoryManager(); }
          }, '管理子分类')
        ])
      ]),
      h('div', { class: 'card-body' }, [toolbar, list])
    ]);

    function match(t) {
      if (filters.domain !== 'all' && t.domainId !== filters.domain) return false;
      if (filters.status !== 'all' && t.status !== filters.status) return false;
      if (filters.q && t.title.toLowerCase().indexOf(filters.q.toLowerCase()) < 0) return false;
      return true;
    }

    function taskRowFor(t) {
      return WB.ui.taskRow(t, { showDate: true });
    }

    /* 一段任务：未完成在上，已完成用分隔线隔开 */
    function renderTaskList(list2) {
      const undone = list2.filter(function (t) { return t.status !== 'done'; });
      const done = list2.filter(function (t) { return t.status === 'done'; });
      const nodes = [];
      undone.forEach(function (t) { nodes.push(taskRowFor(t)); });
      if (done.length && !hideDone) {
        nodes.push(h('div', { class: 'done-divider' }, '已完成 ' + done.length + ' 项'));
        done.forEach(function (t) { nodes.push(taskRowFor(t)); });
      }
      return nodes;
    }

    function refresh() {
      const st = WB.store.get();
      const raw = st.tasks.filter(match);
      const doneCount = raw.filter(function (t) { return t.status === 'done'; }).length;
      const all = hideDone ? raw.filter(function (t) { return t.status !== 'done'; }) : raw;
      countLabel.textContent = '共 ' + raw.length + ' 项'
        + (hideDone && doneCount ? '（已隐藏 ' + doneCount + ' 项已完成）' : '');

      const nodes = [];
      if (!all.length) {
        nodes.push(WB.ui.emptyState(raw.length ? '当前视图里没有未完成的任务（已完成已隐藏）。' : '没有符合条件的任务。'));
      } else if (groupMode === 'line') {
        st.settings.domains.forEach(function (line) {
          const list2 = all.filter(function (t) { return t.domainId === line.id; });
          if (!list2.length) return;
          list2.sort(sortForLine);
          const minutes = U.sum(list2, function (t) { return t.minutes; });
          const done = list2.filter(function (t) { return t.status === 'done'; }).length;
          const open = !!expandedLines[line.id];
          const header = h('div', {
            class: 'line-group-head' + (open ? ' open' : ''),
            onclick: function () { expandedLines[line.id] = !open; render(root); }
          }, [
            h('span', { class: 'chevron' }, open ? '▾' : '▸'),
            WB.ui.chip(line.id),
            h('span', { class: 'line-count' },
              list2.length + ' 项 · ' + U.minutesText(minutes) + (done ? ' · 完成 ' + done : '')),
            h('span', { class: 'spacer' }),
            h('button', {
              class: 'btn small ghost',
              onclick: function (e) { e.stopPropagation(); WB.app.go('long', { line: line.id }); }
            }, '看阶段')
          ]);
          nodes.push(h('div', { class: 'line-group' + (open ? ' open' : '') }, [
            header,
            open ? buildCatBoard(st, line, list2) : null
          ]));
        });
      } else {
        const queue = all.filter(function (t) { return !t.date; }).sort(function (a, b) { return b.energy - a.energy; });
        if (queue.length) {
          nodes.push(h('div', { class: 'task-group-head' }, [
            h('span', { class: 'd' }, '未排期（还没定日期）'),
            h('span', { class: 'total' }, queue.length + ' 项')
          ]));
          renderTaskList(queue).forEach(function (n) { nodes.push(n); });
        }
        const groups = {};
        all.filter(function (t) { return t.date; }).sort(function (a, b) {
          return a.date.localeCompare(b.date);
        }).forEach(function (t) { (groups[t.date] = groups[t.date] || []).push(t); });
        Object.keys(groups).sort().forEach(function (date) {
          const list2 = groups[date];
          const minutes = U.sum(list2, function (t) { return t.minutes; });
          nodes.push(h('div', { class: 'task-group-head' }, [
            h('span', { class: 'd' }, U.fmtDate(date)),
            h('span', { class: 'w' }, U.weekdayName(date) + (date === U.todayISO() ? ' · 今天' : '')),
            h('span', { class: 'total' }, list2.length + ' 项 · ' + U.minutesText(minutes)),
            h('button', {
              class: 'btn small ghost', style: { marginLeft: '8px' },
              onclick: function () { WB.app.go('today', { date: date }); }
            }, '去这一天')
          ]));
          renderTaskList(list2).forEach(function (n) { nodes.push(n); });
        });
      }
      list.replaceChildren.apply(list, nodes);
    }

    root.replaceChildren(card);
    refresh();
  }

  /* 一条主线展开后的列：每个子分类一列，横向排列（可拖动） */
  function buildCatBoard(st, line, list2) {
    const cats = WB.store.categoriesForLine(line.id);
    const cols = [];
    if (!cats.length) {
      cols.push(h('div', { class: 'cat-col' }, [
        h('div', { class: 'cat-col-head' }, [
          h('span', { class: 'cat-col-title' }, '全部任务'),
          h('span', { class: 'cat-col-count' }, list2.length + ' 项')
        ]),
        h('div', { class: 'cat-col-body' }, renderColumn(list2))
      ]));
    } else {
      const used = {};
      cats.forEach(function (cat) {
        const sub = list2.filter(function (t) { return t.categoryId === cat.id; });
        used[cat.id] = true;
        const done = sub.filter(function (t) { return t.status === 'done'; }).length;
        cols.push(h('div', { class: 'cat-col' }, [
          h('div', { class: 'cat-col-head' }, [
            h('span', { class: 'cat-col-title' }, cat.name),
            h('span', { class: 'cat-col-count' }, sub.length ? sub.length + ' 项' + (done ? ' · 完 ' + done : '') : '')
          ]),
          h('div', { class: 'cat-col-body' }, renderColumn(sub))
        ]));
      });
      const rest = list2.filter(function (t) { return !t.categoryId || !used[t.categoryId]; });
      if (rest.length) {
        cols.push(h('div', { class: 'cat-col' }, [
          h('div', { class: 'cat-col-head' }, [
            h('span', { class: 'cat-col-title' }, '未分类'),
            h('span', { class: 'cat-col-count' }, rest.length + ' 项')
          ]),
          h('div', { class: 'cat-col-body' }, renderColumn(rest))
        ]));
      }
    }
    const defaultH = Number(st.settings.boardHeight) || 340;
    const board = h('div', { class: 'cat-board', style: { height: defaultH + 'px' } }, cols);
    const grip = h('div', { class: 'board-resize', title: '按住上下拖动，调整看板高度' }, '拖动调整高度');

    let dragging = false;
    let startY = 0;
    let startH = defaultH;
    function onMove(e) {
      if (!dragging) return;
      const hgt = Math.max(160, Math.min(900, startH + (e.clientY - startY)));
      board.style.height = hgt + 'px';
    }
    function onUp() {
      if (!dragging) return;
      dragging = false;
      document.body.style.cursor = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      WB.store.updateSettings({ boardHeight: board.offsetHeight });
    }
    grip.addEventListener('mousedown', function (e) {
      e.preventDefault();
      dragging = true;
      startY = e.clientY;
      startH = board.offsetHeight;
      document.body.style.cursor = 'ns-resize';
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    return h('div', { class: 'cat-board-wrap' }, [board, grip]);
  }

  function renderColumn(list2) {
    const undone = list2.filter(function (t) { return t.status !== 'done'; });
    const done = list2.filter(function (t) { return t.status === 'done'; });
    const nodes = [];
    undone.forEach(function (t) { nodes.push(WB.ui.taskRow(t, { showDate: true })); });
    if (done.length && !hideDone) {
      nodes.push(h('div', { class: 'done-divider' }, '已完成 ' + done.length + ' 项'));
      done.forEach(function (t) { nodes.push(WB.ui.taskRow(t, { showDate: true })); });
    }
    if (!nodes.length) nodes.push(h('div', { class: 'cat-col-empty' }, hideDone ? '没有未完成任务' : '暂无任务'));
    return nodes;
  }

  /* 主线视图里：未完成在前、已完成沉底；同组按日期，未排期垫底 */
  function sortForLine(a, b) {
    const sa = a.status === 'done' ? 1 : 0;
    const sb = b.status === 'done' ? 1 : 0;
    if (sa !== sb) return sa - sb;
    const da = a.date || '9999-12-31';
    const db = b.date || '9999-12-31';
    if (da !== db) return da.localeCompare(db);
    return b.energy - a.energy;
  }
})();
