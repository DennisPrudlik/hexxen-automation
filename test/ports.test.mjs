import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PORT_LIST, PORTS, GOODS, ZONES, RIVERS, stagesBetween, findPort, buyFactor, sellFactor, goodsFor} from '../scripts/sea-ports.mjs';

test('the gazetteer is consistent', () => {
  assert.equal(new Set(PORT_LIST.map((p) => p.key)).size, PORT_LIST.length);
  for (const p of PORT_LIST) {
    assert.ok([-5, -3, 0, 3, 5].includes(p.size), p.key);
    assert.ok(p.zone ? ZONES[p.zone] : RIVERS[p.river], p.key);
    for (const g of [...p.exports, ...p.imports]) assert.ok(GOODS[g] && g !== 'mixed', `${p.key}: ${g}`);
    assert.equal(p.exports.filter((g) => p.imports.includes(g)).length, 0, p.key);
  }
  // every good is sold somewhere and wanted somewhere
  for (const g of Object.keys(GOODS).filter((k) => k !== 'mixed')) {
    assert.ok(PORT_LIST.some((p) => p.exports.includes(g)), `nobody sells ${g}`);
    assert.ok(PORT_LIST.some((p) => p.imports.includes(g)), `nobody wants ${g}`);
  }
});

test('stages follow the examples of the book', () => {
  assert.equal(stagesBetween('thessaloniki', 'athen'), 1);
  assert.equal(stagesBetween('athen', 'konstantinopel'), 2);
  assert.equal(stagesBetween('venedig', 'alexandria'), 3);
  assert.equal(stagesBetween('gibraltar', 'famagusta'), 4);
  assert.equal(stagesBetween('gibraltar', 'newyork'), 5);
  assert.equal(stagesBetween('koeln', 'duisburg'), 1);
  assert.equal(stagesBetween('koeln', 'kleve'), 2);
  assert.equal(stagesBetween('basel', 'koeln'), 3);
  assert.equal(stagesBetween('koeln', 'basel'), 4);
  assert.equal(stagesBetween('venedig', 'venedig'), 0);
  for (const a of PORT_LIST) for (const b of PORT_LIST) if (a !== b) assert.ok(stagesBetween(a, b) >= 1 && stagesBetween(a, b) <= 5, `${a.key}-${b.key}`);
});

test('ports are found by name', () => {
  assert.equal(findPort('Venedig'), PORTS.venedig);
  assert.equal(findPort('venice'), PORTS.venedig);
  assert.equal(findPort('köln'), PORTS.koeln);
  assert.equal(findPort('konstant'), PORTS.konstantinopel);
  assert.equal(findPort('nowhere at all'), null);
});

test('prices lean on what a port makes and wants', () => {
  assert.equal(buyFactor(PORTS.venedig, 'glass'), 0.8);
  assert.equal(buyFactor(PORTS.venedig, 'mixed'), 1);
  assert.equal(sellFactor(PORTS.konstantinopel, 'glass'), 1.2);
  assert.equal(sellFactor(PORTS.dresden, 'glass'), 0.8);
  assert.equal(sellFactor(PORTS.bergen, 'glass'), 1);
  assert.equal(sellFactor(null, 'glass'), 1);
  assert.deepEqual(goodsFor(PORTS.bordeaux), ['wine', 'mixed']);
});
