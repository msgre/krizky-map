import assert from 'node:assert/strict';
import test from 'node:test';

// map.js je IIFE, bez elementů [data-map-mode] jen vystaví čisté funkce.
globalThis.document = { querySelectorAll: () => [] };
await import('../../krizky_map/assets/krizky-map/map.js');
const { srcCandidates, fetchFirst, focusFromQuery, placeFromProps } = globalThis.krizkyMapPure;

test('srcCandidates', () => {
  const cases = [
    ['/vsechna-mista.html', ['vsechna-mista']],
    ['/vsechna-mista-2.html', ['vsechna-mista-2', 'vsechna-mista']],
    ['/kategorie-kriz-13.html', ['kategorie-kriz-13', 'kategorie-kriz']],
    ['/web/mista-3.html', ['web/mista-3', 'web/mista']],
    ['/typ/hotel/', ['typ/hotel/index']],
    ['/typ/hotel/index.html', ['typ/hotel/index']],
    ['/typ/hotel/2/', ['typ/hotel/2/index', 'typ/hotel/index']],
    ['/2/', ['2/index', 'index']],
    // Slug s číslem na konci: přesný název musí být první.
    ['/stitek-rok-1950.html', ['stitek-rok-1950', 'stitek-rok']],
    ['/stitek-rok-1950-2.html', ['stitek-rok-1950-2', 'stitek-rok-1950']],
    // První stránka číslo nemá a stránky nezačínají nulou.
    ['/trasa-1.html', ['trasa-1']],
    ['/kod-007.html', ['kod-007']],
    ['/2.html', ['2']],
    ['/', ['index']],
  ];
  for (const [path, stems] of cases) {
    const expected = stems.map((s) => `/maps/${s}.geojson`);
    assert.deepEqual(srcCandidates(path), expected, path);
  }
});

function stubFetch(files) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    const body = files[url];
    return { ok: body !== undefined, status: body ? 200 : 404, json: async () => body };
  };
  return calls;
}

test('fetchFirst vrátí první existující soubor', async () => {
  const calls = stubFetch({ '/a': { id: 'a' }, '/b': { id: 'b' } });
  assert.deepEqual(await fetchFirst(['/a', '/b']), { id: 'a' });
  assert.deepEqual(calls, ['/a']);
  assert.deepEqual(await fetchFirst(['/chybi', '/b']), { id: 'b' });
});

test('fetchFirst skončí chybou, když neexistuje žádný', async () => {
  stubFetch({});
  await assert.rejects(fetchFirst(['/a', '/b']), /HTTP 404/);
});

test('focusFromQuery', () => {
  assert.deepEqual(focusFromQuery('?id=kriz-u-cesty-0a1b2c&zoom=15'), {
    slug: 'kriz-u-cesty-0a1b2c',
    zoom: 15,
  });
  assert.deepEqual(focusFromQuery('?id=kaple'), { slug: 'kaple', zoom: 16 });
  assert.deepEqual(focusFromQuery('?zoom=abc&id=kaple'), { slug: 'kaple', zoom: 16 });
  assert.equal(focusFromQuery(''), null);
  assert.equal(focusFromQuery('?id=&zoom=15'), null);
});

test('placeFromProps: výchozí jména sloupců', () => {
  const place = { name: 'Kříž', location: 'Hošťálková', subtitle: '', url: '/kriz.html' };
  const cs = { nazev: 'Kříž', umisteni: 'Hošťálková', slug: 'kriz' };
  const en = { name: 'Kříž', location: 'Hošťálková', slug: 'kriz' };
  assert.deepEqual(placeFromProps(cs, { markers: {} }), place);
  assert.deepEqual(placeFromProps(en, { markers: {} }), place);
  assert.deepEqual(placeFromProps({}, {}), { name: '', location: '', subtitle: '', url: '' });
});

test('placeFromProps: jména z konfigurace a adresa detailu', () => {
  const cfg = {
    markers: { name_field: 'title', location_field: 'town' },
    popup: { subtitle_field: 'town' },
  };
  const props = { title: 'Aqua', name: 'jiné', town: 'Brno', slug: 'aqua', _url: '/hotel/aqua/' };
  assert.deepEqual(placeFromProps(props, cfg), {
    name: 'Aqua',
    location: 'Brno',
    subtitle: 'Brno',
    url: '/hotel/aqua/',
  });
});
