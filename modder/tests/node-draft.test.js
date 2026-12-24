// Run with: node tests/node-draft.test.js
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const records = new Map();
let prompts = [];
const pieces = new Map(), game1 = { id: 'game1', title: 'Test', game: { ver: '7.4' } };
const make = remote => vm.createContext({
  console, Date, JSON, TKB_REMOTE: remote,
  S: { gal: async () => JSON.parse(JSON.stringify(game1)) }, saveGallery: async g => { Object.assign(game1, g); },
  rpyPutJSON: async (o, id = 'piece' + pieces.size) => { pieces.set(id, JSON.stringify(o)); return id; }, rpyGetJSON: async id => id && pieces.has(id) ? JSON.parse(pieces.get(id)) : null,
  ST: { get: async (_, key) => records.get(key), put: async (_, data) => { records.set(data.id, data); } },
  confirm: msg => { prompts.push(msg); return true; },
  toast() {},
  flowPatches: async () => [],
  Blob, URL, setTimeout,
  document: { createElement: () => ({ click(){}, remove(){} }), body: { append(){} } }
});
const load = ctx => { for (const file of ['75-nodes.js', '80-modder.js', '81-node-projects.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), ctx); return ctx; };
const ctx = load(make(null)), tkb = load(make({ gid: 'game1' }));
const game = { id: 'game1', title: 'Test', game: { ver: '7.4' } };
const draft = {
  format: 'tankobon-node-draft', schema: 1, game: { title: 'Test', version: '7.4' },
  patches: [{ op:'chart', name:'start', entry:'x', nodes:[{id:'x',k:'return'}] }]
};
const importDraft = async payload => vm.runInContext('tkbImportNodeProject', ctx)(game, {
  size: JSON.stringify(payload).length,
  text: async () => JSON.stringify(payload)
});
(async () => {
  assert.equal(await importDraft(draft), true);
  assert.equal(records.get('tkb-legacy-graph-drafts:game1').patches.length, 1);
  assert.equal(prompts.length, 1);
  assert.equal(records.has('tkb-story-snapshot:game1'), false, 'import must not introduce a fake original story snapshot');
  await assert.rejects(importDraft({...draft, format:'other'}), /Not a supported/);
  await assert.rejects(importDraft({...draft, patches:[{op:'script-hack'}]}), /unsupported patch operations/);
  await assert.rejects(importDraft({...draft, patches:[{op:'chart',name:'bad',entry:'x',nodes:[{id:'x',k:'jump',next:'missing',target:'main'},{id:'x',k:'return'}]}]}), /structural error/);
  assert.equal(records.get('tkb-legacy-graph-drafts:game1').patches.length, 1, 'invalid import must not change old draft');
  // a Tankōbon game: its story and its drafts are not written into the modder's own (unencrypted) storage
  records.clear();
  assert.equal(await vm.runInContext('tkbCacheStory', tkb)('game1', { scenes: [{ n: 'start' }] }), false);
  await vm.runInContext('tkbSaveDraft', tkb)('game1', draft.patches);
  await vm.runInContext('tkbSaveDraft', tkb)('game1', [...draft.patches, ...draft.patches]);
  assert.equal(records.size, 0, 'nothing of a Tankōbon game may be kept here');
  assert.equal(pieces.size, 1, 'one piece holds the draft');
  assert.equal((await vm.runInContext('tkbDraft', tkb)('game1')).length, 2);
  assert.equal(await vm.runInContext('tkbCacheStory', ctx)('game1', { scenes: [{ n: 'start' }] }), true, 'its own games keep their story');
  console.log('10 draft tests passed');
})().catch(e => { console.error(e); process.exitCode=1; });
