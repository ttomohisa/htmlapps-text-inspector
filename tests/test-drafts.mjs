import assert from 'node:assert/strict';
import test from 'node:test';
import { harness } from './inspection-harness.mjs';

const key = 'browser-kitty:text-inspector:v1';
const reload = ({ storage, session }) => harness({ storage, session });
const hide = h => {
  h.document.hidden = true;
  h.document.dispatch('visibilitychange');
};
const pagehide = h => h.context.window.dispatch('pagehide');

function blockWrites(storage) {
  const set = storage.set;
  storage.set = function (name, value) {
    if (name === key) throw new Error('Storage full');
    return set.call(this, name, value);
  };
  return () => { storage.set = set; };
}

for (const flush of [hide, pagehide]) {
  test(`${flush.name} flushes recent input, retries failed saves and leaves idle tabs alone`, () => {
    const h = harness({ text: 'old' });
    h.edit('reload-now-保存');
    flush(h);
    assert.equal(reload(h).els.input.value, 'reload-now-保存');
    const unblock = blockWrites(h.storage);
    h.edit('not saved yet');
    h.advance(350);
    assert.equal(h.els.draftWarning.hidden, false);
    assert.equal(h.els.saved.textContent, '');
    unblock();
    flush(h);
    assert.equal(h.storage.get(key), 'not saved yet');
    assert.equal(h.els.draftWarning.hidden, true);
    assert.equal(h.session.size, 0);
    h.storage.set(key, 'newer in another tab');
    flush(h);
    h.advance(1000);
    assert.equal(h.storage.get(key), 'newer in another tab');
  });
}

test('failed saves survive same-tab reload, export the latest text and clear on successful retry', async () => {
  const h = harness({ text: 'previous-saved' });
  const unblock = blockWrites(h.storage);
  h.edit('first attempt');
  h.advance(350);
  assert.equal(h.context.window.dispatch('beforeunload').defaultPrevented, true);
  const latest = 'unsaved-new-text\n日本語\u200b  ';
  h.edit(latest);
  pagehide(h);
  const next = reload(h);
  assert.equal(next.els.input.value, latest);
  assert.equal(next.storage.get(key), 'previous-saved');
  assert.equal(next.els.draftWarning.hidden, false);
  assert.match(next.els.draftMessage.textContent, /Could not save/);
  next.els.language.click();
  assert.match(next.els.draftMessage.textContent, /保存できません/);
  assert.equal(next.els.downloadDraft.textContent, 'TXT保存');
  next.els.downloadDraft.click();
  assert.equal(await next.downloads[0].blob.text(), latest);
  assert.equal(next.els.draftWarning.hidden, false);
  next.els.retryDraft.click();
  assert.equal(next.document.activeElement, next.els.retryDraft);
  unblock();
  next.els.retryDraft.click();
  assert.equal(next.document.activeElement, next.els.input);
  assert.equal(next.els.draftWarning.hidden, true);
  assert.equal(next.storage.get(key), latest);
  assert.equal(next.session.size, 0);
  assert.equal(next.context.window.dispatch('beforeunload').defaultPrevented, false);
  next.storage.set(key, 'saved elsewhere');
  assert.equal(reload(next).els.input.value, 'saved elsewhere');
});

test('an unsaved clear stays empty on reload and saves when storage recovers', () => {
  const h = harness({ text: 'previous' });
  const unblock = blockWrites(h.storage);
  h.edit('');
  assert.equal(h.context.window.dispatch('beforeunload').defaultPrevented, true);
  assert.equal(reload(h).els.input.value, '');
  unblock();
  const next = reload(h);
  assert.equal(next.els.input.value, '');
  assert.equal(next.storage.get(key), '');
  assert.equal(next.els.draftWarning.hidden, true);
  assert.equal(next.session.size, 0);
});

test('when both stores refuse writes, the unload guard and TXT export still protect the editor', async () => {
  const h = harness();
  blockWrites(h.storage);
  h.context.sessionStorage.setItem = () => { throw new Error('Blocked'); };
  h.edit('memory only');
  h.advance(350);
  hide(h);
  assert.equal(h.context.window.dispatch('beforeunload').defaultPrevented, true);
  assert.equal(h.els.input.value, 'memory only');
  assert.equal(h.els.draftWarning.hidden, false);
  h.els.downloadDraft.click();
  assert.equal(await h.downloads[0].blob.text(), 'memory only');
});

