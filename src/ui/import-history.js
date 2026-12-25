// Import a workout history from a Strong or Hevy CSV file (OUR DESIGN, improvements doc item 7). The file never leaves the phone:
// it is read here, checked, previewed, and only then added. Exercises we cannot match are skipped and listed.
import { h } from './dom.js';
import { t, getLanguage } from '../core/i18n.mjs';
import { button, openSheet, segmented, showToast } from './components.js';
import { data } from './data.js';
import { store, bodyweightKg, importWorkouts, knownWorkoutIds } from './store.js';
import { readHistory, matchAll, buildWorkouts, fitImport, MAX_BYTES, MAX_WORKOUTS, MAX_TOTAL_ENTRIES } from '../core/import-history.mjs';
import { MAX_TOTAL_SETS } from '../core/backup.mjs';
import { formatDate, formatNum } from './format.js';
import { collectData } from './backup.js';

const exName = (ex) => (getLanguage() === 'he' ? ex.nameHe : ex.nameEn) ?? ex.nameEn;
const day = (ms) => formatDate(ms, { day: 'numeric', month: 'short', year: 'numeric' });

export function openImportSheet() {
  const lib = data();
  const body = h('div', { class: 'stack import-body' });
  const file = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', id: 'import-file', class: 'body-file' });
  const pick = h('label', { class: 'btn btn-secondary btn-block', for: 'import-file' }, t('import.pick'));
  const out = h('div', { class: 'stack import-out', 'aria-live': 'polite' });
  let read = null, unit = null, known = null, busy = false;
  const sh = openSheet({ title: t('import.title'), tall: true, content: h('div', { class: 'stack' }, h('p', { class: 'row-sub', text: t('import.intro') }), pick, file, out) });

  const bwAt = (ms) => {
    const log = [...store.bwLog].sort((a, b) => a.ms - b.ms);
    let kg = null;
    for (const e of log) { if (e.ms <= ms) kg = e.kg; else break; }
    return kg ?? log[0]?.kg ?? bodyweightKg() ?? 0;
  };
  const build = () => {
    const matches = matchAll(read.groups.flatMap((g) => g.sets.map((s) => s.exercise)), lib.exercises);
    return { matches, res: buildWorkouts(read.groups, matches, lib.byId, { unit, bodyweightAt: bwAt, skipIds: known, sex: store.profile?.sex, max: Math.max(0, MAX_WORKOUTS - store.workouts.length), maxSets: Math.max(0, MAX_TOTAL_SETS - store.workouts.reduce((n, w) => n + (w.entries ?? []).reduce((m, e) => m + (e.sets?.length ?? 0), 0), 0)), maxEntries: Math.max(0, MAX_TOTAL_ENTRIES - store.workouts.reduce((n, w) => n + (w.entries?.length ?? 0), 0)) }) };
  };
  let turn = 0; // a newer file or unit choice replaces a preview that is still being worked out
  const show = async () => {
    const mine = ++turn;
    out.replaceChildren();
    if (read.unit == null) {
      out.append(h('div', { class: 'field' }, h('label', { text: t('import.unit') }), segmented({ label: t('import.unit'), value: unit ?? '', onChange: (v) => { unit = v; show(); }, options: [{ value: 'kg', label: t('import.unit.kg') }, { value: 'lb', label: t('import.unit.lb') }] }), h('p', { class: 'row-sub', text: t('import.unit.hint') })));
      if (!unit) return;
    }
    const { matches, res } = build();
    if (res.workouts.length) { // security nightly 2026-12-25: only what the account copy has room for
      let fit;
      try { fit = await fitImport(await collectData(), res.workouts, lib.byId); }
      catch { if (mine === turn) out.append(h('p', { class: 'import-note', text: t('import.failed') })); return; }
      if (mine !== turn) return;
      if (!fit.workouts.length) { out.append(h('p', { class: 'import-note', text: t('import.nofit') })); return; }
      if (fit.dropped) Object.assign(res, { workouts: fit.workouts, cut: res.cut + fit.dropped, sets: fit.workouts.reduce((n, w) => n + w.entries.reduce((m, e) => m + e.sets.length, 0), 0), first: Math.min(...fit.workouts.map((w) => w.startedMs)), last: Math.max(...fit.workouts.map((w) => w.startedMs)) });
    }
    if (!res.workouts.length) { out.append(h('p', { class: 'import-note', text: res.cut || known.size ? t('import.nothing.new') : t('import.nothing') })); return; }
    const names = [...matches].filter(([, m]) => m).map(([n, m]) => ({ n, ex: lib.byId[m.id] })).filter((x) => x.ex);
    out.append(
      h('p', { class: 'import-sum', text: t('import.sum', { w: formatNum(res.workouts.length, 0), s: formatNum(res.sets, 0), a: day(res.first), b: day(res.last) }) }),
      res.cut ? h('p', { class: 'row-sub', text: t('import.cut', { n: formatNum(res.cut, 0) }) }) : null,
      res.unmatched.length ? h('details', { class: 'import-skip' }, h('summary', { text: t('import.skipped', { n: formatNum(res.unmatched.length, 0), s: formatNum(res.skippedSets, 0) }) }),
        h('ul', {}, res.unmatched.slice(0, 40).map((u) => h('li', { dir: 'auto', text: `${u.name} · ${formatNum(u.sets, 0)}` })))) : null,
      names.length ? h('details', { class: 'import-skip' }, h('summary', { text: t('import.matched', { n: formatNum(names.length, 0) }) }),
        h('ul', {}, names.slice(0, 60).map((x) => h('li', { dir: 'auto', text: `${x.n} → ${exName(x.ex)}` })))) : null,
      h('p', { class: 'row-sub', text: t('import.rank') }),
      button({ label: t('import.go', { w: formatNum(res.workouts.length, 0) }), block: true, onClick: async () => {
        if (busy) return; busy = true;
        try { const n = await importWorkouts(res.workouts); sh.close(); showToast({ message: t('import.done', { n: formatNum(n, 0) }), duration: 6000 }); }
        catch { busy = false; showToast({ message: t('import.failed') }); }
      } }));
  };

  file.addEventListener('change', async () => {
    out.replaceChildren(); read = null; unit = null; turn++;
    const f = file.files?.[0];
    if (!f) return;
    if (f.size > MAX_BYTES) { out.append(h('p', { class: 'import-note', text: t('import.big') })); return; }
    let text;
    try { text = await f.text(); } catch { out.append(h('p', { class: 'import-note', text: t('import.failed') })); return; }
    const r = readHistory(text);
    if (r.error) { out.append(h('p', { class: 'import-note', text: t(r.error === 'size' ? 'import.big' : 'import.format') })); return; }
    read = r; unit = r.unit; known = await knownWorkoutIds();
    show();
  });
}
