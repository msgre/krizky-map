import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';

globalThis.document = { querySelectorAll: () => [] };
await import('../../krizky_map/assets/krizky-map/map.js');
const { watchFilters } = globalThis.krizkyMapPure;

const update = (...slugs) => ({ filteredRecords: slugs.map((slug) => ({ slug })) });

// Totéž dělá publishUpdate() v krizky-filters.
function publish(detail) {
  globalThis.krizkyFilters = { lastUpdate: detail };
  dispatch(detail);
}
function dispatch(detail) {
  globalThis.document.dispatchEvent(new CustomEvent('krizky-filters:update', { detail }));
}

let seen;
beforeEach(() => {
  globalThis.document = new EventTarget();
  delete globalThis.krizkyFilters;
  seen = [];
});

test('watchFilters: mapa se spustí dřív než filtry', () => {
  watchFilters((u) => seen.push(u));
  assert.deepEqual(seen, []);
  publish(update('a'));
  publish(update('a', 'b'));
  assert.deepEqual(seen, [update('a'), update('a', 'b')]);
});

test('watchFilters: filtry proběhnou dřív, než se mapa spustí', () => {
  publish(update('a'));
  publish(update('b'));
  watchFilters((u) => seen.push(u));
  assert.deepEqual(seen, [update('b')]);
  publish(update());
  assert.deepEqual(seen, [update('b'), update()]);
});

test('watchFilters: starší krizky-filters posílá jen událost', () => {
  watchFilters((u) => seen.push(u));
  dispatch(update('a'));
  assert.deepEqual(seen, [update('a')]);
});

test('watchFilters: bez krizky-filters se nic nevolá', () => {
  watchFilters((u) => seen.push(u));
  assert.deepEqual(seen, []);
});
