/* 数据层单元测试：在 Node 里跑 store.js（无 DOM），覆盖循环任务 / 统计 / v1→v2 迁移 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const store = new Map();
const fakeLocalStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  get length() { return store.size; }
};

const ctx = {
  console,
  Date,
  JSON,
  Math,
  localStorage: fakeLocalStorage,
  setTimeout,
  clearTimeout,
};
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);

for (const rel of ['js/util.js', 'js/data.js', 'js/store.js']) {
  vm.runInContext(readFileSync(join(root, rel), 'utf8'), ctx, { filename: rel });
}

const WB = ctx.WB;
const s = WB.store;
let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('  ok  ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}

console.log('== init / seed ==');
s.init();
const st = s.get();
check('state version 7', st.version === 7, st.version);
check('seed tasks > 0', st.tasks.length > 0, st.tasks.length);
check('seed routines = 8', st.routines.length === 8, st.routines.length);
check('seed stages = 16', st.stages.length === 16, st.stages.length);
check('seed categories = 25', st.categories.length === 25, st.categories.length);
check('reviews is object', typeof st.reviews === 'object' && !Array.isArray(st.reviews));
check('focus sessions is array', Array.isArray(st.focusSessions));
check('timer default idle', st.timer && st.timer.running === false && st.timer.minutes === 25);
check('timezone default auto', st.settings.timezone === 'auto');

console.log('== timezone ==');
s.updateSettings({ timezone: 'Europe/Berlin' });
check('timezone applied', WB.util.getTimeZone() === 'Europe/Berlin');
const berlinToday = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());
check('today follows timezone', WB.util.todayISO() === berlinToday, { got: WB.util.todayISO(), want: berlinToday });
const p = WB.util.nowParts();
check('nowParts plausible', p.year >= 2020 && p.hour >= 0 && p.hour < 24, p);
s.updateSettings({ timezone: 'auto' });
check('timezone reset', WB.util.getTimeZone() === null);
check('study categories = 8', s.categoriesForLine('study').length === 8, s.categoriesForLine('study').length);
check('seed tasks have categories', st.tasks.filter(t => t.categoryId).length > 10);
check('seed blocks valid', st.tasks.every(t => ['morning', 'noon', 'evening', 'any'].indexOf(t.block) >= 0));
check('habits have note field', st.habits.every(h => typeof h.note === 'string'));
check('boardHeight default 340', st.settings.boardHeight === 340, st.settings.boardHeight);
check('weekly routine times=3', st.routines.filter(r => r.every === 'week').every(r => r.times === 3));

console.log('== task ops ==');
const beforeTasks = s.get().tasks.length;
const t = s.addTask({ title: '单元测试任务', domainId: 'de', energy: 3, minutes: 25, date: WB.util.todayISO(), block: 'am', quadrant: 'q3' });
check('add task', !!t && s.get().tasks.length === beforeTasks + 1);
s.updateTask(t.id, { note: '这是批注' });
s.updateTask(t.id, { actualMinutes: 40 });
check('actual minutes stored', s.taskById(t.id).actualMinutes === 40);
s.updateTask(t.id, { actualMinutes: '' });
check('actual minutes cleared', s.taskById(t.id).actualMinutes === null);
s.updateTask(t.id, { actualMinutes: 40 });
check('note saved', s.taskById(t.id).note === '这是批注');
s.toggleDone(t.id);
check('toggle done', s.taskById(t.id).status === 'done' && !!s.taskById(t.id).doneAt);
s.toggleDone(t.id);
check('toggle undone', s.taskById(t.id).status === 'todo' && !s.taskById(t.id).doneAt);
s.scheduleTask(t.id, WB.util.addDays(WB.util.todayISO(), 2));
check('schedule', s.taskById(t.id).date === WB.util.addDays(WB.util.todayISO(), 2));
s.unscheduleTask(t.id);
check('unschedule', s.taskById(t.id).date === null);

console.log('== categories ==');
s.updateTask(t.id, { domainId: 'study', categoryId: 'cat-jr' });
check('task category set', s.taskById(t.id).categoryId === 'cat-jr');
s.updateTask(t.id, { domainId: 'de' });
check('category cleared when line changes', s.taskById(t.id).categoryId === null, s.taskById(t.id).categoryId);
const catBefore = s.categoriesForLine('study').length;
const newCat = s.addCategory('study', '单元测试科目');
check('add category', catBefore + 1 === s.categoriesForLine('study').length && !!newCat);
s.updateCategory(newCat.id, { name: '单元测试科目2' });
check('rename category', s.categoryById(newCat.id).name === '单元测试科目2');
s.removeCategory(newCat.id);
check('remove category', s.categoriesForLine('study').length === catBefore);

console.log('== stage ↔ task ==');
const stage = s.get().stages[0];
const stageTask = s.addTask({ title: '阶段任务：测试', domainId: stage.domainId, stageId: stage.id, energy: 2, minutes: 15 });
check('tasksForStage includes task', s.tasksForStage(stage.id).some(x => x.id === stageTask.id));
check('stageStats total', s.stageStats(stage.id).total >= 1);
s.updateTask(stageTask.id, { status: 'done' });
check('stageStats done', s.stageStats(stage.id).done >= 1, s.stageStats(stage.id));

console.log('== weekly review (本周审计) ==');
const wkStart = WB.util.weekStartISO(WB.util.todayISO());
const emptyReview = s.getReview(wkStart);
check('review default empty', emptyReview.plan === '' && emptyReview.good === '' && emptyReview.rating === 0);
s.setReview(wkStart, { plan: '本周计划：德语 + 论文', good: '做得不错', rating: 4 });
const savedReview = s.getReview(wkStart);
check('review saved', savedReview.plan === '本周计划：德语 + 论文' && savedReview.good === '做得不错' && savedReview.rating === 4 && !!savedReview.updatedAt);

console.log('== focus timer ==');
const t0 = s.getTimer();
check('timer default', t0.mode === 'countdown' && t0.minutes === 25 && !t0.running);
s.startTimer({ mode: 'countdown', minutes: 25, taskId: null });
let tSnap = s.timerSnapshot();
check('timer running', tSnap.running === true && tSnap.displaySec <= 1500, tSnap);
s.pauseTimer();
tSnap = s.timerSnapshot();
check('timer paused', tSnap.running === false && tSnap.elapsedMs >= 0);
s.get().timer.accumulatedMs = 120000;
const stopRes = s.stopTimer();
check('stop records session', stopRes.recorded === true, stopRes);
check('focus session on date', s.focusSessionsOn(WB.util.todayISO()).length >= 1);
check('focus minutes counted', s.focusMinutesOn(WB.util.todayISO()) >= 2, s.focusMinutesOn(WB.util.todayISO()));
check('focus sessions in range', s.focusSessionsInRange(WB.util.todayISO(), WB.util.todayISO()).length >= 1);
check('focus minutes in range', s.focusMinutesInRange(WB.util.todayISO(), WB.util.todayISO()) >= 2);
s.startTimer({ mode: 'countdown', minutes: 1 });
s.get().timer.startEpoch = Date.now() - 61000;
check('countdown done flag', s.timerSnapshot().done === true, s.timerSnapshot());
const comp = s.completeTimer();
check('complete records target minutes', comp.minutes === 1, comp);
check('timer reset after complete', s.getTimer().running === false && s.getTimer().accumulatedMs === 0);

console.log('== delete line ==');
const tmpLine = s.addDomain('测试主线', '#888888');
const tmpStage = s.addStage({ title: '测试阶段', domainId: tmpLine.id, start: '2026-11', end: '2026-12' });
const tmpTask = s.addTask({ title: '测试主线任务', domainId: tmpLine.id, stageId: tmpStage.id, energy: 2, minutes: 10 });
const tmpCat = s.addCategory(tmpLine.id, '测试子分类');
const delRes = s.deleteLine(tmpLine.id);
check('deleteLine ok', delRes.ok === true && delRes.moved === 1, delRes);
check('task moved off deleted line', s.taskById(tmpTask.id).domainId !== tmpLine.id);
check('orphan stageId cleared', s.taskById(tmpTask.id).stageId === null, s.taskById(tmpTask.id));
check('line removed', !s.get().settings.domains.some(d => d.id === tmpLine.id));
check('stage removed', !s.get().stages.some(x => x.id === tmpStage.id));
check('category removed', !s.get().categories.some(c => c.id === tmpCat.id));

console.log('== pinned quote ==');
check('pinned quote default 0', s.get().settings.pinnedQuote === 0);
s.updateSettings({ pinnedQuote: 1 });
check('pinned quote set', s.get().settings.pinnedQuote === 1);
s.setQuotes(['只剩一条']);
check('pinned quote clamped', s.get().settings.pinnedQuote === 0, s.get().settings.pinnedQuote);

console.log('== routines ==');
const r = s.addRoutine({ title: '单元测试循环', every: 'week', times: 2, domainId: 'de' });
check('add routine', !!r && s.get().routines.length === 9);
const today = WB.util.todayISO();
check('week target 2', s.routineTarget(r) === 2);
s.bumpRoutine(r.id, today);
check('bump 1', s.routineCount(r.id, today) === 1);
s.setRoutineCount(r.id, today, 2);
check('set 2', s.routineCount(r.id, today) === 2);
s.bumpRoutine(r.id, today);
check('bump capped at target', s.routineCount(r.id, today) === 2);
s.setRoutineCount(r.id, today, 0);
check('reset to 0', s.routineCount(r.id, today) === 0);
s.updateRoutine(r.id, { every: 'day', times: 5 });
check('day forces times=1', s.routineTarget(r) === 1);
s.removeRoutine(r.id);
check('remove routine', s.get().routines.length === 8);

console.log('== habits ==');
const hb = s.get().habits[0];
s.updateHabit(hb.id, { note: '习惯批注：起床后先喝水' });
check('habit note saved', s.get().habits[0].note === '习惯批注：起床后先喝水');
const futureWeekStart = WB.util.weekStartISO(WB.util.addDays(today, 35));
const missedDates = [0, 1, 2, 3, 4, 5].map(i => WB.util.addDays(futureWeekStart, i));
missedDates.forEach(d => s.setHabit(d, hb.id, 'missed'));
const d1 = s.habitDisplay(missedDates[0], hb.id);
check('1st miss → 保护 1/5', d1.kind === 'protected' && d1.label === '保护 1/5', d1);
const d5 = s.habitDisplay(missedDates[4], hb.id);
check('5th miss → 保护 5/5', d5.kind === 'protected' && d5.label === '保护 5/5', d5);
const d6 = s.habitDisplay(missedDates[5], hb.id);
check('6th miss → 失败', d6.kind === 'failed', d6);
const wk = s.habitWeekSummary(missedDates[5], hb.id);
check('week summary protected=5 failed=1', wk.protected === 5 && wk.failed === 1, wk);
s.setHabit(missedDates[0], hb.id, 'done');
check('done label', s.habitDisplay(missedDates[0], hb.id).label === '完成');
s.setHabit(missedDates[1], hb.id, 'pending');
check('pending label', s.habitDisplay(missedDates[1], hb.id).label === '尚未完成');
s.setHabit(missedDates[0], hb.id, null);
check('habit cleared', s.habitState(missedDates[0], hb.id) === null);
check('habitStats fields', (() => {
  const hs = s.habitStats(futureWeekStart, WB.util.addDays(futureWeekStart, 6));
  return ['done', 'pending', 'protected', 'failed'].every(k => typeof hs[hb.id][k] === 'number');
})());

console.log('== stats ==');
const weekStart = WB.util.weekStartISO(today);
const stats = s.statsRange(weekStart, WB.util.addDays(weekStart, 6));
check('week stats has tasks', stats.total > 0, stats.total);
check('done <= total', stats.done <= stats.total);
check('byDay is object', typeof stats.byDay === 'object');

console.log('== v1 → v4 migration ==');
const oldSettings = WB.data.settings();
oldSettings.domains = oldSettings.domains.map(d => Object.assign({}, d, { color: '#123456', soft: '#eeeeee' }));
const v1 = {
  version: 1,
  settings: oldSettings,
  quotes: ['旧语录'],
  habits: [{ id: 'h1', name: '旧习惯' }],
  stages: [],
  tasks: [{ id: 'old-1', title: '旧任务', block: 'pm' }, { id: 'old-2', title: '旧任务2', block: 'am' }],
  habitLogs: { '2026-01-01': { h1: { kind: 'fail', fails: 3 }, h2: { kind: 'done', fails: 0 }, h3: { kind: 'external', fails: 0 } } },
  meta: {}
};
const migrated = s._normalize(v1);
check('migrated version 7', migrated.version === 7, migrated.version);
check('migrated timer idle', migrated.timer && migrated.timer.running === false);
check('migrated focusSessions array', Array.isArray(migrated.focusSessions));
check('migrated has 8 seed routines', migrated.routines.length === 8, migrated.routines.length);
check('migrated has seed categories', migrated.categories.length === 25, migrated.categories.length);
check('migrated pinnedQuote 0', migrated.settings.pinnedQuote === 0);
check('migrated keeps old tasks', migrated.tasks.length === 2);
check('pm → noon', migrated.tasks[0].block === 'noon', migrated.tasks[0].block);
check('am → morning', migrated.tasks[1].block === 'morning', migrated.tasks[1].block);
check('old habit gets note field', migrated.habits[0].note === '');
check('seed categories still present on migrated', migrated.categories.length > 0);
check('legacy fail → missed', migrated.habitLogs['2026-01-01'].h1 === 'missed', migrated.habitLogs['2026-01-01'].h1);
check('legacy done → done', migrated.habitLogs['2026-01-01'].h2 === 'done');
check('legacy external → pending', migrated.habitLogs['2026-01-01'].h3 === 'pending');
check('domains recolored to soft palette', migrated.settings.domains[0].color === WB.data.DOMAINS[0].color, migrated.settings.domains[0].color);
check('theme defaults to light', migrated.settings.theme === 'light');

console.log('== export / import ==');
const backup = s.exportJSON();
check('export parses', (() => { try { JSON.parse(backup); return true; } catch { return false; } })());
const before = s.get().tasks.length;
const res = s.importJSON(backup);
check('import ok', res.ok === true && s.get().tasks.length === before);

console.log(failures === 0 ? '\nALL STORE TESTS PASSED' : '\n' + failures + ' TEST(S) FAILED');
process.exit(failures === 0 ? 0 : 1);
