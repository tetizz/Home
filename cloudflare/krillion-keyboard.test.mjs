import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../krillion/app.js', import.meta.url), 'utf8');
const start = source.indexOf("document.addEventListener('keydown'");
const end = source.indexOf("$('leave-session').addEventListener", start);
assert.ok(start >= 0 && end > start);

function fixture() {
  let onKeydown;
  let advances = 0;
  class Element {
    constructor(tag, parent = null) { this.tag = tag; this.parent = parent; }
    closest(selector) {
      return selector.split(',').map(value => value.trim()).includes(this.tag)
        ? this : this.parent?.closest(selector) || null;
    }
  }
  const nextButton = new Element('button');
  const context = vm.createContext({
    document: { addEventListener(event, handler) { assert.equal(event, 'keydown'); onKeydown = handler; } },
    HTMLElement: Element,
    currentView: 'session', session: { graded: true },
    $: id => { assert.equal(id, 'next-button'); return nextButton; },
    nextQuestion: () => { advances++; },
  });
  vm.runInContext(source.slice(start, end), context);
  return {
    Element,
    nextButton,
    dispatch(target, options = {}) {
      const event = { key: 'Enter', repeat: false, target, prevented: false,
        preventDefault() { this.prevented = true; }, ...options };
      onKeydown(event);
      return { prevented: event.prevented, advances };
    },
  };
}

test('Enter preserves native activation for buttons and their child elements after grading', () => {
  const f = fixture();
  const leaveButton = new f.Element('button');
  for (const target of [leaveButton, new f.Element('span', leaveButton), f.nextButton,
    new f.Element('button'), new f.Element('a'), new f.Element('summary')]) {
    assert.deepEqual(f.dispatch(target), { prevented: false, advances: 0 });
  }
});

test('Enter on the session background advances once while repeated keydown is ignored', () => {
  const f = fixture();
  const background = new f.Element('div');
  assert.deepEqual(f.dispatch(background), { prevented: true, advances: 1 });
  assert.deepEqual(f.dispatch(background, { repeat: true }), { prevented: false, advances: 1 });
});
