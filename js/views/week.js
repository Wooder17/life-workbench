/* =========================================================
   视图 · 本周
   周预算 + 7 天任务分布 + 习惯打卡矩阵
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const h = WB.ui.el;
  const views = (WB.views = WB.views || {});

  views.week = { render: render };

  function render(root, params) {
    const s = WB.store;
    const state = s.get();
    const today = U.todayISO();
    const weekStart = (params && params.start) ? U.weekStartISO(params.start) : U.weekStartISO(today);
    const dates = U.weekDates(weekStart);
    const isThisWeek = weekStart === U.weekStartISO(today);

    /* ---- 本周汇总 ---- */
    let plannedMin = 0;
    let doneMin = 0;
    let total = 0;
    let done = 0;
    const dayData = dates.map(function (date) {
      const list = s.tasksOn(date);
      const dMin = U.sum(list, function (t) { return t.minutes; });
      const dDone = U.sum(list.filter(function (t) { return t.status === 'done'; }), function (t) { return t.minutes; });
      plannedMin += dMin;
      doneMin += dDone;
      total += list.length;
      done += list.filter(function (t) { return t.status === 'done'; }).length;
      return { date: date, list: list, minutes: dMin, doneMinutes: dDone };
    });
    const budgetMin = state.settings.weekBudgetHours * 60;
    const pct = budgetMin ? Math.round(plannedMin / budgetMin * 100) : 0;

    const nav = h('div', { class: 'week-nav' }, [
      h('div', {}, [
        h('div', { class: 'week-title' }, isThisWeek ? '本周' : '周视图'),
        h('div', { class: 'week-range' }, U.fmtDate(dates[0]) + ' – ' + U.fmtDate(dates[6])
          + (isThisWeek ? ' · 本周' : '')
          + ' · 第 ' + weekNumber(dates[0]) + ' 周')
      ]),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn ghost small', onclick: function () { WB.app.go('week', { start: U.addDays(weekStart, -7) }); } }, '‹ 上一周'),
      !isThisWeek ? h('button', { class: 'btn small', onclick: function () { WB.app.go('week'); } }, '本周') : null,
      h('button', { class: 'btn ghost small', onclick: function () { WB.app.go('week', { start: U.addDays(weekStart, 7) }); } }, '下一周 ›')
    ]);

    const budgetCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '周预算'),
        h('span', { class: 'card-sub' }, '目标 ' + state.settings.weekBudgetHours + 'h/周 · 深度专注 ' + state.settings.focusHoursPerDay + 'h/天')
      ]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'stat-strip', style: { marginBottom: '10px' } }, [
          h('span', { class: 'stat-chip' }, ['计划', h('b', {}, U.hours(plannedMin) + 'h'), h('span', {}, '/ ' + state.settings.weekBudgetHours + 'h')]),
          h('span', { class: 'stat-chip' }, ['已完成', h('b', {}, U.hours(doneMin) + 'h')]),
          h('span', { class: 'stat-chip' }, ['任务', h('b', {}, done + ' / ' + total)]),
          h('span', { class: 'stat-chip' }, ['完成率', h('b', {}, total ? Math.round(done / total * 100) + '%' : '—')])
        ]),
        WB.ui.progress(plannedMin, budgetMin, pct > 100 ? 'over' : (pct > 85 ? 'warn' : 'ok')),
        h('div', { class: 'muted', style: { marginTop: '6px' } },
          '排期已占预算 ' + pct + '%' + (pct > 100 ? '（超了，考虑挪到下周或先不排期）' : '（预算只是参考，留白也算计划）'))
      ])
    ]);

    /* ---- 7 天网格 ---- */
    const grid = h('div', { class: 'week-grid' }, dayData.map(function (d) {
      const isToday = d.date === today;
      const isPast = d.date < today;
      return h('div', { class: 'week-col' + (isToday ? ' today' : '') }, [
        h('div', { class: 'week-col-head' }, [
          h('span', { class: 'week-day-name' }, U.weekdayName(d.date)),
          h('span', { class: 'week-day-date' }, U.fmtDateShort(d.date)),
          h('span', { class: 'week-day-total' }, d.minutes ? U.minutesText(d.minutes) : '')
        ]),
        h('div', { class: 'week-col-body' }, d.list.length
          ? d.list.map(miniTask)
          : h('div', { class: 'empty', style: { padding: '12px 2px', fontSize: '12px' } }, isPast ? '' : '—')),
        h('div', { class: 'week-col-foot' }, [
          h('button', {
            class: 'btn small',
            onclick: function () { WB.ui.taskEditor(null, { date: d.date }); }
          }, '＋ 添加')
        ])
      ]);
    }));

    /* ---- 习惯矩阵 ---- */
    const headRow = h('tr', {}, [h('th', {}, '习惯')].concat(dates.map(function (d) {
      return h('th', { class: d === today ? 'today' : '' }, [
        U.weekdayName(d), h('br'), h('span', { style: { fontWeight: 400 } }, U.fmtDateShort(d))
      ]);
    })));
    const habitRows = state.habits.map(function (hb) {
      return h('tr', {}, [h('th', { title: hb.note || '' }, hb.name)].concat(dates.map(function (d) {
        return h('td', {}, WB.ui.habitCell(hb, d));
      })));
    });
    const habitCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '习惯打卡'),
        h('span', { class: 'card-sub' }, '点格子记录：完成 / 尚未完成 / 没有完成'),
        h('div', { class: 'card-actions' }, [
          h('button', { class: 'btn small ghost', onclick: function () { WB.ui.habitManager(); } }, '编辑习惯')
        ])
      ]),
      h('div', { class: 'card-body' }, [
        h('div', { style: { overflowX: 'auto' } }, [
          h('table', { class: 'habit-table' }, [
            h('thead', {}, headRow),
            h('tbody', {}, habitRows)
          ])
        ]),
        WB.ui.habitLegend(),
        h('div', { class: 'muted', style: { marginTop: '10px' } },
          '规则：每天只记「完成 / 尚未完成 / 没有完成」；每周前 5 次「没有完成」自动算保护，第 6 次起算失败。')
      ])
    ]);

    /* ---- 循环任务：本周进度 ---- */
    const dailyRoutines = state.routines.filter(function (r) { return r.every === 'day' && r.active !== false; });
    const weeklyRoutines = state.routines.filter(function (r) { return r.every === 'week' && r.active !== false; });
    const routineRows = [];
    dailyRoutines.forEach(function (r) {
      const doneDays = dates.map(function (d) { return s.routineCount(r.id, d) > 0; });
      const n = doneDays.filter(Boolean).length;
      routineRows.push(h('div', { class: 'routine-week-row', onclick: function () { WB.ui.routineEditor(r); } }, [
        h('span', { class: 'routine-week-name' }, r.title),
        h('span', { class: 'routine-dots' }, doneDays.map(function (v) {
          return h('i', { class: 'routine-dot' + (v ? ' on' : ''), title: v ? '已完成' : '未完成' });
        })),
        h('span', { class: 'routine-week-val' }, n + '/7 天')
      ]));
    });
    weeklyRoutines.forEach(function (r) {
      const target = s.routineTarget(r);
      const count = s.routineCount(r.id, weekStart);
      const done = count >= target;
      routineRows.push(h('div', { class: 'routine-week-row', onclick: function () { WB.ui.routineEditor(r); } }, [
        h('span', { class: 'routine-week-name' }, r.title),
        h('span', { class: 'routine-week-bar' }, [
          WB.ui.progress(count, target, done ? 'ok' : '')
        ]),
        h('span', { class: 'routine-week-val' }, count + '/' + target + (done ? ' 已完成' : ' · 剩 ' + (target - count)))
      ]));
    });
    const routineCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '循环任务'),
        h('span', { class: 'card-sub' }, '每日主线按天计，每周任务按周计 · 点行可编辑'),
        h('div', { class: 'card-actions' }, [
          h('button', { class: 'btn small ghost', onclick: function () { WB.ui.routineEditor(null); } }, '＋ 新循环任务')
        ])
      ]),
      h('div', { class: 'card-body', style: { paddingTop: '8px' } }, routineRows.length
        ? routineRows
        : [WB.ui.emptyState('还没有循环任务。')])
    ]);

    /* ---- 本周审计（本周计划 + 自动统计 + 三问） ---- */
    const review = s.getReview(weekStart);
    const weekStats = s.statsRange(weekStart, dates[6]);
    const hStats = s.habitStats(weekStart, dates[6]);
    let hDone = 0;
    let hProt = 0;
    let hFail = 0;
    Object.keys(hStats).forEach(function (id) {
      hDone += hStats[id].done; hProt += hStats[id].protected; hFail += hStats[id].failed;
    });
    const hCons = hDone + hProt + hFail;
    const hRate = hCons ? Math.round((hDone + hProt) / hCons * 100) : null;
    const ratingSel = WB.ui.selectEl([
      { value: 0, label: '未评' },
      { value: 1, label: '1 · 很差' },
      { value: 2, label: '2 · 偏低' },
      { value: 3, label: '3 · 一般' },
      { value: 4, label: '4 · 不错' },
      { value: 5, label: '5 · 很好' }
    ], review.rating, function () { s.setReview(weekStart, { rating: Number(ratingSel.value) }); });
    function reviewField(label, key, placeholder) {
      const ta = h('textarea', {
        class: 'textarea review-input', rows: 3, placeholder: placeholder || '',
        onchange: function () {
          const patch = {};
          patch[key] = ta.value;
          s.setReview(weekStart, patch);
        }
      }, review[key] || '');
      return h('div', { class: 'review-field' }, [
        h('div', { class: 'review-label' }, label),
        ta
      ]);
    }
    /* 本周计划：周初写，审计时对照；单独一块，跟三个问题区分开 */
    const planField = h('div', { class: 'review-plan' }, [
      h('div', { class: 'review-plan-head' }, [
        h('span', { class: 'review-plan-title' }, '本周计划'),
        h('span', { class: 'review-plan-hint' }, '周初写下这周想重点做什么、预期结果；审计时回来对照')
      ]),
      h('textarea', {
        class: 'textarea review-input review-plan-input',
        rows: 4,
        'aria-label': '本周计划',
        placeholder: '例如：德语 A1 每天 30 分钟 / 论文读完 5 篇文献 / 周五前改完简历初稿',
        onchange: function (e) {
          s.setReview(weekStart, { plan: e.target.value });
        }
      }, review.plan)
    ]);
    const focusSessions = s.focusSessionsInRange(weekStart, dates[dates.length - 1]);
    const focusMinutes = U.sum(focusSessions, function (x) { return x.minutes; });
    const reviewCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '本周审计'),
        h('span', { class: 'card-sub' },
          '先写本周计划，再用自动统计和三问审计；改完自动保存'
          + (review.updatedAt ? '（上次保存 ' + U.stampText(review.updatedAt).slice(-5) + '）' : '')),
        h('div', { class: 'card-actions' }, [
          h('span', { class: 'muted', style: { alignSelf: 'center' } }, '本周状态'),
          ratingSel
        ])
      ]),
      h('div', { class: 'card-body' }, [
        planField,
        h('div', { class: 'stat-strip', style: { marginTop: '14px', marginBottom: '12px' } }, [
          h('span', { class: 'stat-chip' }, ['任务', h('b', {}, weekStats.done + ' / ' + weekStats.total),
            h('span', {}, weekStats.total ? ' · ' + Math.round(weekStats.done / weekStats.total * 100) + '%' : '')]),
          h('span', { class: 'stat-chip' }, ['完成时长', h('b', {}, U.minutesText(weekStats.doneMinutes)),
            h('span', {}, ' / 计划 ' + U.minutesText(weekStats.plannedMinutes))]),
          h('span', { class: 'stat-chip' }, ['计时专注', h('b', {}, U.minutesText(focusMinutes)),
            h('span', {}, ' · ' + focusSessions.length + ' 段')]),
          h('span', { class: 'stat-chip' }, ['实际用时', h('b', {}, weekStats.actualCount ? U.minutesText(weekStats.actualMinutes) : '—'),
            h('span', {}, weekStats.actualCount ? ' / 预计 ' + U.minutesText(weekStats.estimatedForActual) : ' · 完成时填')]),
          h('span', { class: 'stat-chip' }, ['习惯达成', h('b', {}, hRate === null ? '—' : hRate + '%'),
            h('span', {}, ' 完成 ' + hDone + ' · 保护 ' + hProt + ' · 失败 ' + hFail)]),
          h('span', { class: 'stat-chip' }, ['循环任务', h('b', {}, U.sum(s.routinesAll(), function (r) { return s.routineCount(r.id, weekStart); }) + ' 次')])
        ]),
        h('div', { class: 'review-grid' }, [
          reviewField('① 这周做得好的（继续保持什么）', 'good', '例如：德语连续 5 天完成了每日主线…'),
          reviewField('② 卡住 / 没做到的（不评判，只记录）', 'stuck', '例如：论文卡在文献，周三之后没推进…'),
          reviewField('③ 下周最重要的 1–3 件事', 'next', '例如：1) 论文初稿 2) 德语 A1 复习 3) 简历定稿')
        ])
      ])
    ]);

    root.replaceChildren(nav, budgetCard, grid, h('div', { style: { height: '18px' } }), routineCard,
      h('div', { style: { height: '18px' } }), habitCard,
      h('div', { style: { height: '18px' } }), reviewCard);
  }

  function miniTask(t) {
    const done = t.status === 'done';
    const d = WB.store.domainById(t.domainId);
    return h('div', {
      class: 'mini-task' + (done ? ' done' : ''),
      onclick: function (e) {
        if (e.target.closest('.check')) return;
        WB.ui.taskEditor(t);
      }
    }, [
      h('button', {
        class: 'check',
        onclick: function (e) { e.stopPropagation(); WB.store.toggleDone(t.id); }
      }, done ? '✓' : ''),
      h('div', { style: { minWidth: 0 } }, [
        h('div', { class: 'mini-title' }, t.title),
        h('div', { class: 'mini-meta' }, [
          h('i', { class: 'mini-dot', style: { background: d.color } }),
          h('span', { style: { color: 'var(--muted)', fontSize: '10.5px' } }, U.minutesText(t.minutes)),
          h('span', { style: { color: 'var(--muted)', fontSize: '10.5px' } }, '精' + t.energy)
        ])
      ])
    ]);
  }

  function weekNumber(dateISO) {
    const d = U.parseISO(dateISO);
    const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayNr = (d.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNr + 3);
    const firstThursday = new Date(target.getFullYear(), 0, 4);
    const diff = target - firstThursday;
    return 1 + Math.round(diff / (7 * 86400000));
  }
})();
