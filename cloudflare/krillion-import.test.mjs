import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { parseProgress } from '../krillion/engine.js';

const app = readFileSync(new URL('../krillion/app.js', import.meta.url), 'utf8');
const start = app.indexOf("$('import-progress').addEventListener('change'");
const end = app.indexOf("$('nav-count')", start);
assert.ok(start >= 0 && end > start, 'Find the actual backup import listener');

function importFixture() {
  const input = { value: '', files: [] };
  const saved = [];
  const notices = [];
  let handleImport;
  const context = vm.createContext({
    $: () => ({ addEventListener(name, listener) { handleImport = listener; } }),
    parseProgress,
    progress: parseProgress(null),
    session: null,
    storageReady: true,
    saveProgress: () => saved.push(context.progress.totalXP),
    showNotice: notice => notices.push(notice),
    updateStats() {},
    showView() {},
  });
  vm.runInContext('let progressImportRequest = 0;\n' + app.slice(start, end), context);

  function select(name) {
    let resolve, reject;
    const contents = new Promise((yes, no) => { resolve = yes; reject = no; });
    input.value = name;
    input.files = [{ size: 100, text: () => contents }];
    return {
      done: handleImport({ target: input }),
      resolve: xp => resolve(JSON.stringify({ version: 1, cards: {}, totalXP: xp })),
      reject,
    };
  }

  return { select, input, saved, notices };
}

test('an older backup completing after the newest selection cannot overwrite progress', async () => {
  const app = importFixture();
  const older = app.select('older.json');
  const newer = app.select('newer.json');
  newer.resolve(200);
  await newer.done;
  older.resolve(100);
  await older.done;
  assert.deepEqual(app.saved, [200]);
  assert.equal(app.notices.length, 1);
});

test('a superseded file error cannot dismiss the current picker or show a stale warning', async () => {
  const app = importFixture();
  const older = app.select('older.json');
  const newer = app.select('newer.json');
  older.reject(new Error('Old file was removed'));
  await older.done;
  assert.equal(app.input.value, 'newer.json');
  assert.deepEqual(app.notices, []);
  newer.resolve(200);
  await newer.done;
  assert.equal(app.input.value, '');
  assert.deepEqual(app.saved, [200]);
});
