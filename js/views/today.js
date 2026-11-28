/* =========================================================
   视图 · 今日
   核心闭环：看今天 → 加任务 / 从队列挑 → 执行 → 勾完成
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const h = WB.ui.el;
  const views = (WB.views = WB.views || {});

  views.today = { render: render };

  function statChip(label, value) {
    return h('span', { class: 'stat-chip' }, [label, h('b', {}, value)]);
  }

  function render(root, params) {
    const s = WB.store;
    const state = s.get();
    const date = (params && params.date) || U.todayISO();
    const isToday = date === U.todayISO();
    const day = s.daySummary(date);

    const datebar = h('div', { class: 'datebar' }, [
      h('button', { class: 'btn ghost small', onclick: function () { WB.app.go('today', { date: U.addDays(date, -1) }); } }, '‹ 前一天'),
      h('div', { class: 'date-main' }, [
        h('div', { class: 'date-title' }, U.fmtDateLong(date) + (isToday ? ' · 今天' : '')),
        h('div', { class: 'date-sub' },
          isToday
            ? ('共 ' + day.total + ' 项任务，计划 ' + U.minutesText(day.plannedMinutes) + '；完成的记一笔，没做完的留给明天')
            : '正在编辑非今天的日期，改动会直接保存')
      ]),
      h('div', { class: 'date-actions' }, [
        !isToday ? h('button', { class: 'btn small', onclick: function () { WB.app.go('today'); } }, '回到今天') : null,
        h('button', { class: 'btn ghost small', onclick: function () { WB.app.go('today', { date: U.addDays(date, 1) }); } }, '后一天 ›')
      ])
    ]);

    const strip = h('div', { class: 'stat-strip' }, [
      statChip('完成', day.done + ' / ' + day.total),
      statChip('计划时长', U.minutesText(day.plannedMinutes)),
      statChip('已完成时长', U.minutesText(day.doneMinutes)),
      day.actualCount ? statChip('实际时长', U.minutesText(day.actualMinutes)) : null,
      statChip('精力消耗', day.energyDone ? day.energyDone + ' 点' : '—')
    ]);

    /* ---- 任务区 ---- */
    const leftBody = [];
    if (!day.tasks.length) {
      leftBody.push(WB.ui.emptyState('还没有任务。点右上「＋ 添加任务」新建一条；没排期的任务都在「清单」里。'));
    } else {
      WB.data.BLOCKS.forEach(function (b) {
        const list = day.tasks.filter(function (t) { return (t.block || 'any') === b.id; });
        if (!list.length) return;
        const minutes = U.sum(list, function (t) { return t.minutes; });
        leftBody.push(h('div', { class: 'group-head' }, [
          h('span', { class: 'time-badge', title: b.range || '' }, b.range ? b.name + ' · ' + b.range : b.name),
          h('span', { class: 'g-time' }, list.length + ' 项 · ' + U.minutesText(minutes))
        ]));
        list.forEach(function (t) { leftBody.push(WB.ui.taskRow(t)); });
      });
    }
    /* 「添加」和标题同一行：点开是弹窗，详细设置在弹窗里填 */
    const tasksCard = WB.ui.panel('今日任务', leftBody, [
      h('button', {
        class: 'btn small primary',
        title: '新建任务：标题、主线、日期、精力、时长、时段、四象限都在弹窗里填',
        onclick: function () { WB.ui.taskEditor(null, { date: date }); }
      }, '＋ 添加任务')
    ]);

    /* ---- 右侧：循环任务 / 习惯 / 邮件摘要 / 语录 ---- */
    const side = [];
    side.push(buildRoutineCard(date));
    side.push(buildHabitCard(date));
    side.push(buildMailCard());
    side.push(buildQuoteCard(date));

    const leftCards = [];
    if (isToday) leftCards.push(buildTimerCard());
    leftCards.push(tasksCard);

    root.replaceChildren(datebar, strip, h('div', { class: 'today-grid' }, [
      h('div', {}, leftCards),
      h('div', { class: 'today-side' }, side)
    ]));
  }

  /* 学习计时：番茄钟 / 正计时 */
  function clockText(sec, mode) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = function (n) { return n < 10 ? '0' + n : String(n); };
    if (h > 0) return h + ':' + p(m) + ':' + p(s);
    return p(m) + ':' + p(s);
  }

  function buildTimerCard() {
    const s = WB.store;
    const state = s.get();
    const snap = s.timerSnapshot();
    const today = U.todayISO();
    const todaySessions = s.focusSessionsOn(today);
    const todayMinutes = s.focusMinutesOn(today);
    const limit = snap.minutes * 60000;
    const pct = snap.mode === 'countdown'
      ? (limit ? Math.min(100, snap.elapsedMs / limit * 100) : 0)
      : Math.min(100, snap.elapsedMs / 3600000 * 100);

    const tasks = s.tasksOn(today);
    const linked = snap.taskId ? s.taskById(snap.taskId) : null;
    const statusText = snap.running
      ? (snap.mode === 'countdown' ? '倒计时进行中，专注就好' : '正计时进行中')
      : (snap.elapsedMs > 0 ? '已暂停' : '选好时间，点开始');

    const modeBtn = function (mode, label) {
      const active = snap.mode === mode;
      return h('button', {
        class: 'btn small' + (active ? ' primary' : ''),
        onclick: function () {
          if (snap.running) return;
          s.configureTimer({ mode: mode });
        }
      }, label);
    };
    const preset = function (min) {
      const active = snap.mode === 'countdown' && snap.minutes === min;
      return h('button', {
        class: 'btn small ghost timer-preset' + (active ? ' active' : ''),
        onclick: function () {
          if (snap.running) return;
          s.configureTimer({ minutes: min });
        }
      }, min + ' 分钟');
    };

    const taskSel = WB.ui.selectEl(
      [{ value: '', label: '（不关联任务）' }].concat(tasks.map(function (t) {
        return { value: t.id, label: (t.status === 'done' ? '✓ ' : '') + t.title };
      })),
      snap.taskId || '',
      function () {
        if (snap.running) { taskSel.value = snap.taskId || ''; return; }
        s.configureTimer({ taskId: taskSel.value || null });
      }
    );
    if (snap.running) taskSel.disabled = true;

    const customInput = h('input', {
      class: 'input timer-custom-input', type: 'number', min: 1, max: 600, step: 5,
      value: snap.minutes, title: '自定义分钟数（1–600）'
    });
    function applyCustom() {
      if (snap.running) { WB.ui.toast('先暂停或结束当前计时'); return; }
      const v = Math.round(Number(customInput.value));
      if (!v || v < 1 || v > 600) { WB.ui.toast('请输入 1–600 分钟'); customInput.focus(); return; }
      WB.store.configureTimer({ minutes: v });
    }
    customInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); applyCustom(); }
    });

    const primaryBtn = h('button', {
      class: 'btn primary',
      onclick: function () {
        WB.app.ensureAudio();
        if (snap.running) {
          s.pauseTimer();
        } else if (snap.elapsedMs > 0) {
          s.startTimer();
        } else {
          s.startTimer({ mode: snap.mode, minutes: snap.minutes, taskId: snap.taskId });
        }
      }
    }, snap.running ? '暂停' : (snap.elapsedMs > 0 ? '继续' : '开始'));
    const stopBtn = (snap.elapsedMs > 0 || snap.running) ? h('button', {
      class: 'btn small ghost',
      onclick: function () {
        const res = s.stopTimer();
        WB.app.ensureAudio();
        WB.ui.toast(res.recorded
          ? '记下 ' + res.minutes + ' 分钟专注'
          : '这次不到 1 分钟，没有记录');
      }
    }, '结束') : null;

    return h('section', { class: 'card timer-card' + (snap.running ? ' running' : '') }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '学习计时'),
        h('span', { class: 'card-sub' }, statusText),
        h('div', { class: 'card-actions' }, [
          h('div', { class: 'seg' }, [modeBtn('countdown', '倒计时'), modeBtn('countup', '正计时')])
        ])
      ]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'timer-main' }, [
          h('div', { class: 'timer-left' }, [
            h('div', {
              class: 'timer-time' + (snap.running ? ' running' : ''),
              id: 'focus-time'
            }, clockText(snap.displaySec, snap.mode)),
            h('div', { class: 'progress timer-progress' }, [
              h('div', { class: 'progress-fill', id: 'focus-bar', style: { width: pct + '%' } })
            ])
          ]),
          h('div', { class: 'timer-controls' }, [
            primaryBtn,
            stopBtn
          ])
        ]),
        h('div', { class: 'timer-options' }, [
          snap.mode === 'countdown'
            ? h('div', { class: 'timer-presets' }, [15, 25, 45, 60].map(preset).concat([
              h('span', { class: 'timer-custom' }, [
                customInput,
                h('button', { class: 'btn small ghost', onclick: applyCustom }, '设定')
              ])
            ]))
            : h('span', { class: 'muted' }, '正计时：从 0 开始累计，结束时记录实际时长'),
          taskSel
        ]),
        h('div', { class: 'timer-total muted' },
          '今天已专注 ' + todayMinutes + ' 分钟 · ' + todaySessions.length + ' 段'
          + (snap.elapsedMs > 0 ? '　当前这段 ' + clockText(Math.floor(snap.elapsedMs / 1000), 'countup') : '')
          + (linked ? '　计时对象：' + linked.title : ''))
      ])
    ]);
  }

  /* 循环任务：每日主线 + 每周任务 */
  function buildRoutineCard(date) {
    const state = WB.store.get();
    const daily = state.routines.filter(function (r) { return r.every === 'day' && r.active !== false; });
    const weekly = state.routines.filter(function (r) { return r.every === 'week' && r.active !== false; });

    function groupHead(title, sub) {
      return h('div', { class: 'group-head' }, [title, h('span', { class: 'g-time' }, sub)]);
    }

    const body = [];
    if (!daily.length && !weekly.length) {
      body.push(WB.ui.emptyState('还没有循环任务。适合放「每天要做」或「每周 N 次」的事，例如背单词、精听。'));
    }
    if (daily.length) {
      const doneToday = daily.filter(function (r) {
        return WB.store.routineCount(r.id, date) > 0;
      }).length;
      body.push(groupHead('每日主线', doneToday + ' / ' + daily.length + ' 完成'));
      daily.forEach(function (r) { body.push(WB.ui.routineRow(r, date)); });
    }
    if (weekly.length) {
      const remain = U.sum(weekly, function (r) {
        return Math.max(0, WB.store.routineTarget(r) - WB.store.routineCount(r.id, date));
      });
      body.push(groupHead('每周任务', '本周还剩 ' + remain + ' 次'));
      weekly.forEach(function (r) { body.push(WB.ui.routineRow(r, date)); });
    }

    return h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '循环任务'),
        h('span', { class: 'card-sub' }, '每天 / 每周固定要做的事'),
        h('div', { class: 'card-actions' }, [
          h('button', { class: 'btn small ghost', onclick: function () { WB.ui.routineEditor(null); } }, '＋ 新循环任务'),
          h('button', { class: 'btn small ghost', onclick: function () { WB.app.go('settings'); } }, '管理')
        ])
      ]),
      h('div', { class: 'card-body', style: { paddingTop: '8px' } }, body)
    ]);
  }

  function buildMailCard() {
    const I = WB.integrations;
    if (!I || !I.get) return h('div');
    const cfg = I.get();
    if (!cfg || !cfg.mail) return h('div');
    if (cfg.error) return h('div');
    if (!cfg.mail.account && !cfg.lastSummary) return h('div');
    const s = cfg.lastSummary;
    const summaryIsToday = !!(s && s.generatedAt && U.stampText(s.generatedAt).slice(0, 10) === U.todayISO());
    const body = [];
    body.push(h('div', { class: 'mail-card-meta' }, [
      h('span', {}, cfg.mail.account || '未设置邮箱'),
      h('span', {}, s ? U.stampText(s.generatedAt) + ' · ' + (s.emailCount || 0) + ' 封' + (summaryIsToday ? '' : ' · 旧摘要') : '还没有摘要')
    ]));
    if (s) {
      body.push(h('div', { class: 'mail-card-text' }, s.summary || ''));
    } else {
      body.push(h('div', { class: 'muted' }, (cfg.ai && cfg.ai.hasKey)
        ? '点下面按钮，读取最近的未读邮件并生成一段中文摘要。'
        : '先在「设置 → 邮箱摘要」里填写 AI API Key，并确认 Outlook 已登录。'));
    }
    body.push(h('div', { class: 'mail-card-actions' }, [
      h('button', {
        class: 'btn small primary',
        onclick: function () {
          I.summarize(false).catch(function (e) { WB.ui.toast('生成失败：' + (e.message || e)); });
        }
      }, s ? '重新总结' : '生成摘要'),
      s ? h('button', {
        class: 'btn small ghost',
        onclick: function () { I.showSummary(s); }
      }, '查看全文') : null
    ]));
    return h('section', { class: 'card mail-card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '邮件摘要'),
        h('span', { class: 'card-sub' }, 'Outlook · 只读 · 中文摘要')
      ]),
      h('div', { class: 'card-body' }, body)
    ]);
  }

  function buildQuoteCard(date) {    const state = WB.store.get();
    if (!state.quotes.length) return h('div');
    const idx = U.weekdayIndex(date) % state.quotes.length;
    const quote = state.quotes[idx];
    return h('section', { class: 'card quote-card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '今日语录'),
        h('div', { class: 'card-actions' }, [
          h('button', { class: 'btn small ghost', onclick: function () { editQuote(idx); } }, '修改')
        ])
      ]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'quote-text' }, quote),
        h('div', { class: 'quote-foot muted' }, [
          h('span', {}, '每天轮换 · 共 ' + state.quotes.length + ' 条'),
          h('button', { class: 'btn small ghost', onclick: function () { WB.app.go('settings'); } }, '去设置里编辑')
        ])
      ])
    ]);
  }

  function editQuote(idx) {
    const state = WB.store.get();
    const ta = h('textarea', { class: 'textarea', rows: 4 }, state.quotes[idx] || '');
    let m = null;
    m = WB.ui.modal({
      title: '编辑语录',
      body: WB.ui.formRow('语录', ta),
      actions: [
        h('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '取消'),
        h('button', {
          class: 'btn primary',
          onclick: function () {
            const list = state.quotes.slice();
            list[idx] = ta.value;
            WB.store.setQuotes(list);
            m.close();
            WB.ui.toast('语录已保存');
          }
        }, '保存')
      ]
    });
  }

  function buildHabitCard(date) {
    const state = WB.store.get();
    const rows = state.habits.map(function (hb) {
      const disp = WB.store.habitDisplay(date, hb.id);
      return h('div', { class: 'habit-row' }, [
        h('div', { class: 'habit-main' }, [
          h('span', { class: 'habit-name' }, hb.name),
          WB.ui.noteBlock(hb.note, function (v) { WB.store.updateHabit(hb.id, { note: v }); })
        ]),
        h('span', { class: 'habit-state-label' }, disp.label),
        WB.ui.habitCell(hb, date)
      ]);
    });
    return h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '今日习惯'),
        h('div', { class: 'card-actions' }, [
          h('button', { class: 'btn small ghost', onclick: function () { WB.ui.habitManager(); } }, '编辑'),
          h('button', { class: 'btn small ghost', onclick: function () { WB.app.go('week'); } }, '看整周')
        ])
      ]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'habit-list' }, rows),
        WB.ui.habitLegend(),
        h('div', { class: 'muted', style: { marginTop: '8px' } },
          '只记三件事：完成 / 尚未完成 / 没有完成。每周前 5 次「没有完成」自动记为保护，第 6 次起记为失败。')
      ])
    ]);
  }

})();
