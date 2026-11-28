/* =========================================================
   我的工作台 · 基础数据（领域 / 精力档位 / 时段 / 四象限 / 状态）
   seed() 生成一份示例数据，方便第一次打开就能看到完整闭环。
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;

  /* 领域：以后可以在「设置」里增删改，任务只存 domainId（配色偏低饱和） */
  const DOMAINS = [
    { id: 'de', name: '德语', color: '#a08a63', soft: '#f5efe4' },
    { id: 'ai', name: 'AI 学习', color: '#6e8db8', soft: '#eaf0f7' },
    { id: 'study', name: '学业 / 论文', color: '#8a7bae', soft: '#efecf6' },
    { id: 'code', name: '编程', color: '#6e9a8d', soft: '#e8f2ee' },
    { id: 'dev', name: '发展（人文/美术/音乐）', color: '#b0859a', soft: '#f6ecf0' },
    { id: 'career', name: '求职 / 实习', color: '#7e96b4', soft: '#ebf0f6' },
    { id: 'chore', name: '杂务 / 生活', color: '#8a918c', soft: '#eff1ef' }
  ];

  /* 精力投入评分：5 档，越大越耗精力（对应原表 C 列） */
  const ENERGY = [
    { v: 1, label: '随手' },
    { v: 2, label: '轻松' },
    { v: 3, label: '正常' },
    { v: 4, label: '专注' },
    { v: 5, label: '全开' }
  ];

  /* 今日里的三段时间（中午 12:00 起、晚上 17:00 起），以及「不限」 */
  const BLOCKS = [
    { id: 'morning', name: '早', range: '0:00 – 12:00' },
    { id: 'noon', name: '中', range: '12:00 – 17:00' },
    { id: 'evening', name: '晚', range: '17:00 起' },
    { id: 'any', name: '不限', range: '' }
  ];

  /* 四象限（原表 F15:G16 的图例）。标签一律用完整说法，不用「缓重」这类缩写 */
  const QUADRANTS = [
    { id: 'q1', name: '紧急重要' },
    { id: 'q2', name: '紧急不重要' },
    { id: 'q3', name: '不紧急重要' },
    { id: 'q4', name: '不紧急不重要' }
  ];

  /* 任务状态（原表「正在进行 / 完成 / 暂时悬置 / 选做」+ 未开始） */
  const STATUS = [
    { id: 'todo', name: '未开始' },
    { id: 'doing', name: '进行中' },
    { id: 'done', name: '完成' },
    { id: 'hold', name: '暂缓' },
    { id: 'optional', name: '选做' }
  ];

  /* 固定语录（原表 A 列的 5 条，可在设置里编辑、增删） */
  const QUOTES = [
    '我们通过做正义的事，成为正义的人；通过做节制的事，成为节制的人；通过做勇敢的事，成为勇敢的人。 —— 亚里士多德《尼各马可伦理学》',
    '像训练肌肉一样学习，注重过程完美，而不追求大重量。享受工作完以后大脑力竭的感觉。',
    '睡眠会给你更清醒的头脑，更充沛的精力，更好的身体恢复，更好的皮肤，更多的清醒与活动时间，减少病痛和疲倦的折磨。',
    '留恋夜晚是对明天恐惧。而我要勇敢。',
    '不吃零食，零食不是必需品。肚子饿过一会就好了。'
  ];

  /* 每日习惯（原表「本月与本周事务」G2:G7 的 6 条） */
  const HABITS = [
    '9:00 前起床',
    '去健身房',
    '适当饮食，不吃点心',
    '学语言（单词 / 多邻国）',
    '工作时不玩手机 / 其他设备',
    '23:50 上床，00:10 关手机'
  ];

  function energyName(v) {
    const item = ENERGY.find(function (e) { return e.v === Number(v); });
    return item ? item.label : String(v);
  }
  function blockName(id) {
    const item = BLOCKS.find(function (b) { return b.id === id; });
    return item ? item.name : id;
  }
  function quadName(id) {
    const item = QUADRANTS.find(function (q) { return q.id === id; });
    return item ? item.name : id;
  }
  function statusName(id) {
    const item = STATUS.find(function (s) { return s.id === id; });
    return item ? item.name : id;
  }

  function settings() {
    return {
      weekBudgetHours: 40,
      focusHoursPerDay: 3.5,
      theme: 'light',
      timezone: 'auto',
      pinnedQuote: 0,
      boardHeight: 340,
      pet: { show: true, x: null, y: null, locked: false, customText: '', lines: {} },
      domains: DOMAINS.map(function (d) { return Object.assign({}, d); })
    };
  }

  /* 子分类：主线下面再分一层（如「学业」下的各门科目） */
  const CATEGORIES = [
    { id: 'cat-jr', lineId: 'study', name: '经验金融', order: 0 },
    { id: 'cat-drl', lineId: 'study', name: '深度强化学习', order: 1 },
    { id: 'cat-dig', lineId: 'study', name: '数字化职场转型', order: 2 },
    { id: 'cat-biz', lineId: 'study', name: '数字商业模型', order: 3 },
    { id: 'cat-aibase', lineId: 'study', name: 'AI 基础与应用', order: 4 },
    { id: 'cat-paper', lineId: 'study', name: '论文', order: 5 },
    { id: 'cat-intern', lineId: 'study', name: '实习事项', order: 6 },
    { id: 'cat-pre', lineId: 'study', name: 'Python / 预科课', order: 7 },
    { id: 'cat-de-vocab', lineId: 'de', name: '词汇', order: 0 },
    { id: 'cat-de-grammar', lineId: 'de', name: '语法', order: 1 },
    { id: 'cat-de-listen', lineId: 'de', name: '听力', order: 2 },
    { id: 'cat-de-speak', lineId: 'de', name: '口语 / 跟读', order: 3 },
    { id: 'cat-de-read', lineId: 'de', name: '阅读 / 写作', order: 4 },
    { id: 'cat-ai-class', lineId: 'ai', name: '课程 / 阅读', order: 0 },
    { id: 'cat-ai-exp', lineId: 'ai', name: '实验', order: 1 },
    { id: 'cat-ai-proj', lineId: 'ai', name: '项目 / Demo', order: 2 },
    { id: 'cat-code-py', lineId: 'code', name: 'Python', order: 0 },
    { id: 'cat-code-data', lineId: 'code', name: 'Pandas / 数据', order: 1 },
    { id: 'cat-dev-human', lineId: 'dev', name: '人文', order: 0 },
    { id: 'cat-dev-art', lineId: 'dev', name: '美术', order: 1 },
    { id: 'cat-dev-music', lineId: 'dev', name: '音乐', order: 2 },
    { id: 'cat-job-resume', lineId: 'career', name: '简历', order: 0 },
    { id: 'cat-job-apply', lineId: 'career', name: '投递 / 面试', order: 1 },
    { id: 'cat-chore-study', lineId: 'chore', name: '留学手续', order: 0 },
    { id: 'cat-chore-life', lineId: 'chore', name: '生活购置', order: 1 }
  ];

  function habitObj(name, i) {
    return { id: 'h' + (i + 1), name: name, order: i, note: '' };
  }

  /* 空工作台：保留领域 / 习惯 / 语录等设置，数据为空白 */
  function blank() {
    return {
      version: 7,
      settings: settings(),
      quotes: QUOTES.slice(),
      habits: HABITS.map(habitObj),
      stages: [],
      categories: [],
      reviews: {},
      timer: { mode: 'countdown', minutes: 25, taskId: null, running: false, startEpoch: null, accumulatedMs: 0 },
      focusSessions: [],
      tasks: [],
      routines: [],
      routineLogs: {},
      habitLogs: {},
      meta: { createdAt: new Date().toISOString() }
    };
  }

  /* 示例数据：任务、阶段、过去 10 天的完成记录与习惯打卡 */
  function seed() {
    const today = U.todayISO();
    const at = function (n) { return U.addDays(today, n); };
    const tasks = [];
    let seq = 0;

    function add(t) {
      seq += 1;
      tasks.push(Object.assign({
        id: 'seed-t' + seq,
        note: '',
        status: 'todo',
        createdAt: at(0) + 'T08:00:00',
        doneAt: null
      }, t));
    }

    /* ---- 今天 ---- */
    add({ title: '经验金融 L4 - 学完', domainId: 'study', categoryId: 'cat-jr', stageId: 's-jr-course', energy: 4, minutes: 30, block: 'morning', quadrant: 'q1', date: today, status: 'doing' });
    add({ title: '经验金融 Ex4 - 做完', domainId: 'study', categoryId: 'cat-jr', stageId: 's-jr-course', energy: 4, minutes: 30, block: 'morning', quadrant: 'q1', date: today });
    add({ title: '背单词，到点下班', domainId: 'de', categoryId: 'cat-de-vocab', stageId: 's-de-a1', energy: 3, minutes: 60, block: 'morning', quadrant: 'q3', date: today });
    add({ title: '课上开会讨论 AI 小组项目', domainId: 'ai', categoryId: 'cat-ai-proj', stageId: 's-ai-course', energy: 3, minutes: 60, block: 'noon', quadrant: 'q1', date: today });
    add({ title: '把论文整理好发给老师', domainId: 'study', categoryId: 'cat-paper', energy: 4, minutes: 60, block: 'noon', quadrant: 'q3', date: today });
    add({ title: '德语精听 15 分钟', domainId: 'de', categoryId: 'cat-de-listen', stageId: 's-de-a1', energy: 2, minutes: 15, block: 'evening', quadrant: 'q3', date: today });

    /* ---- 本周其他日子 ---- */
    add({ title: '复习 L1 PPT', domainId: 'ai', categoryId: 'cat-ai-class', stageId: 's-ai-course', energy: 3, minutes: 40, block: 'morning', quadrant: 'q3', date: at(1) });
    add({ title: '写论文修改方案', domainId: 'study', categoryId: 'cat-paper', energy: 4, minutes: 70, block: 'noon', quadrant: 'q3', date: at(1) });
    add({ title: '学 Pandas：能独立清洗', domainId: 'code', categoryId: 'cat-code-data', stageId: 's-code-1', energy: 4, minutes: 90, block: 'noon', quadrant: 'q3', date: at(2) });
    add({ title: 'AI 实验⑤：JSON 输出 20 次统计失败率', domainId: 'ai', categoryId: 'cat-ai-exp', stageId: 's-ai-course', energy: 4, minutes: 60, block: 'evening', quadrant: 'q3', date: at(3) });
    add({ title: '整理正则表达式语法', domainId: 'code', categoryId: 'cat-code-py', stageId: 's-code-1', energy: 3, minutes: 40, block: 'morning', quadrant: 'q4', date: at(4) });

    /* ---- 未排期 ---- */
    add({ title: '预约居留许可（拍照要在 DM 拍？）', domainId: 'chore', categoryId: 'cat-chore-study', energy: 3, minutes: 15, block: 'any', quadrant: 'q2' });
    add({ title: '比较新旧文献综述，检查新增文献', domainId: 'study', categoryId: 'cat-paper', energy: 3, minutes: 45, block: 'any', quadrant: 'q3' });
    add({ title: '填好领英', domainId: 'career', categoryId: 'cat-job-resume', energy: 2, minutes: 30, block: 'any', quadrant: 'q3' });
    add({ title: '读完《像哲学家一样生活》', domainId: 'dev', categoryId: 'cat-dev-human', energy: 2, minutes: 45, block: 'any', quadrant: 'q4' });
    add({ title: '整理收藏夹，一步步清空', domainId: 'dev', categoryId: 'cat-dev-art', energy: 1, minutes: 20, block: 'any', quadrant: 'q4' });

    /* ---- 过去 10 天：已完成任务（给统计页做数据） ---- */
    const pastTitles = [
      ['复习 L2 PPT', 'ai', 'cat-ai-class', 3, 40, 's-ai-course'], ['精听德语 15 分钟', 'de', 'cat-de-listen', 2, 20, 's-de-a1'],
      ['读两篇同主题参考文献', 'study', 'cat-paper', 3, 60, ''], ['背单词 20 个', 'de', 'cat-de-vocab', 2, 25, 's-de-a1'],
      ['练习 R 脚本', 'study', 'cat-jr', 3, 45, 's-jr-course'], ['整理术语（只有术语）', 'ai', 'cat-ai-class', 2, 30, 's-ai-course'],
      ['写论文 300 字', 'study', 'cat-paper', 4, 50, ''], ['去健身房', 'chore', 'cat-chore-life', 2, 60, ''],
      ['复习 Ex1', 'study', 'cat-jr', 3, 40, 's-jr-course'], ['影子跟读 10 分钟', 'de', 'cat-de-speak', 2, 15, 's-de-a1']
    ];
    for (let off = 1; off <= 10; off++) {
      const day = at(-off);
      for (let k = 0; k < 2; k++) {
        const pick = pastTitles[(off * 2 + k) % pastTitles.length];
        add({
          title: pick[0], domainId: pick[1], categoryId: pick[2], energy: pick[3], minutes: pick[4],
          stageId: pick[5] || null,
          block: k === 0 ? 'morning' : 'noon', quadrant: 'q3', date: day, status: 'done',
          doneAt: day + 'T20:00:00'
        });
      }
    }

    /* ---- 阶段（对应原表「总月度计划」的合并区，先做成骨架） ---- */
    const stages = [
      { id: 's-de-a1', domainId: 'de', title: '德语 A1', start: '2026-11', end: '2027-01', goal: '达成 A1（每周 8h），期末考结束后报名考试、拿到证书', output: 'A1 证书', notDo: '不追求一次到位，先保出勤和作业' },
      { id: 's-de-a2', domainId: 'de', title: '德语 A2', start: '2027-02', end: '2027-03', goal: '达成 A2（每天 3h）', output: '', notDo: '' },
      { id: 's-de-b1', domainId: 'de', title: '德语 A2.2 → B1.1', start: '2027-04', end: '2027-06', goal: 'A2.2 → B1.1（必须达成）', output: '', notDo: '' },
      { id: 's-de-b1x', domainId: 'de', title: '德语 B1 强化 + 考证', start: '2027-07', end: '2027-09', goal: 'B1 强化并考取证书', output: 'B1 证书', notDo: '' },
      { id: 's-de-b2', domainId: 'de', title: '工作德语 B2.1', start: '2027-10', end: '2028-02', goal: '在实习中达成 B2.1（工作德语）', output: '', notDo: '' },
      { id: 's-ai-s1', domainId: 'ai', title: 'AI S1 · 启蒙', start: '2026-11', end: '2027-02', goal: '把「AI / ML / 大模型」变成一张能画出来的地图（2h/周 × 10 周）', output: '6 篇实验笔记 + concept-map', notDo: '不学反向传播推导、不看论文、不装框架、不碰 LangChain' },
      { id: 's-ai-course', domainId: 'ai', title: 'AI 基础与应用（课程）', start: '2026-11', end: '2027-02', goal: '课程 L1–L5 跟完，Tutorial 和术语整理完，期中/期末不崩', output: '', notDo: '' },
      { id: 's-jr-course', domainId: 'study', title: '经验金融（课程）', start: '2026-11', end: '2027-01', goal: 'L4 / Ex4 收尾，考试通过', output: '', notDo: '' },
      { id: 's-ai-eval', domainId: 'ai', title: 'AI · 寒假评估', start: '2027-02', end: '2027-03', goal: '手算混淆矩阵 / P-R-F1 / Wilson 区间，搭 eval.py（4h/周 × 5 周）', output: '一行可解释的评估数字', notDo: '不学假设检验全谱系、不装 RAGAS' },
      { id: 's-ai-s2', domainId: 'ai', title: 'AI S2 · 做系统', start: '2027-04', end: '2027-07', goal: '拿别人的问题做出能当场演示、能报数字的系统', output: 'RAG Demo + 100 条 golden set + Streamlit', notDo: '不上向量数据库、不做多智能体、不微调' },
      { id: 's-ai-s3', domainId: 'ai', title: 'AI S3 · 治理', start: '2027-10', end: '2028-03', goal: '把技术判断力装进治理框架：AI Act 风险分级、GDPR、Betriebsrat', output: '风险分级决策树 + 12 问供应商问卷', notDo: '' },
      { id: 's-ai-s4', domainId: 'ai', title: 'AI S4 · 论文', start: '2028-04', end: '2028-09', goal: '论文从「我做了个系统」升级为「我证明它在什么条件下有效」', output: '', notDo: '' },
      { id: 's-study-1', domainId: 'study', title: '学期与选课', start: '2026-11', end: '2027-06', goal: '了解 gap 学期 / project study 政策，选要交代码的课', output: '', notDo: '' },
      { id: 's-job-1', domainId: 'career', title: '改简历 + 投实习', start: '2027-02', end: '2027-06', goal: '6 月起改简历，投 10 月入职的实习', output: '', notDo: '' },
      { id: 's-code-1', domainId: 'code', title: 'Python 复习 + Pandas', start: '2026-11', end: '2027-03', goal: 'Py 复习到「能函数化」，Pandas 能独立清洗', output: '', notDo: '不上 Kaggle 竞赛' },
      { id: 's-dev-1', domainId: 'dev', title: '人文 / 美术 / 音乐并行', start: '2026-11', end: '2027-06', goal: '文学理论、Glenn Vilppu 人体、乐理课各推进一段', output: '', notDo: '' }
    ];

    /* ---- 过去 12 天的习惯打卡（三态：done / pending / missed；保护次数自动计算） ---- */
    const habitLogs = {};
    const habits = HABITS.map(habitObj);
    for (let off = 1; off <= 12; off++) {
      const date = at(-off);
      const rec = {};
      habits.forEach(function (hb, i) {
        let v;
        if (i === 5 && off >= 4 && off <= 10) {
          /* 最后一条习惯在这一周连续没完成：前 5 次「保护」，第 6 次起「失败」 */
          v = 'missed';
        } else {
          const h = (off * 7 + i * 3) % 10;
          if (h < 6) v = 'done';
          else if (h < 8) v = 'missed';
          else if (h === 8) v = 'pending';
          else v = 'done';
        }
        rec[hb.id] = v;
      });
      habitLogs[date] = rec;
    }

    /* ---- 循环任务（原表「德语」页的每日主线 / 每周任务） ---- */
    const routines = [
      { id: 'r-nicos', title: 'Nicos Weg A1（每天一课）', domainId: 'de', energy: 2, minutes: 20, block: 'any', quadrant: 'q3', every: 'day', times: 1, note: '每天学一课，按顺序走' },
      { id: 'r-anki', title: 'Anki 句子卡（新卡 10 张）', domainId: 'de', energy: 2, minutes: 15, block: 'any', quadrant: 'q3', every: 'day', times: 1, note: '先学完单词：5 句 + 新卡 10 张' },
      { id: 'r-shadow', title: '影子跟读 / 朗读', domainId: 'de', energy: 2, minutes: 10, block: 'any', quadrant: 'q3', every: 'day', times: 1, note: '5–10 分钟，跟读 2–3 遍' },
      { id: 'r-words', title: '背单词', domainId: 'de', energy: 2, minutes: 20, block: 'any', quadrant: 'q3', every: 'day', times: 1, note: '看 → 读出声 → 遮住 → 默写 → 放进一个短句' },
      { id: 'r-sentences', title: '收集句子', domainId: 'de', energy: 1, minutes: 10, block: 'any', quadrant: 'q4', every: 'day', times: 1, note: '从新单词的「单词课本」栏选' },
      { id: 'r-listen', title: '精听 15 分钟', domainId: 'de', energy: 3, minutes: 15, block: 'evening', quadrant: 'q3', every: 'week', times: 3, note: '盲听 → 看文本标生词 → 跟读' },
      { id: 'r-read', title: '读 A1 短文 10 分钟', domainId: 'de', energy: 3, minutes: 10, block: 'any', quadrant: 'q3', every: 'week', times: 3, note: '先浏览猜大意，再逐句读、圈动词和名词' },
      { id: 'r-record', title: '读句子录音 + 纠正', domainId: 'de', energy: 3, minutes: 5, block: 'any', quadrant: 'q3', every: 'week', times: 3, note: '录下来对比，重点纠发音和语调' }
    ];

    /* ---- 过去 12 天的循环任务记录（确定性伪随机，供演示） ---- */
    const routineLogs = {};
    for (let off = 12; off >= 1; off--) {
      const date = at(-off);
      routines.forEach(function (r, i) {
        if (r.every === 'week') {
          const key = 'W' + U.weekStartISO(date);
          routineLogs[key] = routineLogs[key] || {};
          const cur = routineLogs[key][r.id] || 0;
          if (cur < r.times && (off + i) % 2 === 0) routineLogs[key][r.id] = cur + 1;
        } else if ((off + i) % 3 !== 0) {
          routineLogs[date] = routineLogs[date] || {};
          routineLogs[date][r.id] = 1;
        }
      });
    }

    return {
      version: 7,
      settings: settings(),
      quotes: QUOTES.slice(),
      habits: habits,
      stages: stages,
      categories: CATEGORIES.map(function (c) { return Object.assign({}, c); }),
      reviews: {},
      timer: { mode: 'countdown', minutes: 25, taskId: null, running: false, startEpoch: null, accumulatedMs: 0 },
      focusSessions: [],
      tasks: tasks,
      routines: routines,
      routineLogs: routineLogs,
      habitLogs: habitLogs,
      meta: { createdAt: new Date().toISOString() }
    };
  }

  WB.data = {
    DOMAINS: DOMAINS,
    CATEGORIES: CATEGORIES,
    ENERGY: ENERGY,
    BLOCKS: BLOCKS,
    QUADRANTS: QUADRANTS,
    STATUS: STATUS,
    QUOTES: QUOTES,
    HABITS: HABITS,
    settings: settings,
    blank: blank,
    seed: seed,
    energyName: energyName,
    blockName: blockName,
    quadName: quadName,
    statusName: statusName
  };
})();
