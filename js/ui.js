/* =========================================================
   我的工作台 · UI 组件层
   - 极简 DOM 构造（h 风格），不依赖框架
   - 弹窗 / 气泡菜单 / toast / 任务行 / 任务编辑 / 习惯格子
   - 视图只组合这些原子件，方便后面替换或扩展
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;

  /* ---------- DOM 构造 ---------- */
  function addChildren(node, children) {
    if (children == null) return;
    if (Array.isArray(children)) {
      children.forEach(function (c) { addChildren(node, c); });
    } else if (children instanceof Node) {
      node.appendChild(children);
    } else {
      node.appendChild(document.createTextNode(String(children)));
    }
  }

  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        const v = props[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k === 'style') {
          if (typeof v === 'string') node.style.cssText = v;
          else Object.assign(node.style, v);
        } else if (k.slice(0, 2) === 'on' && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'type' || k === 'placeholder' || k === 'title' || k === 'min' || k === 'max' || k === 'step' || k === 'htmlFor' || k === 'rows' || k === 'accept') {
          node[k] = v;
        } else {
          node.setAttribute(k, v);
        }
      });
    }
    addChildren(node, children);
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  /* ---------- 小展示件 ---------- */
  function chip(domainId) {
    const d = WB.store.domainById(domainId);
    return el('span', { class: 'chip', style: { color: d.color, background: d.soft } }, [
      el('i', { class: 'dot', style: { background: d.color } }),
      d.name
    ]);
  }

  function energyDots(v, showNum) {
    const wrap = el('span', { class: 'energy', title: '精力 ' + v + '/5（' + WB.data.energyName(v) + '）' });
    for (let i = 1; i <= 5; i++) wrap.appendChild(el('i', { class: 'e-dot' + (i <= v ? ' on' : '') }));
    if (showNum) wrap.appendChild(el('span', { class: 'meta-item', style: { marginLeft: '3px' } }, v + '/5'));
    return wrap;
  }

  function quadBadge(qid) {
    const q = WB.data.QUADRANTS.find(function (x) { return x.id === qid; });
    if (!q) return null;
    /* 用完整说法（「紧急不重要」），不用「急轻」这种缩写 */
    return el('span', { class: 'quad ' + qid, title: q.name }, q.name);
  }

  function progress(value, max, cls) {
    const pct = max > 0 ? Math.min(100, Math.round(value / max * 100)) : 0;
    return el('div', { class: 'progress' }, [
      el('div', { class: 'progress-fill' + (cls ? ' ' + cls : ''), style: { width: pct + '%' } })
    ]);
  }

  function panel(title, body, actions, extraClass) {
    return el('section', { class: 'card' + (extraClass ? ' ' + extraClass : '') }, [
      title ? el('div', { class: 'card-head' }, [
        typeof title === 'string' ? el('h2', { class: 'card-title' }, title) : title,
        actions ? el('div', { class: 'card-actions' }, actions) : null
      ]) : null,
      el('div', { class: 'card-body' }, body)
    ]);
  }

  function emptyState(text) {
    return el('div', { class: 'empty' }, text);
  }

  /* ---------- 弹窗 / 气泡 / toast ---------- */
  const modalStack = [];

  function modal(opts) {
    const root = document.getElementById('overlay-root');
    let overlay = null;
    let closed = false;
    const self = { close: null, overlay: null };
    function close() {
      if (closed) return;
      closed = true;
      if (overlay && overlay.parentNode) overlay.remove();
      document.removeEventListener('keydown', onKey);
      const at = modalStack.indexOf(self);
      if (at >= 0) modalStack.splice(at, 1);
      if (typeof opts.onClose === 'function') {
        try { opts.onClose(); } catch (err) { if (typeof console !== 'undefined') console.error(err); }
      }
    }
    function onKey(e) {
      if (e.key !== 'Escape') return;
      if (modalStack[modalStack.length - 1] !== self) return;
      close();
    }

    const actions = opts.actions || null;
    overlay = el('div', {
      class: 'overlay',
      onclick: function (e) { if (e.target === overlay) close(); }
    }, [
      el('div', { class: 'modal' + (opts.wide ? ' wide' : ''), role: 'dialog' }, [
        el('div', { class: 'modal-head' }, [
          el('h3', {}, opts.title || ''),
          el('button', { class: 'btn icon', title: '关闭（Esc）', onclick: close }, '✕')
        ]),
        el('div', { class: 'modal-body' }, opts.body || null),
        actions ? el('div', { class: 'modal-foot' }, actions) : null
      ])
    ]);
    root.appendChild(overlay);
    modalStack.push(self);
    document.addEventListener('keydown', onKey);
    setTimeout(function () {
      const first = overlay.querySelector('input:not([type="hidden"]), textarea, select');
      if (first) first.focus();
    }, 30);
    self.close = close;
    self.overlay = overlay;
    return self;
  }

  function confirmDialog(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      let m = null;
      m = modal({
        title: opts.title || '确认操作',
        body: el('p', { class: 'confirm-text' }, message),
        actions: [
          el('button', { class: 'btn ghost', onclick: function () { m.close(); resolve(false); } }, '取消'),
          el('button', { class: 'btn danger', onclick: function () { m.close(); resolve(true); } }, opts.okText || '确定')
        ]
      });
    });
  }

  function popover(anchor, content) {
    const root = document.getElementById('overlay-root');
    const pop = el('div', { class: 'popover' }, content);
    root.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    let left = r.left;
    if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;
    if (left < 8) left = 8;
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';

    function outside(e) {
      if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) close();
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function close() {
      pop.remove();
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('keydown', onKey);
    }
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onKey);
    return { close: close, el: pop };
  }

  function toast(message, kind) {
    const root = document.getElementById('toast-root');
    const node = el('div', { class: 'toast' + (kind ? ' ' + kind : '') }, message);
    root.appendChild(node);
    setTimeout(function () { node.remove(); }, 2600);
  }

  /* ---------- 任务行 ---------- */
  function taskRow(task, opts) {
    opts = opts || {};
    const s = WB.store;
    const done = task.status === 'done';
    const doing = task.status === 'doing';
    const row = el('div', {
      class: 'task-row' + (done ? ' done' : '') + (doing ? ' doing' : ''),
      dataset: { id: task.id }
    }, [
      el('button', {
        class: 'check',
        title: done ? '标为未完成' : '标为完成',
        onclick: function (e) { e.stopPropagation(); s.toggleDone(task.id); }
      }, done ? '✓' : ''),
      el('div', { class: 'task-main' }, [
        el('div', {
          class: 'task-title',
          title: '点击编辑',
          onclick: function () { taskEditor(task); }
        }, task.title),
        el('div', { class: 'task-meta' }, [
          chip(task.domainId),
          task.categoryId && WB.store.categoryById(task.categoryId)
            ? el('span', { class: 'meta-item' }, '／' + WB.store.categoryById(task.categoryId).name)
            : null,
          energyDots(task.energy),
          el('span', { class: 'meta-item' }, '⏱ ' + U.minutesText(task.minutes)),
          task.block && task.block !== 'any' ? el('span', { class: 'meta-item' }, WB.data.blockName(task.block)) : null,
          task.stageId && opts.stageLink !== false && WB.store.stageById(task.stageId)
            ? el('span', {
              class: 'meta-item stage-link',
              title: '所属阶段（点击查看阶段任务）',
              onclick: function (e) {
                e.stopPropagation();
                const st = WB.store.stageById(task.stageId);
                if (st) stageDetail(st);
              }
            }, '· ' + WB.store.stageById(task.stageId).title)
            : null,
          quadBadge(task.quadrant),
          opts.showDate ? el('span', { class: 'meta-item' }, task.date ? U.fmtDateShort(task.date) : '未排期') : null,
          task.status === 'hold' ? el('span', { class: 'meta-item' }, '暂缓') : null,
          task.status === 'optional' ? el('span', { class: 'meta-item' }, '选做') : null
        ]),
        opts.showNote === false ? null : noteBlock(task.note, function (v) {
          WB.store.updateTask(task.id, { note: v });
        }),
        done ? actualRow(task) : null
      ]),
      done ? null : el('button', {
        class: 'task-doing-btn' + (doing ? ' on' : ''),
        title: doing ? '取消「进行中」' : '直接标记为「进行中」（不用打开编辑）',
        onclick: function (e) {
          e.stopPropagation();
          WB.store.updateTask(task.id, { status: doing ? 'todo' : 'doing' });
        }
      }, doing ? '进行中' : '开始'),
      opts.compact ? null : el('button', {
        class: 'row-menu',
        title: '更多操作',
        onclick: function (e) { e.stopPropagation(); rowMenu(e.currentTarget, task); }
      }, '⋯')
    ]);
    return row;
  }

  function actualRow(task) {
    const s = WB.store;
    const has = task.actualMinutes !== null && task.actualMinutes !== undefined;
    const diff = has ? task.actualMinutes - task.minutes : 0;
    let diffText = '预计 ' + U.minutesText(task.minutes);
    let diffClass = '';
    if (has) {
      if (diff === 0) {
        diffText = '与预计持平';
        diffClass = 'equal';
      } else if (diff > 0) {
        diffText = '比预计多 ' + U.minutesText(diff);
        diffClass = 'over';
      } else {
        diffText = '比预计少 ' + U.minutesText(-diff);
        diffClass = 'under';
      }
    }
    const input = el('input', {
      class: 'input actual-input',
      type: 'number', min: 0, max: 6000, step: 5,
      value: has ? task.actualMinutes : '',
      placeholder: '实际分钟',
      title: '完成后填写实际用时'
    });
    input.addEventListener('click', function (e) { e.stopPropagation(); });
    input.addEventListener('change', function () {
      const v = String(input.value == null ? '' : input.value).trim();
      s.updateTask(task.id, { actualMinutes: v === '' ? null : Number(v) });
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    });
    const tracked = s.focusMinutesForTask ? s.focusMinutesForTask(task.id) : 0;
    return el('div', { class: 'actual-row' }, [
      el('span', { class: 'actual-label' }, '实际用时'),
      input,
      el('span', { class: 'actual-unit' }, '分'),
      el('span', { class: 'actual-diff ' + diffClass }, diffText),
      (!has && tracked >= 1) ? el('button', {
        class: 'btn small ghost actual-fill',
        title: '用关联番茄钟的累计专注时长填入',
        onclick: function (e) {
          e.stopPropagation();
          s.updateTask(task.id, { actualMinutes: tracked });
        }
      }, '按计时填 ' + U.minutesText(tracked)) : null
    ]);
  }

  function rowMenu(anchor, task) {
    const s = WB.store;
    const today = U.todayISO();
    /* 「往后挪一天」从这条例**现在排在哪天**算，不是从今天算：
       12 月 3 日的任务点这个，应该变成 12 月 4 日，而不是"今天+1"。 */
    const base = task.date || today;
    const next = U.addDays(base, 1);
    const nextIsTomorrow = next === U.addDays(today, 1);
    const items = [
      menuItem('编辑', function () { closePop(); taskEditor(task); }),
      menuItem(task.date ? '移回未排期（清除日期）' : '排到今天', function () {
        closePop();
        s.scheduleTask(task.id, task.date ? null : today);
        toast(task.date ? '已移回未排期' : '已排到今天');
      }),
      menuItem(nextIsTomorrow ? '排到明天' : '往后挪一天（' + U.fmtDateShort(next) + ' ' + U.weekdayName(next) + '）', function () {
        closePop();
        s.scheduleTask(task.id, next);
        toast('已排到 ' + U.fmtDateShort(next) + '（' + U.weekdayName(next) + '）');
      }),
      el('div', { class: 'menu-sep' }),
      menuItem('删除', function () { removeTaskWithConfirm(task, closePop); }, 'danger')
    ];
    let pop = null;
    function closePop() { if (pop) pop.close(); }
    pop = popover(anchor, items);
    return pop;
  }

  function removeTaskWithConfirm(task, done) {
    confirmDialog('删除任务「' + task.title + '」？', { okText: '删除' }).then(function (ok) {
      if (!ok) return;
      WB.store.removeTask(task.id);
      if (done) done();
      toast('已删除');
    });
  }

  function menuItem(label, onClick, cls) {
    return el('button', { class: 'menu-item' + (cls ? ' ' + cls : ''), onclick: onClick }, label);
  }

  /* ---------- 表单小件 ---------- */
  function formRow(label, child, hint) {
    const row = el('div', { class: 'form-row' }, [
      el('span', { class: 'label' }, label),
      child
    ]);
    if (hint) row.appendChild(el('span', { class: 'hint' }, hint));
    return row;
  }

  function selectEl(options, value, onchange) {
    const sel = el('select', { class: 'select', onchange: onchange });
    options.forEach(function (o) {
      sel.appendChild(el('option', { value: o.value, selected: String(o.value) === String(value) }, o.label));
    });
    return sel;
  }

  /* ---------- 任务编辑器 ---------- */
  function taskEditor(task, preset) {
    preset = preset || {};
    const s = WB.store;
    const st = s.get();
    const isNew = !task;
    const domains = st.settings.domains;
    const t = task ? Object.assign({}, task) : {
      title: '',
      domainId: preset.domainId || (domains[0] && domains[0].id) || 'chore',
      categoryId: preset.categoryId || null,
      stageId: preset.stageId || null,
      date: preset.date !== undefined ? preset.date : null,
      energy: 3,
      minutes: 30,
      block: 'any',
      quadrant: 'q3',
      status: 'todo',
      note: ''
    };

    const title = el('input', { class: 'input', type: 'text', value: t.title, placeholder: '任务名称' });
    const domain = selectEl(domains.map(function (d) { return { value: d.id, label: d.name }; }), t.domainId);
    const category = el('select', { class: 'select' });
    function fillCategories(lineId, selected) {
      const opts = [{ value: '', label: '（不分子类）' }].concat(
        WB.store.categoriesForLine(lineId).map(function (c) { return { value: c.id, label: c.name }; })
      );
      category.replaceChildren.apply(category, opts.map(function (o) {
        return el('option', { value: o.value, selected: String(o.value) === String(selected || '') }, o.label);
      }));
    }
    const stage = el('select', { class: 'select' });
    function fillStages(lineId, selected) {
      const opts = [{ value: '', label: '（不关联阶段）' }].concat(
        st.stages.filter(function (x) { return x.domainId === lineId; }).map(function (x) {
          return { value: x.id, label: x.title + '（' + x.start + ' ~ ' + x.end + '）' };
        })
      );
      stage.replaceChildren.apply(stage, opts.map(function (o) {
        return el('option', { value: o.value, selected: String(o.value) === String(selected || '') }, o.label);
      }));
    }
    fillCategories(t.domainId, t.categoryId || '');
    fillStages(t.domainId, t.stageId || '');
    domain.addEventListener('change', function () {
      fillCategories(domain.value, '');
      fillStages(domain.value, '');
    });
    const date = el('input', { class: 'input', type: 'date', value: t.date || '' });
    const energy = selectEl(WB.data.ENERGY.map(function (e) {
      return { value: e.v, label: e.v + ' · ' + e.label };
    }), t.energy);
    const minutes = el('input', { class: 'input', type: 'number', min: 0, step: 5, value: t.minutes });
    const actualMinutes = el('input', {
      class: 'input', type: 'number', min: 0, max: 6000, step: 5,
      value: (t.actualMinutes === null || t.actualMinutes === undefined) ? '' : t.actualMinutes,
      placeholder: '完成后再填'
    });
    const block = selectEl(WB.data.BLOCKS.map(function (b) { return { value: b.id, label: b.name }; }), t.block);
    const quadrant = selectEl(WB.data.QUADRANTS.map(function (q) { return { value: q.id, label: q.name }; }), t.quadrant);
    const status = selectEl(WB.data.STATUS.map(function (x) { return { value: x.id, label: x.name }; }), t.status);
    const note = el('textarea', { class: 'textarea', rows: 2, placeholder: '备注（可选）' }, t.note || '');

    const body = el('div', { class: 'form-grid' }, [
      formRow('任务', title),
      formRow('主线', domain),
      formRow('子分类', category, '主线下面再分一层（如学业里的科目）；在清单右上「管理子分类」维护'),
      formRow('阶段', stage, '阶段在「长期」页维护；可留空'),
      formRow('日期', date, '留空 = 未排期（会出现在清单里）'),
      formRow('精力', energy, '1 随手 → 5 全开'),
      formRow('时长', minutes, '分钟；预估建议 ×1.5'),
      formRow('实际用时', actualMinutes, '完成后填实际分钟；会拿来和预计时长比较（可留空）'),
      formRow('时段', block),
      formRow('四象限', quadrant),
      formRow('状态', status),
      formRow('备注', note)
    ]);

    let m = null;
    const actions = [
      el('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '取消')
    ];
    if (!isNew) {
      actions.push(el('button', {
        class: 'btn danger',
        onclick: function () {
          removeTaskWithConfirm(task, function () { m.close(); });
        }
      }, '删除'));
    }
    actions.push(el('button', {
      class: 'btn primary',
      onclick: function () {
        const patch = {
          title: title.value,
          domainId: domain.value,
          categoryId: category.value || null,
          stageId: stage.value || null,
          date: date.value || null,
          energy: Number(energy.value),
          minutes: Number(minutes.value) || 0,
          actualMinutes: String(actualMinutes.value || '').trim() === '' ? null : Number(actualMinutes.value),
          block: block.value,
          quadrant: quadrant.value,
          status: status.value,
          note: note.value
        };
        if (!String(patch.title).trim()) { title.focus(); return; }
        if (isNew) s.addTask(patch);
        else s.updateTask(task.id, patch);
        m.close();
        toast(isNew ? '已添加' : '已保存');
      }
    }, isNew ? '添加' : '保存'));

    m = modal({ title: isNew ? '新建任务' : '编辑任务', body: body, actions: actions });
    return m;
  }

  /* ---------- 阶段编辑器（阶段挂在某条主线下） ---------- */
  function stageEditor(stage, preset) {
    preset = preset || {};
    const s = WB.store;
    const st = s.get();
    const isNew = !stage;
    const cur = U.monthKey(U.todayISO());
    const firstLine = (st.settings.domains[0] && st.settings.domains[0].id) || 'chore';
    const x = stage ? Object.assign({}, stage) : {
      title: '',
      domainId: preset.domainId || firstLine,
      start: cur,
      end: U.monthAdd(cur, 2),
      goal: '', output: '', notDo: '', certainty: 'confirmed'
    };
    const title = el('input', { class: 'input', type: 'text', value: x.title, placeholder: '阶段名称，例如「德语 A1」' });
    const domain = selectEl(st.settings.domains.map(function (d) { return { value: d.id, label: d.name }; }), x.domainId);
    const start = el('input', { class: 'input', type: 'month', value: x.start || cur });
    const end = el('input', { class: 'input', type: 'month', value: x.end || cur });
    const certainty = selectEl([
      { value: 'confirmed', label: '确定' },
      { value: 'planned', label: '计划中（灰色显示）' },
      { value: 'possible', label: '可能（灰色显示）' }
    ], x.certainty || 'confirmed');
    const goal = el('textarea', { class: 'textarea', rows: 2, placeholder: '主线目标' }, x.goal || '');
    const output = el('input', { class: 'input', type: 'text', value: x.output || '', placeholder: '产出（可选）' });
    const notDo = el('textarea', { class: 'textarea', rows: 2, placeholder: '这一阶段不做的事（可选）' }, x.notDo || '');

    const body = el('div', { class: 'form-grid' }, [
      formRow('名称', title),
      formRow('主线', domain, '阶段属于一条主线；主线在长期页每行一条'),
      formRow('开始月', start),
      formRow('结束月', end),
      formRow('确定性', certainty, '计划中/可能是尚未确定的阶段，在长期页和阶段清单里灰色显示'),
      formRow('目标', goal),
      formRow('产出', output),
      formRow('不做', notDo)
    ]);

    let m = null;
    const actions = [el('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '取消')];
    if (!isNew) {
      actions.push(el('button', {
        class: 'btn danger',
        onclick: function () {
          confirmDialog('删除阶段「' + stage.title + '」？关联任务会解除关联，但不会被删除。', { okText: '删除' }).then(function (ok) {
            if (!ok) return;
            s.removeStage(stage.id);
            m.close();
            toast('阶段已删除');
          });
        }
      }, '删除'));
    }
    actions.push(el('button', {
      class: 'btn primary',
      onclick: function () {
        const patch = {
          title: title.value,
          domainId: domain.value,
          start: start.value || cur,
          end: end.value || start.value || cur,
          certainty: certainty.value,
          goal: goal.value,
          output: output.value,
          notDo: notDo.value
        };
        if (!String(patch.title).trim()) { title.focus(); return; }
        if (isNew) s.addStage(patch);
        else s.updateStage(stage.id, patch);
        m.close();
        toast(isNew ? '已添加阶段' : '已保存');
      }
    }, isNew ? '添加' : '保存'));

    m = modal({ title: isNew ? '新建阶段' : '编辑阶段', body: body, actions: actions, wide: true });
    return m;
  }

  /* ---------- 阶段详情：阶段下的任务 ---------- */
  function stageCertaintyText(st) {
    if (st && st.certainty === 'planned') return '计划中';
    if (st && st.certainty === 'possible') return '可能';
    return '';
  }

  function stageDetail(stage) {
    const s = WB.store;
    const body = el('div', { class: 'stage-detail' });
    let off = null;
    let m = null;

    function renderBody() {
      const st = s.get();
      const now = st.stages.find(function (x) { return x.id === stage.id; });
      if (!now) {
        body.replaceChildren(el('div', { class: 'muted' }, '这个阶段已经被删除了。'));
        return;
      }
      const stats = s.stageStats(now.id);
      const tasks = s.tasksForStage(now.id);
      const undone = tasks.filter(function (t) { return t.status !== 'done'; });
      const done = tasks.filter(function (t) { return t.status === 'done'; });
      const taskNodes = [];
      undone.forEach(function (t) { taskNodes.push(taskRow(t, { showDate: true, stageLink: false })); });
      if (done.length) {
        taskNodes.push(el('div', { class: 'done-divider' }, '已完成 ' + done.length + ' 项'));
        done.forEach(function (t) { taskNodes.push(taskRow(t, { showDate: true, stageLink: false })); });
      }
      const certText = stageCertaintyText(now);
      body.replaceChildren(
        el('div', { class: 'stage-detail-head' }, [
          chip(now.domainId),
          el('span', { class: 'stage-detail-range' }, U.monthLabel(now.start) + ' – ' + U.monthLabel(now.end)),
          certText ? el('span', { class: 'stage-certainty-tag ' + now.certainty }, certText) : null,
          el('span', { class: 'stage-detail-goal' }, now.goal || '（还没写目标）')
        ]),
        el('div', { class: 'stage-detail-stats' }, [
          el('span', { class: 'stat-chip' }, ['任务', el('b', {}, stats.done + ' / ' + stats.total)]),
          el('span', { class: 'stat-chip' }, ['时长', el('b', {}, U.minutesText(stats.doneMinutes) + ' / ' + U.minutesText(stats.minutes))]),
          progress(stats.done, Math.max(1, stats.total), 'ok')
        ]),
        el('div', { class: 'stage-detail-list' }, tasks.length
          ? taskNodes
          : [emptyState('这个阶段还没有任务。')]),
        el('div', { class: 'stage-detail-add' }, [
          el('button', {
            class: 'btn small primary',
            onclick: function () {
              taskEditor(null, { domainId: now.domainId, stageId: now.id, date: U.todayISO() });
            }
          }, '＋ 给这个阶段加任务'),
          el('button', {
            class: 'btn small ghost',
            onclick: function () { stageEditor(now); }
          }, '编辑阶段信息')
        ])
      );
    }
    renderBody();
    off = s.subscribe(renderBody);
    m = modal({
      title: '阶段 · ' + stage.title,
      body: body,
      wide: true,
      actions: [el('button', { class: 'btn primary', onclick: function () { m.close(); } }, '完成')],
      onClose: function () { if (off) off(); }
    });
    return m;
  }

  /* ---------- 主线编辑器 ---------- */
  function lineEditor(line) {
    const s = WB.store;
    const isNew = !line;
    const name = el('input', {
      class: 'input', type: 'text', value: line ? line.name : '',
      placeholder: '主线名称，例如「德语」「AI 学习」「求职」'
    });
    const color = el('input', { class: 'color-input', type: 'color', value: line ? line.color : '#7c9e8a' });
    const body = el('div', { class: 'form-grid' }, [
      formRow('名称', name),
      formRow('颜色', color, '用于主线的色条、标签和清单分组'),
      formRow('提示', el('div', { class: 'muted' }, '主线是一条长期轨道（如德语）；阶段是它下面的一段时间（如德语 A1：两个月）。'))
    ]);

    let m = null;
    const actions = [el('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '取消')];
    if (!isNew) {
      const usage = s.domainUsage(line.id);
      const fallback = s.get().settings.domains.filter(function (d) { return d.id !== line.id; })[0];
      actions.push(el('button', {
        class: 'btn danger',
        onclick: function () {
          const extra = usage
            ? '这条主线下的 ' + usage + ' 个任务会移到「' + (fallback ? fallback.name : '其他主线') + '」，'
            : '';
          confirmDialog('删除主线「' + line.name + '」？' + extra + '它的阶段和子分类会一起删除。', { okText: '删除' }).then(function (ok) {
            if (!ok) return;
            const res = s.deleteLine(line.id);
            if (!res.ok) {
              toast(res.reason === 'last' ? '至少保留一条主线' : '删除失败');
              return;
            }
            m.close();
            toast('主线已删除');
          });
        }
      }, '删除'));
    }
    actions.push(el('button', {
      class: 'btn primary',
      onclick: function () {
        const v = name.value.trim();
        if (!v) { name.focus(); return; }
        if (isNew) s.addDomain(v, color.value);
        else s.updateDomain(line.id, { name: v, color: color.value });
        m.close();
        toast(isNew ? '已添加主线' : '已保存');
      }
    }, isNew ? '添加' : '保存'));

    m = modal({ title: isNew ? '新建主线' : '编辑主线', body: body, actions: actions });
    return m;
  }

  /* ---------- 习惯 ---------- */
  function habitCell(habit, date) {
    const s = WB.store;
    const disp = s.habitDisplay(date, habit.id);
    const map = { done: '✓', pending: '…', protected: '保', failed: '✕', empty: '·' };
    return el('button', {
      class: 'habit-cell ' + disp.kind,
      title: U.fmtDate(date) + ' · ' + habit.name + ' · ' + disp.label,
      dataset: { habit: habit.id, date: date },
      onclick: function (e) { habitMenu(e.currentTarget, habit, date); }
    }, map[disp.kind] || '·');
  }

  function habitMenu(anchor, habit, date) {
    const s = WB.store;
    const disp = s.habitDisplay(date, habit.id);
    const week = s.habitWeekSummary(date, habit.id);
    let pop = null;
    function set(value) {
      s.setHabit(date, habit.id, value);
      if (pop) pop.close();
    }
    const content = [
      el('div', { class: 'menu-head' }, U.fmtDate(date) + ' · ' + habit.name),
      el('div', { class: 'menu-head', style: { paddingTop: '0' } },
        '当前：' + disp.label + '　本周保护 ' + week.protected + '/5'),
      el('button', { class: 'menu-item', onclick: function () { set('done'); } }, '✓ 完成'),
      el('button', { class: 'menu-item', onclick: function () { set('pending'); } }, '… 尚未完成'),
      el('button', { class: 'menu-item', onclick: function () { set('missed'); } }, '✕ 没有完成'),
      el('div', { class: 'menu-sep' }),
      el('button', { class: 'menu-item', onclick: function () { set(null); } }, '清除记录')
    ];
    pop = popover(anchor, content);
    return pop;
  }

  function habitLegend() {
    return el('div', { class: 'habit-legend' }, [
      el('span', { class: 'legend-item' }, [el('i', { class: 'legend-swatch done' }), '完成']),
      el('span', { class: 'legend-item' }, [el('i', { class: 'legend-swatch pending' }), '尚未完成']),
      el('span', { class: 'legend-item' }, [el('i', { class: 'legend-swatch protected' }), '保护（每周前 5 次「没有完成」自动算）']),
      el('span', { class: 'legend-item' }, [el('i', { class: 'legend-swatch failed' }), '失败（第 6 次起）']),
      el('span', { class: 'legend-item' }, '点击格子记录')
    ]);
  }

  /* ---------- 批注（任务 / 循环任务下方） ---------- */
  function noteEditor(value, onSave) {
    const ta = el('textarea', {
      class: 'textarea note-input', rows: 2,
      placeholder: '写批注…（Ctrl+Enter 保存，Esc 取消）'
    }, value || '');
    const wrap = el('div', { class: 'note-editor' }, [
      ta,
      el('div', { class: 'note-actions' }, [
        el('button', {
          class: 'btn small primary',
          onclick: function () { onSave(ta.value.trim()); }
        }, '保存'),
        el('button', {
          class: 'btn small ghost',
          onclick: function () { if (WB.app && WB.app.render) WB.app.render(); }
        }, '取消')
      ])
    ]);
    ta.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        onSave(ta.value.trim());
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (WB.app && WB.app.render) WB.app.render();
      }
    });
    setTimeout(function () {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }, 30);
    return wrap;
  }

  function noteBlock(note, onSave) {
    const text = String(note || '').trim();
    if (text) {
      return el('div', {
        class: 'task-note',
        title: text + '\n（点击编辑批注）',
        onclick: function () {
          const editor = noteEditor(text, onSave);
          if (this.parentNode) this.parentNode.replaceChild(editor, this);
        }
      }, text);
    }
    return el('button', {
      class: 'note-add',
      onclick: function () {
        const editor = noteEditor('', onSave);
        if (this.parentNode) this.parentNode.replaceChild(editor, this);
      }
    }, '＋ 批注');
  }

  /* ---------- 循环任务（每日 / 每周） ---------- */
  function routineRow(routine, dateISO, opts) {
    opts = opts || {};
    const s = WB.store;
    const isWeek = routine.every === 'week';
    const target = s.routineTarget(routine);
    const count = s.routineCount(routine.id, dateISO);
    const done = count >= target;
    const dailyWeek = isWeek ? 0 : s.dailyRoutineWeekCount(routine.id, dateISO);

    const left = isWeek
      ? el('button', {
        class: 'routine-bump' + (done ? ' done' : ''),
        title: done ? '本周已达成' : '记一次（本周 ' + count + '/' + target + '）',
        onclick: function (e) {
          e.stopPropagation();
          if (done) return;
          s.bumpRoutine(routine.id, dateISO);
        }
      }, done ? '✓' : '+1')
      : el('button', {
        class: 'check',
        title: count > 0 ? '取消今天' : '今天完成',
        onclick: function (e) {
          e.stopPropagation();
          s.setRoutineCount(routine.id, dateISO, count > 0 ? 0 : 1);
        }
      }, count > 0 ? '✓' : '');

    const progress = isWeek
      ? '本周 ' + count + '/' + target + (done ? ' · 已达成' : ' · 剩 ' + (target - count) + ' 次')
      : (count > 0 ? '今天已完成' : '今天未完成') + ' · 本周 ' + dailyWeek + '/7 天';

    return el('div', { class: 'routine-row' + (done ? ' done' : '') }, [
      left,
      el('div', { class: 'task-main' }, [
        el('div', {
          class: 'routine-title',
          title: '点击编辑循环任务',
          onclick: function () { routineEditor(routine); }
        }, routine.title),
        el('div', { class: 'task-meta' }, [
          chip(routine.domainId),
          energyDots(routine.energy),
          el('span', { class: 'meta-item' }, '⏱ ' + U.minutesText(routine.minutes)),
          el('span', { class: 'meta-item' }, isWeek ? '每周 ' + target + ' 次' : '每天')
        ]),
        noteBlock(routine.note, function (v) {
          WB.store.updateRoutine(routine.id, { note: v });
        })
      ]),
      el('div', { class: 'routine-side' }, [
        el('span', { class: 'routine-progress' }, progress),
        isWeek && count > 0 ? el('button', {
          class: 'btn small ghost',
          title: '减一次',
          onclick: function (e) { e.stopPropagation(); s.setRoutineCount(routine.id, dateISO, count - 1); }
        }, '−') : null
      ])
    ]);
  }

  function routineEditor(routine) {
    const s = WB.store;
    const st = s.get();
    const isNew = !routine;
    const x = routine ? Object.assign({}, routine) : {
      title: '', domainId: (st.settings.domains[0] && st.settings.domains[0].id) || 'chore',
      every: 'day', times: 1, energy: 2, minutes: 10, block: 'any', quadrant: 'q3', note: ''
    };

    const title = el('input', { class: 'input', type: 'text', value: x.title, placeholder: '例如：Nicos Weg A1（每天一课）' });
    const domain = selectEl(st.settings.domains.map(function (d) { return { value: d.id, label: d.name }; }), x.domainId);
    const every = selectEl([
      { value: 'day', label: '每天（每天 1 次）' },
      { value: 'week', label: '每周（每周 N 次）' }
    ], x.every);
    const times = el('input', { class: 'input', type: 'number', min: 1, max: 30, step: 1, value: x.times || 1 });
    const energy = selectEl(WB.data.ENERGY.map(function (e) { return { value: e.v, label: e.v + ' · ' + e.label }; }), x.energy);
    const minutes = el('input', { class: 'input', type: 'number', min: 0, step: 5, value: x.minutes });
    const block = selectEl(WB.data.BLOCKS.map(function (b) { return { value: b.id, label: b.name }; }), x.block);
    const note = el('textarea', { class: 'textarea', rows: 2, placeholder: '细节 / 做法（可选）' }, x.note || '');

    function syncEvery() {
      if (every.value === 'day') { times.value = 1; times.disabled = true; }
      else { times.disabled = false; if (Number(times.value) < 2) times.value = 3; }
    }
    every.addEventListener('change', syncEvery);
    syncEvery();

    const body = el('div', { class: 'form-grid' }, [
      formRow('名称', title),
      formRow('主线', domain),
      formRow('周期', every),
      formRow('次数', times, '每周任务填「每周要做几次」，例如精听 3 次'),
      formRow('精力', energy),
      formRow('时长', minutes, '每次预计分钟'),
      formRow('时段', block),
      formRow('批注', note)
    ]);

    let m = null;
    const actions = [el('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '取消')];
    if (!isNew) {
      actions.push(el('button', {
        class: 'btn danger',
        onclick: function () {
          confirmDialog('删除循环任务「' + routine.title + '」？它的打卡记录会一起删除。', { okText: '删除' }).then(function (ok) {
            if (!ok) return;
            s.removeRoutine(routine.id);
            m.close();
            toast('已删除');
          });
        }
      }, '删除'));
    }
    actions.push(el('button', {
      class: 'btn primary',
      onclick: function () {
        const patch = {
          title: title.value,
          domainId: domain.value,
          every: every.value,
          times: Number(times.value) || 1,
          energy: Number(energy.value),
          minutes: Number(minutes.value) || 0,
          block: block.value,
          note: note.value
        };
        if (!String(patch.title).trim()) { title.focus(); return; }
        if (isNew) s.addRoutine(patch);
        else s.updateRoutine(routine.id, patch);
        m.close();
        toast(isNew ? '已添加循环任务' : '已保存');
      }
    }, isNew ? '添加' : '保存'));

    m = modal({ title: isNew ? '新建循环任务' : '编辑循环任务', body: body, actions: actions });
    return m;
  }

  /* ---------- 子分类管理 ---------- */
  function categoryManager() {
    const s = WB.store;
    const body = el('div', { class: 'cat-manager' });
    let m = null;

    function refresh() {
      const state = s.get();
      const blocks = state.settings.domains.map(function (line) {
        const cats = s.categoriesForLine(line.id);
        const rows = cats.map(function (cat) {
          const input = el('input', {
            class: 'input', type: 'text', value: cat.name,
            onchange: function () {
              const v = input.value.trim();
              if (!v) { input.value = cat.name; return; }
              s.updateCategory(cat.id, { name: v });
            }
          });
          return el('div', { class: 'cat-row' }, [
            input,
            el('button', {
              class: 'btn small danger',
              onclick: function () { s.removeCategory(cat.id); refresh(); }
            }, '删除')
          ]);
        });
        const addInput = el('input', { class: 'input', type: 'text', placeholder: '＋ 添加「' + line.name + '」的子分类' });
        const addBtn = el('button', {
          class: 'btn small primary',
          onclick: function () {
            const v = addInput.value.trim();
            if (!v) { addInput.focus(); return; }
            s.addCategory(line.id, v);
            refresh();
          }
        }, '添加');
        return el('div', { class: 'cat-line' }, [
          el('div', { class: 'cat-line-head' }, [
            chip(line.id),
            el('span', { class: 'muted' }, cats.length ? cats.length + ' 个子分类' : '还没有子分类')
          ]),
          rows.length ? el('div', { class: 'cat-list' }, rows) : null,
          el('div', { class: 'cat-row' }, [addInput, addBtn])
        ]);
      });
      body.replaceChildren.apply(body, blocks);
    }
    refresh();

    m = modal({
      title: '管理子分类',
      body: body,
      wide: true,
      actions: [el('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '完成')]
    });
    return m;
  }

  /* ---------- 习惯管理 ---------- */
  function habitManager() {
    const s = WB.store;
    const body = el('div', { class: 'cat-manager' });
    let m = null;

    function refresh() {
      const state = s.get();
      const rows = state.habits.map(function (h) {
        const input = el('input', {
          class: 'input', type: 'text', value: h.name,
          onchange: function () {
            const v = input.value.trim();
            if (!v) { input.value = h.name; return; }
            s.updateHabit(h.id, { name: v });
          }
        });
        return el('div', { class: 'cat-row' }, [
          input,
          el('button', {
            class: 'btn small danger',
            onclick: function () {
              confirmDialog('删除习惯「' + h.name + '」？它的历史打卡也会一起删除。', { okText: '删除' }).then(function (ok) {
                if (!ok) return;
                s.removeHabit(h.id);
                refresh();
              });
            }
          }, '删除')
        ]);
      });
      const addInput = el('input', { class: 'input', type: 'text', placeholder: '＋ 新习惯，例如「每天 3 杯水」' });
      const addBtn = el('button', {
        class: 'btn small primary',
        onclick: function () {
          const v = addInput.value.trim();
          if (!v) { addInput.focus(); return; }
          s.addHabit(v);
          refresh();
        }
      }, '添加');
      body.replaceChildren.apply(body, rows.concat([el('div', { class: 'cat-row' }, [addInput, addBtn])]));
    }
    refresh();

    m = modal({
      title: '编辑每日习惯',
      body: body,
      actions: [el('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '完成')]
    });
    return m;
  }

  WB.ui = {
    el: el,
    clear: clear,
    chip: chip,
    energyDots: energyDots,
    quadBadge: quadBadge,
    progress: progress,
    panel: panel,
    emptyState: emptyState,
    modal: modal,
    confirmDialog: confirmDialog,
    popover: popover,
    toast: toast,
    taskRow: taskRow,
    taskEditor: taskEditor,
    stageEditor: stageEditor,
    stageDetail: stageDetail,
    lineEditor: lineEditor,
    categoryManager: categoryManager,
    habitManager: habitManager,
    habitCell: habitCell,
    habitMenu: habitMenu,
    habitLegend: habitLegend,
    noteBlock: noteBlock,
    noteEditor: noteEditor,
    routineRow: routineRow,
    routineEditor: routineEditor,
    formRow: formRow,
    selectEl: selectEl,
    menuItem: menuItem
  };
})();