test('a stale editor keeps its version across reload and can explicitly load the shared draft', async () => {
  const a = harness({ text: 'original' });
  const b = harness({ storage: a.storage });
  a.edit('newer in A');
  a.advance(350);
  b.edit('edited in B');
  b.advance(350);
  assert.match(b.els.draftMessage.textContent, /Another tab/);
  assert.equal(b.els.loadDraft.hidden, false);
  assert.equal(b.els.retryDraft.hidden, true);
  hide(b);
  pagehide(b);
  assert.equal(reload(a).els.input.value, 'newer in A');
  const next = reload(b);
  assert.equal(next.els.input.value, 'edited in B');
  assert.equal(next.els.draftWarning.hidden, false);
  next.els.language.click();
  assert.match(next.els.draftMessage.textContent, /別のタブ/);
  next.els.downloadDraft.click();
  assert.equal(await next.downloads[0].blob.text(), 'edited in B');
  next.els.loadDraft.click();
  next.els.confirmCancel.click();
  await Promise.resolve();
  assert.equal(next.els.input.value, 'edited in B');
  assert.equal(next.els.draftWarning.hidden, false);
  next.els.loadDraft.click();
  a.edit('latest while confirming');
  a.advance(350);
  next.els.confirmAccept.click();
  await Promise.resolve();
  assert.equal(next.els.input.value, 'latest while confirming');
  assert.equal(next.els.draftWarning.hidden, true);
  assert.equal(next.session.size, 0);
  next.edit('continued in B');
  next.advance(350);
  assert.equal(a.storage.get(key), 'continued in B');
});

test('recovery remembers the original base if another tab saved during an outage', () => {
  const h = harness({ text: 'old' });
  const unblock = blockWrites(h.storage);
  h.edit('my draft');
  h.advance(350);
  unblock();
  h.storage.set(key, 'other draft');
  const next = reload(h);
  assert.equal(next.els.input.value, 'my draft');
  assert.match(next.els.draftMessage.textContent, /Another tab/);
  assert.equal(next.storage.get(key), 'other draft');
  next.edit('other draft');
  next.advance(350);
  assert.equal(next.els.draftWarning.hidden, true, 'identical edits need no overwrite');
  assert.equal(next.session.size, 0);
});

test('if only the edited text fits in the tab, recovery never guesses which base to overwrite', () => {
  const h = harness({ text: 'previous'.repeat(100) });
  const unblock = blockWrites(h.storage);
  const write = h.context.sessionStorage.setItem;
  h.context.sessionStorage.setItem = (name, value) => {
    if (value.length > 100) throw new Error('Storage full');
    write(name, value);
  };
  h.edit('keep this text');
  pagehide(h);
  unblock();
  h.storage.set(key, 'newer in another tab');
  const next = reload(h);
  assert.equal(next.els.input.value, 'keep this text');
  assert.equal(next.storage.get(key), 'newer in another tab');
  assert.equal(next.els.loadDraft.hidden, false);
});

test('a denied lock request still checks the shared draft before writing', async () => {
  const h = harness({ text: 'original' });
  h.context.navigator.locks = { request: () => Promise.reject(new Error('Unavailable')) };
  h.edit('mine');
  await Promise.resolve();
  h.storage.delete(key);
  h.advance(350);
  assert.equal(h.storage.has(key), false);
  assert.equal(h.els.input.value, 'mine');
  assert.equal(h.els.loadDraft.hidden, false);
});

test('a delayed lock response cannot invalidate a completed pagehide flush', () => {
  const h = harness();
  let queued;
  h.context.navigator.locks = { request(name, options, run) { queued = run; return Promise.resolve(); } };
  h.edit('new text');
  pagehide(h);
  assert.equal(h.storage.get(key), 'new text');
  queued(null);
  h.edit('newer text');
  pagehide(h);
  assert.equal(h.storage.get(key), 'newer text');
  assert.equal(h.els.draftWarning.hidden, true);
});

test('simultaneous exit saves cannot both overwrite the same base while one tab holds the lock', async () => {
  const a = harness({ text: 'initial' });
  const b = harness({ storage: a.storage });
  let released = false;
  a.context.navigator.locks = { request: (name, options, run) => run({}).then(() => { released = true; }) };
  b.context.navigator.locks = { request: (name, options, run) => run(null) };
  a.edit('first');
  a.edit('final A');
  b.edit('final B');
  pagehide(b);
  assert.equal(b.storage.get(key), 'initial');
  assert.equal(b.els.loadDraft.hidden, false);
  assert.equal(reload(b).els.input.value, 'final B');
  assert.equal(b.storage.get(key), 'initial');
  pagehide(a);
  await Promise.resolve();
  assert.equal(released, true);
  assert.equal(b.storage.get(key), 'final A');
  assert.equal(reload(b).els.input.value, 'final B');
});
