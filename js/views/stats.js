/* =========================================================
   视图 · 统计
   完成率 / 专注时长 / 平均精力 / 领域分布 / 习惯达成
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const h = WB.ui.el;
  const views = (WB.views = WB.views || {});

  views.stats = { render: render };

  let range = 'week'; // week | month | all

  function bounds(state, today) {
    if (range === 'week') {
      const start = U.weekStartISO(today);
      return [start, U.addDays(start, 6)];
    }
    if (range === 'month') {
      return [today.slice(0, 7) + '-01', today];
    }
    const dates = state.tasks.map(function (t) { return t.date; }).filter(Boolean).sort();
    const start = dates[0] || today;
    const latest = dates[dates.length - 1] || today;
    return [start, latest > today ? latest : today];
  }

  function rangeName() {
    return range === 'week' ? '本周' : range === 'month' ? '本月' : '全部记录';
  }

  function render(root) {
    const state = WB.store.get();
    const today = U.todayISO();
    const b = bounds(state, today);
    const st = WB.store.statsRange(b[0], b[1]);
    const habitStats = WB.store.habitStats(b[0], b[1]);

    const tabs = h('div', { class: 'toolbar' }, [
      h('div', { class: 'stat-strip' }, [
        btn('本周', 'week'), btn('本月', 'month'), btn('全部记录', 'all')
      ]),
      h('span', { class: 'muted', style: { marginLeft: 'auto' } },
        U.fmtDate(b[0]) + ' – ' + U.fmtDate(b[1]) + ' · ' + rangeName())
    ]);

    function btn(label, value) {
      return h('button', {
        class: 'btn small' + (range === value ? ' primary' : ''),
        onclick: function () { range = value; render(root); }
      }, label);
    }

    /* ---- 概览卡片 ---- */
    let hDone = 0;
    let hProtected = 0;
    let hFailed = 0;
    let hPending = 0;
    Object.keys(habitStats).forEach(function (id) {
      const p = habitStats[id];
      hDone += p.done; hProtected += p.protected; hFailed += p.failed; hPending += p.pending;
    });
    const hConsidered = hDone + hProtected + hFailed;
    const hRate = hConsidered ? (hDone + hProtected) / hConsidered : 0;

    const focusSessions = WB.store.focusSessionsInRange(b[0], b[1]);
    const focusMinutes = U.sum(focusSessions, function (x) { return x.minutes; });

    const cards = h('div', { class: 'stat-cards' }, [
      statCard('完成任务', st.done + ' / ' + st.total, st.total ? Math.round(st.rate * 100) + '% 完成率' : '还没有排期任务'),
      statCard('计划时长', U.hours(st.doneMinutes) + 'h', '计划 ' + U.hours(st.plannedMinutes) + 'h'),
      statCard('实际用时', st.actualCount ? U.minutesText(st.actualMinutes) : '—', st.actualCount
        ? (st.actualCount + ' 条记录 · ' + (st.actualMinutes === st.estimatedForActual
          ? '与预计持平'
          : (st.actualMinutes > st.estimatedForActual
            ? '比预计多 ' + U.minutesText(st.actualMinutes - st.estimatedForActual)
            : '比预计少 ' + U.minutesText(st.estimatedForActual - st.actualMinutes))))
        : '完成任务时填写实际用时'),
      statCard('计时专注', U.minutesText(focusMinutes), focusSessions.length
        ? focusSessions.length + ' 段 · 平均 ' + Math.round(focusMinutes / focusSessions.length) + ' 分钟/段'
        : '还没有计时记录'),
      statCard('平均精力', st.done ? st.avgEnergy.toFixed(1) : '—', '已完成任务的精力评分（1–5）'),
      statCard('习惯达成率', hConsidered ? Math.round(hRate * 100) + '%' : '—',
        '完成 ' + hDone + ' · 保护 ' + hProtected + ' · 失败 ' + hFailed + ' · 待定 ' + hPending)
    ]);

    /* ---- 最近 14 天时长 ---- */
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(U.addDays(today, -i));
    const byDay = {};
    state.tasks.forEach(function (t) {
      if (!t.date || t.date < days[0] || t.date > today) return;
      const d = byDay[t.date] || (byDay[t.date] = { planned: 0, done: 0 });
      d.planned += t.minutes;
      if (t.status === 'done') d.done += t.minutes;
    });
    const maxMin = Math.max(60, Math.max.apply(null, days.map(function (d) {
      return byDay[d] ? byDay[d].planned : 0;
    })));
    const chart = h('div', { class: 'chart' }, days.map(function (d) {
      const info = byDay[d] || { planned: 0, done: 0 };
      const planPct = Math.round(info.planned / maxMin * 100);
      const donePct = Math.round(info.done / maxMin * 100);
      return h('div', { class: 'bar-col' + (d === today ? ' today' : '') }, [
        h('div', { class: 'bar-stack', title: U.fmtDate(d) + '：计划 ' + U.minutesText(info.planned) + '，完成 ' + U.minutesText(info.done) }, [
          h('div', { class: 'bar-plan', style: { height: planPct + '%' } }),
          h('div', { class: 'bar-done', style: { height: donePct + '%' } })
        ]),
        h('div', { class: 'bar-label' }, U.fmtDateShort(d))
      ]);
    }));
    const chartCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '最近 14 天'),
        h('span', { class: 'card-sub' }, '浅色 = 计划时长，绿色 = 已完成时长（今天更深）')
      ]),
      h('div', { class: 'card-body' }, [
        chart,
        h('div', { class: 'chart-legend' }, [
          h('span', {}, '最长一天计划 ' + U.minutesText(maxMin))
        ])
      ])
    ]);

    /* ---- 主线分布 ---- */
    const domainTotal = U.sum(Object.keys(st.byDomain), function (k) { return st.byDomain[k]; });
    const dbarRows = state.settings.domains.map(function (d) {
      const min = st.byDomain[d.id] || 0;
      const pct = domainTotal ? Math.round(min / domainTotal * 100) : 0;
      return h('div', { class: 'dbar-row' }, [
        h('span', {}, WB.ui.chip(d.id)),
        h('div', { class: 'dbar-track' }, [
          h('div', { class: 'dbar-fill', style: { width: pct + '%', background: d.color } })
        ]),
        h('span', { class: 'dbar-val' }, min ? U.minutesText(min) + ' · ' + pct + '%' : '—')
      ]);
    });
    const domainCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '主线时间分布'),
        h('span', { class: 'card-sub' }, '按已完成任务的时长')
      ]),
      h('div', { class: 'card-body' }, [
        domainTotal ? h('div', { class: 'domain-bars' }, dbarRows) : WB.ui.emptyState('这段时间还没有完成记录。')
      ])
    ]);

    /* ---- 习惯达成明细 ---- */
    const rows = state.habits.map(function (hb) {
      const p = habitStats[hb.id] || { done: 0, protected: 0, failed: 0, pending: 0, recorded: 0 };
      const considered = p.done + p.protected + p.failed;
      const rate = considered ? (p.done + p.protected) / considered : 0;
      return h('tr', {}, [
        h('td', {}, hb.name),
        h('td', {}, String(p.done)),
        h('td', {}, String(p.protected)),
        h('td', {}, String(p.failed)),
        h('td', {}, String(p.pending)),
        h('td', { class: 'rate-cell' }, [
          h('span', { class: 'progress' }, [
            h('div', { class: 'progress-fill' + (rate >= 0.8 ? ' ok' : (rate >= 0.5 ? ' warn' : ' over')), style: { width: Math.round(rate * 100) + '%' } })
          ]),
          h('span', { class: 'muted' }, considered ? Math.round(rate * 100) + '%' : '—')
        ])
      ]);
    });
    const habitCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '习惯达成'),
        h('span', { class: 'card-sub' }, '达成 = 完成 + 保护（每周前 5 次「没有完成」自动算保护）；「尚未完成」不计入分母')
      ]),
      h('div', { class: 'card-body' }, [
        h('div', { style: { overflowX: 'auto' } }, [
          h('table', { class: 'habit-stats' }, [
            h('thead', {}, h('tr', {}, [
              h('th', {}, '习惯'), h('th', {}, '完成'), h('th', {}, '保护'), h('th', {}, '失败'), h('th', {}, '尚未完成'), h('th', {}, '达成率')
            ])),
            h('tbody', {}, rows)
          ])
        ])
      ])
    ]);

    root.replaceChildren(tabs, cards, chartCard, h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr)', gap: '18px' } }, [domainCard, habitCard]),
      h('p', { class: 'muted', style: { marginTop: '2px' } },
        '统计覆盖所有已记录的日期，包括你回看历史日期时补记的内容；换电脑或清缓存前记得在「设置」里导出备份。'));
  }

  function statCard(label, num, hint) {
    return h('div', { class: 'stat-card' }, [
      h('div', { class: 'stat-label' }, label),
      h('div', { class: 'stat-num' }, num),
      h('div', { class: 'muted', style: { marginTop: '4px' } }, hint || '')
    ]);
  }
})();
