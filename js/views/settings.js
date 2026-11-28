/* =========================================================
   视图 · 设置
   数据备份 / 目标 / 语录 / 习惯 / 领域 / 关于
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const h = WB.ui.el;
  const views = (WB.views = WB.views || {});

  views.settings = { render: render };

  function render(root) {
    const state = WB.store.get();
    const s = WB.store;

    /* ---------- 数据与备份 ---------- */
    const info = s.storageInfo();
    const saved = s.savedAt();
    const fileInput = h('input', {
      type: 'file', accept: '.json,application/json', style: { display: 'none' },
      onchange: function () {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        U.readFile(file).then(function (text) {
          const res = s.importJSON(text);
          if (res.ok) WB.ui.toast('已导入数据');
          else WB.ui.toast('导入失败：' + res.error);
        }).catch(function () { WB.ui.toast('读取文件失败'); });
        fileInput.value = '';
      }
    });

    const dataCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '数据与备份'),
        h('span', { class: 'card-sub' },
          info.mode === 'file' ? '数据存在软件文件夹的 data 里，便携可搬' : '数据只存在这台电脑的浏览器里')
      ]),
      h('div', { class: 'card-body' }, [
        h('dl', { class: 'kv' }, [
          h('dt', {}, '存储方式'),
          h('dd', {}, info.mode === 'file'
            ? '本地文件（桌面版）'
            : (info.mode === 'localStorage' ? 'localStorage（浏览器本地）' : '仅内存（浏览器禁止了本地存储，请及时导出）')),
          info.mode === 'file' ? h('dt', {}, '数据位置') : null,
          info.mode === 'file' ? h('dd', {}, info.path + '（在软件文件夹里，可整个文件夹搬到 D 盘）') : null,
          h('dt', {}, '数据大小'),
          h('dd', {}, (info.bytes / 1024).toFixed(1) + ' KB'),
          h('dt', {}, '上次保存'),
          h('dd', {}, saved ? U.stampText(saved) : '—')
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '导出 JSON 备份'),
            h('div', { class: 'setting-hint' }, '换电脑 / 清缓存前导出一份，随时可以导入回来')
          ]),
          h('button', {
            class: 'btn primary small',
            onclick: function () {
              U.download('工作台备份-' + U.todayISO() + '.json', s.exportJSON());
              WB.ui.toast('已导出备份');
            }
          }, '导出'),
          h('button', { class: 'btn small', onclick: function () { fileInput.click(); } }, '导入'),
          fileInput
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '恢复示例数据'),
            h('div', { class: 'setting-hint' }, '用内置示例覆盖当前数据（会丢掉现在的任务和记录）')
          ]),
          h('button', {
            class: 'btn small danger',
            onclick: function () {
              WB.ui.confirmDialog('恢复示例数据会覆盖当前所有任务、阶段和打卡记录，确定吗？', { okText: '覆盖' }).then(function (ok) {
                if (!ok) return;
                s.resetDemo();
                WB.ui.toast('已恢复示例数据');
              });
            }
          }, '恢复示例')
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '清空所有数据'),
            h('div', { class: 'setting-hint' }, '保留主线 / 习惯 / 语录设置，任务、阶段、打卡全部清空')
          ]),
          h('button', {
            class: 'btn small danger',
            onclick: function () {
              WB.ui.confirmDialog('清空所有任务、阶段和习惯记录？这个操作不可撤销。', { okText: '清空' }).then(function (ok) {
                if (!ok) return;
                s.clearData();
                WB.ui.toast('已清空');
              });
            }
          }, '清空')
        ])
      ])
    ]);

    /* ---------- 外观 ---------- */
    const theme = state.settings.theme === 'dark' ? 'dark' : 'light';
    const sysTz = (function () {
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '系统'; } catch (e) { return '系统'; }
    })();
    const tzOptions = [
      { value: 'auto', label: '跟随系统（' + sysTz + '）' },
      { value: 'Europe/Berlin', label: '德国 · Europe/Berlin' },
      { value: 'Asia/Shanghai', label: '中国 · Asia/Shanghai' },
      { value: 'Europe/London', label: '英国 · Europe/London' },
      { value: 'America/New_York', label: '美东 · America/New_York' },
      { value: 'Asia/Tokyo', label: '日本 · Asia/Tokyo' }
    ];
    const tzSel = WB.ui.selectEl(tzOptions, state.settings.timezone || 'auto', function () {
      s.updateSettings({ timezone: tzSel.value });
    });
    const themeCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { class: 'card-title' }, '外观与时区')]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '主题'),
            h('div', { class: 'setting-hint' }, '默认浅色：奶油底 + 低饱和灰绿；深色也做了柔化，适合晚上')
          ]),
          h('button', {
            class: 'btn small' + (theme === 'light' ? ' primary' : ''),
            onclick: function () { s.updateSettings({ theme: 'light' }); }
          }, '浅色'),
          h('button', {
            class: 'btn small' + (theme === 'dark' ? ' primary' : ''),
            onclick: function () { s.updateSettings({ theme: 'dark' }); }
          }, '深色')
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '时区'),
            h('div', { class: 'setting-hint' }, '影响「今天」的日期边界与晚间提醒；切换后立即生效')
          ]),
          h('span', { class: 'muted', style: { minWidth: '160px', textAlign: 'right' } }, '现在 ' + U.nowText()),
          tzSel
        ])
      ])
    ]);

    /* ---------- 目标 ---------- */
    const budget = h('input', {
      class: 'input', type: 'number', min: 0, step: 1, value: state.settings.weekBudgetHours, style: { width: '100px' },
      onchange: function () { s.updateSettings({ weekBudgetHours: Number(budget.value) || 40 }); WB.ui.toast('已保存'); }
    });
    const focus = h('input', {
      class: 'input', type: 'number', min: 0, step: 0.5, value: state.settings.focusHoursPerDay, style: { width: '100px' },
      onchange: function () { s.updateSettings({ focusHoursPerDay: Number(focus.value) || 3.5 }); WB.ui.toast('已保存'); }
    });
    const goalCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { class: 'card-title' }, '目标')]),
      h('div', { class: 'card-body' }, [
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '每周时间预算（小时）'),
            h('div', { class: 'setting-hint' }, '原表里的「总投入 40h/周」；只用来对照，不做限制')
          ]),
          budget
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '每天深度专注目标（小时）'),
            h('div', { class: 'setting-hint' }, '原表里的「深度专注：每天 3–4 小时」')
          ]),
          focus
        ])
      ])
    ]);

    /* ---------- 循环任务 ---------- */
    const routineRows = state.routines.map(function (r) {
      const d = WB.store.domainById(r.domainId);
      return h('div', { class: 'setting-row' }, [
        h('div', { class: 'grow' }, [
          h('div', { class: 'setting-label' }, r.title),
          h('div', { class: 'setting-hint' },
            d.name + ' · ' + (r.every === 'week' ? '每周 ' + r.times + ' 次' : '每天')
            + ' · 精力 ' + r.energy + ' · ' + U.minutesText(r.minutes))
        ]),
        h('button', { class: 'btn small', onclick: function () { WB.ui.routineEditor(r); } }, '编辑'),
        h('button', {
          class: 'btn small danger',
          onclick: function () {
            WB.ui.confirmDialog('删除循环任务「' + r.title + '」？它的打卡记录会一起删除。', { okText: '删除' }).then(function (ok) {
              if (ok) s.removeRoutine(r.id);
            });
          }
        }, '删除')
      ]);
    });
    const routineCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '循环任务'),
        h('span', { class: 'card-sub' }, '每天固定做 / 每周 N 次的事，比如德语每日主线、每周精听 3 次'),
        h('div', { class: 'card-actions' }, [
          h('button', { class: 'btn small primary', onclick: function () { WB.ui.routineEditor(null); } }, '＋ 添加')
        ])
      ]),
      h('div', { class: 'card-body' }, routineRows.length
        ? routineRows.concat([h('p', { class: 'muted', style: { margin: '10px 0 0' } }, '在「今日」里打卡：每天 1 次的任务点勾，每周 N 次的任务点 +1。')])
        : [WB.ui.emptyState('还没有循环任务。')])
    ]);

    /* ---------- 语录 ---------- */
    const pinnedIdx = state.settings.pinnedQuote;
    const quoteRows = state.quotes.map(function (q, i) {
      const ta = h('textarea', {
        class: 'textarea', rows: 2,
        onchange: function () {
          const list = s.get().quotes.slice();
          list[i] = ta.value;
          s.setQuotes(list);
        }
      }, q);
      const isPinned = pinnedIdx === i;
      return h('div', { class: 'quote-row' }, [
        ta,
        h('button', {
          class: 'btn small' + (isPinned ? ' primary' : ''),
          title: '让这条语录常驻在页面顶部（再点一次取消）',
          onclick: function () { s.updateSettings({ pinnedQuote: isPinned ? -1 : i }); }
        }, isPinned ? '已置顶' : '置顶'),
        h('button', {
          class: 'btn small danger',
          onclick: function () {
            WB.ui.confirmDialog('删除这条语录？', { okText: '删除' }).then(function (ok) {
              if (!ok) return;
              const list = s.get().quotes.filter(function (_, idx) { return idx !== i; });
              if (!s.setQuotes(list)) WB.ui.toast('至少保留一条语录');
            });
          }
        }, '删除')
      ]);
    });
    const quoteCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '语录'),
        h('span', { class: 'card-sub' }, '今日页按星期几轮换；点「置顶」让某一条常驻页面顶部'),
        h('div', { class: 'card-actions' }, [
          h('button', {
            class: 'btn small ghost',
            onclick: function () { s.updateSettings({ pinnedQuote: -1 }); WB.ui.toast('已取消顶部置顶'); }
          }, '都不置顶'),
          h('button', { class: 'btn small', onclick: addQuote }, '＋ 添加')
        ])
      ]),
      h('div', { class: 'card-body' }, quoteRows)
    ]);

    function addQuote() {
      const ta = h('textarea', { class: 'textarea', rows: 3, placeholder: '写一条语录…' });
      let m = null;
      m = WB.ui.modal({
        title: '添加语录',
        body: WB.ui.formRow('内容', ta),
        actions: [
          h('button', { class: 'btn ghost', onclick: function () { m.close(); } }, '取消'),
          h('button', {
            class: 'btn primary',
            onclick: function () {
              const text = ta.value.trim();
              if (!text) { ta.focus(); return; }
              s.setQuotes(s.get().quotes.concat([text]));
              m.close();
              WB.ui.toast('已添加');
            }
          }, '添加')
        ]
      });
    }

    /* ---------- 习惯 ---------- */
    const habitRows = state.habits.map(function (hb) {
      const input = h('input', {
        class: 'input', type: 'text', value: hb.name, style: { flex: '1 1 240px' },
        onchange: function () {
          const name = input.value.trim();
          if (!name) { input.value = hb.name; return; }
          s.updateHabit(hb.id, { name: name });
        }
      });
      return h('div', { class: 'setting-row' }, [
        input,
        h('button', {
          class: 'btn small danger',
          onclick: function () {
            WB.ui.confirmDialog('删除习惯「' + hb.name + '」？它的历史打卡也会一起删除。', { okText: '删除' }).then(function (ok) {
              if (ok) s.removeHabit(hb.id);
            });
          }
        }, '删除')
      ]);
    });
    const newHabit = h('input', { class: 'input', type: 'text', placeholder: '新习惯名称', style: { flex: '1 1 240px' } });
    const habitCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '每日习惯'),
        h('span', { class: 'card-sub' }, state.habits.length + ' 条 · 在「今日 / 本周」里打卡')
      ]),
      h('div', { class: 'card-body' }, habitRows.concat([
        h('div', { class: 'setting-row' }, [
          newHabit,
          h('button', {
            class: 'btn small primary',
            onclick: function () {
              const name = newHabit.value.trim();
              if (!name) { newHabit.focus(); return; }
              s.addHabit(name);
              WB.ui.toast('已添加习惯');
            }
          }, '添加')
        ])
      ]))
    ]);

    /* ---------- 主线 ---------- */
    const domainRows = state.settings.domains.map(function (d) {
      const color = h('input', {
        class: 'color-input', type: 'color', value: d.color,
        onchange: function () { s.updateDomain(d.id, { color: color.value }); }
      });
      const name = h('input', {
        class: 'input', type: 'text', value: d.name, style: { flex: '1 1 220px' },
        onchange: function () {
          const v = name.value.trim();
          if (!v) { name.value = d.name; return; }
          s.updateDomain(d.id, { name: v });
        }
      });
      const used = s.domainUsage(d.id);
      return h('div', { class: 'setting-row' }, [
        color, name,
        h('span', { class: 'setting-hint', style: { minWidth: '64px', textAlign: 'right' } }, used + ' 项任务'),
        h('button', {
          class: 'btn small danger',
          onclick: function () {
            const usage = s.domainUsage(d.id);
            WB.ui.confirmDialog(
              '删除主线「' + d.name + '」？'
              + (usage ? '这条主线下的 ' + usage + ' 个任务会移到另一条主线，' : '')
              + '阶段和子分类会一起删除。',
              { okText: '删除' }
            ).then(function (ok) {
              if (!ok) return;
              const res = s.deleteLine(d.id);
              if (!res.ok) {
                WB.ui.toast(res.reason === 'last' ? '至少保留一条主线' : '删除失败');
                return;
              }
              WB.ui.toast('主线已删除');
            });
          }
        }, '删除')
      ]);
    });
    const newDomainName = h('input', { class: 'input', type: 'text', placeholder: '新主线名称', style: { flex: '1 1 220px' } });
    const newDomainColor = h('input', { class: 'color-input', type: 'color', value: '#2f6feb' });
    const domainCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '主线'),
        h('span', { class: 'card-sub' }, '长期页每行一条主线，阶段挂在主线下；清单也按主线分组'),
        h('div', { class: 'card-actions' }, [
          h('button', {
            class: 'btn small ghost',
            onclick: function () { WB.ui.categoryManager(); }
          }, '管理子分类')
        ])
      ]),
      h('div', { class: 'card-body' }, domainRows.concat([
        h('div', { class: 'setting-row' }, [
          newDomainColor, newDomainName,
          h('button', {
            class: 'btn small primary',
            onclick: function () {
              const name = newDomainName.value.trim();
              if (!name) { newDomainName.focus(); return; }
              s.addDomain(name, newDomainColor.value);
              WB.ui.toast('已添加主线');
            }
          }, '添加')
        ])
      ]))
    ]);

    /* ---------- 关于 ---------- */
    const aboutCard = h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [h('h2', { class: 'card-title' }, '关于这个工作台')]),
      h('div', { class: 'card-body' }, [
        h('dl', { class: 'kv' }, [
          h('dt', {}, '形态'),
          h('dd', {}, s.isFileMode && s.isFileMode()
            ? '本地桌面版（Node 小服务 + Edge 应用窗口），数据存本地文件'
            : '纯本地网页（HTML + JS），双击 index.html 即可打开，不联网'),
          h('dt', {}, '数据版本'),
          h('dd', {}, 'schema v' + state.version + '（键名 ' + 'life-workbench-state-v1' + '）'),
          h('dt', {}, '现在能做什么'),
          h('dd', {}, '捕获任务（可写批注、标子分类）→ 排进某天/未排期 → 今日执行勾完成 + 番茄钟计时 → 本周预算/习惯/循环任务/本周审计（含本周计划）→ 月历 → 统计回看；长期按「主线 + 阶段 + 阶段任务」搭骨架'),
          h('dt', {}, '下一步可以加'),
          h('dd', {}, '重复提醒、复习调度、手机 PWA / 桌面壳、本地数据文件化——数据层已独立，加功能不用重写')
        ])
      ])
    ]);

    const mailCard = buildMailSettingsCard();
    root.replaceChildren(dataCard, themeCard, mailCard, goalCard, routineCard, quoteCard, habitCard, domainCard, aboutCard);
  }

  /* ---------- 邮箱与 AI ---------- */
  function buildMailSettingsCard() {
    const h = WB.ui.el;
    const I = WB.integrations;
    const cfg = I && I.get ? I.get() : null;
    const isDesktop = WB.store.isFileMode && WB.store.isFileMode();

    if (!isDesktop) {
      return h('section', { class: 'card' }, [
        h('div', { class: 'card-head' }, [h('h2', { class: 'card-title' }, '邮箱与 AI')]),
        h('div', { class: 'card-body' }, [
          h('div', { class: 'muted' }, '邮箱摘要是桌面版功能：请从桌面图标打开工作台（本地文件模式），网页版没有本地服务。')
        ])
      ]);
    }
    if (!cfg) {
      return h('section', { class: 'card' }, [
        h('div', { class: 'card-head' }, [h('h2', { class: 'card-title' }, '邮箱与 AI')]),
        h('div', { class: 'card-body' }, [h('div', { class: 'muted' }, '配置加载失败：' + ((cfg && cfg.error) || '未知错误'))])
      ]);
    }

    const ai = cfg.ai || {};
    const mail = cfg.mail || {};
    const accountInput = h('input', { class: 'input', type: 'text', value: mail.account || '', placeholder: 'name@outlook.com' });
    const daysInput = h('input', { class: 'input num', type: 'number', min: 1, max: 30, value: mail.days || 2 });
    const maxInput = h('input', { class: 'input num', type: 'number', min: 1, max: 50, value: mail.maxMessages || 20 });
    const onlyUnread = h('input', { type: 'checkbox', checked: !!mail.onlyUnread });
    const skipSeen = h('input', { type: 'checkbox', checked: !!mail.skipSeen });
    const autoPopup = h('input', { type: 'checkbox', checked: !!cfg.autoPopup });
    const autoSummarize = h('input', { type: 'checkbox', checked: !!cfg.autoSummarize });
    const baseInput = h('input', { class: 'input', type: 'text', value: ai.baseUrl || 'https://api.deepseek.com', placeholder: 'https://api.deepseek.com' });
    const modelInput = h('input', { class: 'input', type: 'text', value: ai.model || 'deepseek-flash', placeholder: 'deepseek-flash' });
    const keyInput = h('input', {
      class: 'input', type: 'password', value: '',
      placeholder: ai.hasKey ? '已保存，留空表示不修改' : '填写 DeepSeek API Key（只存本机）'
    });

    function saveAll() {
      if (I.save) {
        return I.save({
          ai: { baseUrl: baseInput.value, model: modelInput.value, apiKey: keyInput.value },
          mail: {
            account: accountInput.value,
            days: Number(daysInput.value) || 2,
            maxMessages: Number(maxInput.value) || 20,
            onlyUnread: onlyUnread.checked,
            skipSeen: skipSeen.checked
          },
          autoPopup: autoPopup.checked,
          autoSummarize: autoSummarize.checked
        }).then(function () {
          keyInput.value = '';
          WB.ui.toast('邮箱与 AI 配置已保存');
          WB.app.render();
        }).catch(function (e) { WB.ui.toast('保存失败：' + (e.message || e)); });
      }
      return null;
    }

    const help = h('div', { class: 'setting-hint' },
      '邮箱走本机 Outlook 桌面版（只读），不需要密码或 Azure 授权；AI 只收到选中的邮件正文。API Key 存在 data/integrations.json，换设备时连同数据文件夹一起拷走。');

    return h('section', { class: 'card' }, [
      h('div', { class: 'card-head' }, [
        h('h2', { class: 'card-title' }, '邮箱与 AI'),
        h('span', { class: 'card-sub' }, ai.hasKey ? 'API Key 已设置' : 'API Key 未设置')
      ]),
      h('div', { class: 'card-body' }, [
        help,
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, 'Outlook 邮箱'),
            h('div', { class: 'setting-hint' }, '你的 Outlook.com 地址；Outlook 桌面版里要已登录这个账号（会同步学校邮件）')
          ]),
          accountInput
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '摘要范围'),
            h('div', { class: 'setting-hint' }, '往前读几天、每次最多几封；「跳过已总结」避免重复把同一封邮件发给 AI')
          ]),
          daysInput,
          h('span', { class: 'muted' }, '天'),
          maxInput,
          h('span', { class: 'muted' }, '封'),
          h('label', { class: 'check-line' }, [onlyUnread, '只看未读']),
          h('label', { class: 'check-line' }, [skipSeen, '跳过已总结'])
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '弹出与自动'),
            h('div', { class: 'setting-hint' }, '打开工作台时弹出上次摘要；「自动生成」每天第一次打开工作台时自动读邮件并调用 AI（每天一次，会消耗 API）')
          ]),
          h('label', { class: 'check-line' }, [autoPopup, '自动弹摘要']),
          h('label', { class: 'check-line' }, [autoSummarize, '打开时自动生成'])
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, 'AI 接口地址'),
            h('div', { class: 'setting-hint' }, 'OpenAI 兼容接口；默认 DeepSeek')
          ]),
          baseInput
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, '模型'),
            h('div', { class: 'setting-hint' }, 'DeepSeek 当前可用：deepseek-flash（4.1 flash）/ deepseek-v4-pro；以后出新模型直接改这里')
          ]),
          modelInput
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [
            h('div', { class: 'setting-label' }, 'API Key'),
            h('div', { class: 'setting-hint' }, '只保存在本机 integrations.json；不会出现在浏览器或日志里')
          ]),
          keyInput
        ]),
        h('div', { class: 'setting-row' }, [
          h('div', { class: 'grow' }, [h('div', { class: 'setting-label' }, '操作')]),
          h('button', { class: 'btn primary', onclick: saveAll }, '保存配置'),
          h('button', {
            class: 'btn small ghost',
            onclick: function () {
              const I2 = WB.integrations;
              if (!I2) return;
              I2.testMail().then(function (r) {
                WB.ui.toast('Outlook 读取成功：' + r.count + ' 封（' + (r.store || '') + '）');
              }).catch(function (e) { WB.ui.toast('Outlook 读取失败：' + (e.message || e)); });
            }
          }, '测试邮箱读取'),
          h('button', {
            class: 'btn small ghost',
            onclick: function () {
              if (!WB.integrations) return;
              WB.integrations.testAI().then(function (r) {
                WB.ui.toast('AI 连接成功：' + r.reply);
              }).catch(function (e) { WB.ui.toast('AI 连接失败：' + (e.message || e)); });
            }
          }, '测试 AI'),
          h('button', {
            class: 'btn small',
            onclick: function () {
              if (!WB.integrations) return;
              WB.integrations.summarize(false).catch(function (e) { WB.ui.toast('生成失败：' + (e.message || e)); });
            }
          }, '立即生成摘要'),
          h('button', {
            class: 'btn small ghost',
            onclick: function () {
              if (!WB.integrations) return;
              WB.ui.confirmDialog('确定清除本机保存的 AI API Key？', { okText: '清除' }).then(function (yes) {
                if (!yes) return;
                WB.integrations.save({ ai: { clearKey: true } }).then(function () {
                  WB.ui.toast('已清除 API Key');
                  WB.app.render();
                }).catch(function (e) { WB.ui.toast('清除失败：' + (e.message || e)); });
              });
            }
          }, '清除 Key')
        ])
      ])
    ]);
  }
})();
