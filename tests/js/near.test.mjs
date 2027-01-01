import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

globalThis.document = { querySelectorAll: () => [] };
await import('../../krizky_map/assets/krizky-map/map.js');
const { whenNear } = globalThis.krizkyMapPure;

const el = {};
let observers, page, runs;
beforeEach(() => {
  observers = [];
  page = new EventTarget();
  runs = 0;
  globalThis.addEventListener = page.addEventListener.bind(page);
  globalThis.removeEventListener = page.removeEventListener.bind(page);
  globalThis.IntersectionObserver = class {
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe(target) {
      this.target = target;
    }
    disconnect() {
      this.target = null;
    }
  };
});
const run = () => runs++;
const scroll = (isIntersecting) => observers[0].callback([{ isIntersecting }]);

test('whenNear: čeká, až se prvek přiblíží', () => {
  whenNear(el, run);
  assert.equal(observers[0].target, el);
  scroll(false);
  assert.equal(runs, 0);
  scroll(true);
  assert.equal(runs, 1);
  assert.equal(observers[0].target, null);
  page.dispatchEvent(new Event('beforeprint'));
  assert.equal(runs, 1);
});

test('whenNear: tisk nečeká na dorolování', () => {
  whenNear(el, run);
  page.dispatchEvent(new Event('beforeprint'));
  page.dispatchEvent(new Event('beforeprint'));
  assert.equal(runs, 1);
  assert.equal(observers[0].target, null);
});

test('whenNear: bez IntersectionObserver hned', () => {
  delete globalThis.IntersectionObserver;
  whenNear(el, run);
  assert.equal(runs, 1);
});
