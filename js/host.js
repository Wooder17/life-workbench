/* =========================================================
   我的工作台 · 扩展宿主（host）
   ---------------------------------------------------------
   本体只在这里挂一次钩子，之后再加扩展都不碰本体代码：

     1. index.html     加载 <script src="js/host.js"></script>
     2. js/app.js       renderTabs() 里一行：WB.host.renderNav(current)
     3. css/app.css     左侧栏与扩展页样式
     4. server.mjs      /api/plugins、/api/plugins/start 两个接口

   加一个新扩展 = 放一个文件夹到 plugins/ + 在 plugins.json 加一条。
   扩展自己的数据在 plugins/<id>/data/ 里，和 workbench.json 无关。

   ── 扩展契约（写扩展的人只要满足这三条）─────────────────
   · 本地 HTTP 服务，只监听 127.0.0.1:<port>，提供 GET /api/health → {ok:true}
   · 页面能接受 ?theme=dark|light；被 iframe 嵌进来时自己判断
     (window.self !== window.top)，收掉自己的品牌栏，并且不要发「窗口关闭」信号
   · 数据自己存，不要读写 workbench.json
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});

  const H = {
    list: [],          // 扩展清单（来自 /api/plugins）
    loaded: false,
    error: '',
    MANAGER_ROUTE: 'plugin',
    ROUTE_PREFIX: 'plugin-'
  };

  const attempt = {};   // id -> 上次尝试启动的时间
  const starting = {};  // id -> true

  /* ============ 一、清单与启用状态 ============ */

  H.load = async function () {
    try {
      const res = await fetch('/api/plugins', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      H.list = Array.isArray(data.plugins) ? data.plugins : [];
      H.error = '';
    } catch (e) {
      /* 网页版（直接双击 index.html）没有本地服务，属于正常情况 */
      H.list = [];
      H.error = String((e && e.message) || e);
    }
    H.loaded = true;
    H.install();
    return H.list;
  };

  function pluginSetting(id) {
    const s = WB.store && WB.store.get();
    const all = (s && s.settings && s.settings.plugins) || {};
    return all[id] || {};
  }

  H.isEnabled = function (id) { return pluginSetting(id).enabled === true; };

  H.setEnabled = function (id, on) {
    const s = WB.store.get();
    const all = Object.assign({}, (s.settings && s.settings.plugins) || {});
    all[id] = Object.assign({}, all[id] || {}, { enabled: !!on });
    WB.store.updateSettings({ plugins: all });
    H.install();
  };

  H.byId = function (id) {
    return H.list.find(function (p) { return p.id === id; }) || null;
  };

  H.enabledList = function () {
    return H.list.filter(function (p) { return H.isEnabled(p.id); });
  };

  H.refresh = async function () {
    return H.load();
  };

  H.start = async function (id) {
    try {
      const res = await fetch('/api/plugins/start?id=' + encodeURIComponent(id), { method: 'POST' });
      return (await res.json()) || { ok: false };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  };

  /* ============ 二、路由注册 ============ */
  /* 扩展各占一个路由： #/plugin-<id>
     这样 app.js 的 parseHash 不用认识扩展（它只认 WB.app.ROUTES 里的 id）。 */

  function ensureRoute(id, name, icon) {
    const routes = (WB.app && WB.app.ROUTES) || [];
    let r = routes.find(function (x) { return x.id === id; });
    if (!r) { r = { id: id, name: name, icon: icon }; routes.push(r); }
    else { r.name = name; if (icon) r.icon = icon; }
    return r;
  }

  H.install = function () {
    if (!WB.app || !WB.store) return;
    WB.views = WB.views || {};

    ensureRoute(H.MANAGER_ROUTE, '扩展');
    WB.views[H.MANAGER_ROUTE] = { render: function (root) { renderManager(root); } };

    const routes = WB.app.ROUTES;

    /* 已启用的注册进来 */
    H.enabledList().forEach(function (p) {
      const rid = H.ROUTE_PREFIX + p.id;
      ensureRoute(rid, p.name, p.icon);
      WB.views[rid] = {
        render: function (root) { renderFrame(root, p.id); }
      };
    });

    /* 已停用的收拾掉 */
    for (let i = routes.length - 1; i >= 0; i--) {
      const rid = routes[i].id;
      if (rid.indexOf(H.ROUTE_PREFIX) !== 0) continue;
      const pid = rid.slice(H.ROUTE_PREFIX.length);
      if (!H.isEnabled(pid)) {
        delete WB.views[rid];
        routes.splice(i, 1);
      }
    }
  };

  /* ============ 三、左侧栏 ============ */

  function item(opts) {
    const kids = [];
    if (opts.ico) kids.push(WB.ui.el('span', { class: 'side-ico' }, opts.ico));
    kids.push(WB.ui.el('span', { class: 'side-text' }, opts.label));
    if (opts.count) kids.push(WB.ui.el('span', { class: 'side-count' }, opts.count));
    if (opts.dot) kids.push(WB.ui.el('span', { class: 'side-dot' }));
    return WB.ui.el('button', {
      class: 'side-item' + (opts.active ? ' active' : '') + (opts.more ? ' side-more' : ''),
      title: opts.title || '',
      onclick: opts.onclick
    }, kids);
  }

  function pluginTools(p) {
    return WB.ui.el('div', { class: 'side-sub' }, [
      WB.ui.el('button', {
        class: 'side-tool', title: '刷新这个扩展',
        onclick: function () {
          const f = document.querySelector('iframe.plugin-frame');
          if (f && f.getAttribute('src')) f.src = withTheme(f.getAttribute('src'), currentTheme());
        }
      }, '↻'),
      WB.ui.el('button', {
        class: 'side-tool', title: '重新检测运行状态',
        onclick: function () { H.refresh().then(function () { WB.app.render(); }); }
      }, '⟳'),
      WB.ui.el('button', {
        class: 'side-tool', title: '单独用浏览器打开',
        onclick: function () { if (p.url) window.open(p.url, '_blank', 'noopener'); }
      }, '↗')
    ]);
  }

  H.renderNav = function (current) {
    const nav = document.getElementById('tabs');
    if (!nav) return;

    /* 扩展页要占满内容区（本体自己不关心扩展） */
    const view = document.getElementById('view');
    if (view) {
      const isPluginPage = String(current.route || '').indexOf(H.ROUTE_PREFIX) === 0;
      view.classList.toggle('view-plugin', isPluginPage);
    }

    WB.ui.clear(nav);
    const day = WB.store.daySummary(WB.util.todayISO());
    const routes = (WB.app && WB.app.ROUTES) || [];

    /* —— 工作台：本体页面 —— */
    const g1 = WB.ui.el('div', { class: 'side-group' });
    g1.appendChild(WB.ui.el('div', { class: 'side-label' }, '工作台'));
    routes.forEach(function (r) {
      if (r.id === H.MANAGER_ROUTE || r.id.indexOf(H.ROUTE_PREFIX) === 0) return;
      g1.appendChild(item({
        label: r.name,
        active: current.route === r.id,
        count: r.id === 'today' ? (day.done + '/' + day.total) : '',
        onclick: function () { WB.app.go(r.id); }
      }));
    });
    nav.appendChild(g1);

    if (H.enabledList().length || current.route === H.MANAGER_ROUTE) {
        /* —— 扩展：插进来的功能 —— */
        const g2 = WB.ui.el('div', { class: 'side-group' });
        g2.appendChild(WB.ui.el('div', { class: 'side-label' }, '扩展'));
        const plugs = H.enabledList();
        plugs.forEach(function (p) {
          const rid = H.ROUTE_PREFIX + p.id;
          const active = current.route === rid;
          g2.appendChild(item({
            label: p.name,
            ico: p.icon || '◆',
            dot: true,
            title: p.note || '',
            active: active,
            onclick: function () { location.hash = '#/' + rid; }
          }));
          if (active) g2.appendChild(pluginTools(p));
        });
        g2.appendChild(item({
          label: plugs.length ? '管理扩展' : '添加扩展',
          ico: '＋',
          more: true,
          active: current.route === H.MANAGER_ROUTE,
          onclick: function () { location.hash = '#/' + H.MANAGER_ROUTE; }
        }));
        nav.appendChild(g2);
    }
  };

  /* ============ 四、扩展管理页 ============ */

  function renderManager(root) {
    WB.ui.clear(root);
    root.appendChild(WB.ui.el('div', { class: 'card' }, [
      WB.ui.el('div', { class: 'card-body' }, [
        WB.ui.el('h2', {}, '扩展'),
        WB.ui.el('p', { class: 'muted small' },
          '工作台的可选功能。没启用的不会出现在左侧栏，也不会在后台启动任何东西。'),
        H.error
          ? WB.ui.el('p', { class: 'muted small' },
            '读取扩展清单失败：' + H.error + '（直接双击 index.html 用网页版时没有本地服务，属于正常）')
          : null
      ])
    ]));

    if (!H.list.length) {
      root.appendChild(WB.ui.emptyState('还没有扩展', '在根目录的 plugins.json 里加一条，就会出现在这里'));
      return;
    }

    H.list.forEach(function (p) {
      const on = H.isEnabled(p.id);
      root.appendChild(WB.ui.el('div', { class: 'card plugin-row' }, [
        WB.ui.el('div', { class: 'card-body plugin-row-inner' }, [
          WB.ui.el('div', { class: 'plugin-ico' }, p.icon || String(p.name || '?').slice(0, 1)),
          WB.ui.el('div', { class: 'plugin-info' }, [
            WB.ui.el('div', { class: 'plugin-name' }, [
              WB.ui.el('strong', {}, p.name || p.id),
              WB.ui.el('span', { class: 'pill ' + (on ? 'accent' : 'soft') }, on ? '已启用' : '未启用'),
              p.running ? WB.ui.el('span', { class: 'pill ok' }, '运行中') : null
            ]),
            WB.ui.el('div', { class: 'muted small' }, p.note || ''),
            WB.ui.el('div', { class: 'plugin-path' },
              p.kind === 'web' ? ('本地服务 · ' + (p.url || '')) : String(p.kind || ''))
          ]),
          WB.ui.el('div', { class: 'plugin-actions' }, [
            on ? WB.ui.el('button', {
              class: 'btn primary',
              onclick: function () { location.hash = '#/' + H.ROUTE_PREFIX + p.id; }
            }, '打开') : null,
            WB.ui.el('button', {
              class: on ? 'btn ghost' : 'btn primary',
              onclick: function () {
                H.setEnabled(p.id, !on);
                WB.ui.toast(on ? ('已停用「' + p.name + '」') : ('已启用「' + p.name + '」，左侧栏会出现'));
              }
            }, on ? '停用' : '启用')
          ])
        ])
      ]));
    });
  }

  /* ============ 五、扩展页（iframe） ============ */

  /* 深浅色：iframe 挂好以后再改 src 等于把扩展整页重载（没保存的输入会丢），
     所以换肤走 postMessage，扩展自己决定怎么响应。 */
  let lastTheme = null;
  function currentTheme() {
    return (WB.store.get().settings.theme === 'dark') ? 'dark' : 'light';
  }
  function withTheme(url, theme) {
    const base = String(url || '')
      .replace(/([?&])theme=[^&]*/g, '$1')
      .replace(/[?&]$/, '');
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'theme=' + theme;
  }
  function pushTheme() {
    const theme = currentTheme();
    if (theme === lastTheme) return;
    lastTheme = theme;
    const frames = document.querySelectorAll('iframe.plugin-frame');
    for (let i = 0; i < frames.length; i++) {
      try { frames[i].contentWindow.postMessage({ type: 'theme', theme: theme }, '*'); } catch (e) { /* 还没加载完，忽略 */ }
    }
  }
  /* 也可以手动叫一次（自测用，或者扩展晚加载完时补一发） */
  H.pushTheme = pushTheme;

  function renderFrame(root, id) {
    pushTheme();

    /* 本体每次保存都会整页重画；已经挂好的 iframe 不要重建，否则操作到一半会被刷掉 */
    const mounted = root.querySelector('.plugin-holder[data-plugin="' + id + '"] iframe.plugin-frame');
    if (mounted) return;

    WB.ui.clear(root);
    const el = WB.ui.el;
    const p = H.byId(id);

    if (!p) {
      root.appendChild(WB.ui.emptyState('找不到这个扩展：' + id, '可能 plugins.json 里没有它，或者还没读到清单'));
      return;
    }

    const holder = el('div', { class: 'plugin-holder', 'data-plugin': id });
    root.appendChild(holder);

    if (!H.isEnabled(id)) {
      holder.appendChild(el('div', { class: 'card' }, [
        el('div', { class: 'card-body plugin-center' }, [
          el('p', {}, '「' + (p.name || id) + '」还没启用。'),
          el('button', {
            class: 'btn primary',
            onclick: function () {
              H.setEnabled(id, true);
              location.hash = '#/' + H.ROUTE_PREFIX + id;
            }
          }, '启用并打开')
        ])
      ]));
      return;
    }

    if (p.running) {
      /* 把深浅色带进去，首屏就是对的，不会先浅后深闪一下 */
      holder.appendChild(el('iframe', {
        class: 'plugin-frame',
        src: withTheme(p.url, currentTheme()),
        title: p.name || id,
        allow: 'clipboard-write'
      }));
      return;
    }

    /* 没在跑 → 自动拉起（10 秒内不重复尝试） */
    const tooSoon = Date.now() - (attempt[id] || 0) < 10000;
    holder.appendChild(el('div', { class: 'card' }, [
      el('div', { class: 'card-body plugin-center' }, [
        el('p', {}, tooSoon ? ('「' + (p.name || id) + '」没启动成功。') : ('正在启动「' + (p.name || id) + '」…')),
        el('p', { class: 'muted small' },
          tooSoon ? '看一眼 data/server.log 里的记录；也可以点下面重试。'
            : '第一次打开要起一个只监听本机的小服务，通常一两秒。'),
        el('button', {
          class: 'btn',
          onclick: function () { attempt[id] = 0; WB.app.render(); }
        }, tooSoon ? '重试启动' : '点这里开始')
      ])
    ]));

    if (tooSoon || starting[id]) return;

    attempt[id] = Date.now();
    starting[id] = true;
    H.start(id).then(function (res) {
      starting[id] = false;
      if (res && res.ok && res.running) {
        return H.refresh().then(function () { WB.app.render(); });
      }
      WB.ui.toast('「' + (p.name || id) + '」没启动成功' + (res && res.error ? '：' + res.error : ''));
      WB.app.render();
    }).catch(function (e) {
      starting[id] = false;
      WB.ui.toast('启动失败：' + ((e && e.message) || e));
      WB.app.render();
    });
  }

  WB.host = H;
  /* 保持旧名字可用：app.js 里调用的是 WB.plugins.load() */
  WB.plugins = H;
})();
