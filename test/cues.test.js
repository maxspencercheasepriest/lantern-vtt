// GM cues (shared/cues.js) and the Hue driver (lights.js) with a pretend bridge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { comboOf, cleanCombo, comboLabel, clashOf, worksWhileTyping, cleanCue, cleanCues, cleanLook, hexToXy, hueBri, ACTIONS, LOOKS, FX } from '../shared/cues.js';
import { HueLights } from '../lights.js';

test('key combos: built from the key’s place, tidied, labelled', () => {
  assert.equal(comboOf({ code: 'Digit1', ctrlKey: true, altKey: true }), 'Ctrl+Alt+Digit1');
  assert.equal(comboOf({ code: 'KeyA', shiftKey: true, metaKey: true }), 'Shift+Meta+KeyA');
  assert.equal(comboOf({ code: 'ShiftLeft', shiftKey: true }), '', 'a modifier on its own is not a combo');
  assert.equal(comboOf({ code: 'F13' }), 'F13');
  assert.equal(cleanCombo('Alt+Ctrl+KeyP'), 'Ctrl+Alt+KeyP', 'modifiers in a fixed order');
  assert.equal(cleanCombo('Ctrl+<script>'), '');
  assert.equal(cleanCombo('Ctrl+ShiftLeft'), '');
  assert.equal(comboLabel('Ctrl+Alt+Digit1'), 'Ctrl + Alt + 1');
  assert.equal(comboLabel('Meta+Alt+KeyL', { mac: true }), '⌘ + ⌥ + L');
  assert.equal(comboLabel('Numpad7'), 'Num 7');
  assert.ok(clashOf('KeyM').includes('Measure'));
  assert.ok(clashOf('Ctrl+KeyD'));
  assert.equal(clashOf('Ctrl+Alt+Digit1'), '');
  assert.ok(worksWhileTyping('F15') && worksWhileTyping('Ctrl+Alt+KeyP'));
  assert.ok(!worksWhileTyping('KeyP') && !worksWhileTyping('Shift+KeyP') && !worksWhileTyping('F5'));
});

test('cues are cleaned: unknown actions dropped, looks clamped, one cue per key', () => {
  const c = cleanCue({ name: '  Tavern <b>', keys: 'Ctrl+Alt+Digit1', actions: [
    { type: 'music.play', track: 'abc123' }, { type: 'rm -rf' }, { type: 'lights.look', color: 'red', bri: 400, fx: 'disco', fade: 99 },
    { type: 'lights.flash', color: '#FF0000', screen: false },
  ] }, () => 'id000001');
  assert.equal(c.name, 'Tavern b');
  assert.equal(c.id, 'id000001');
  assert.equal(c.actions.length, 3);
  assert.deepEqual(c.actions[1], { type: 'lights.look', color: '#ffb347', bri: 100, fx: 'none', fade: 10, screen: true });
  assert.deepEqual(c.actions[2], { type: 'lights.flash', color: '#ff0000', screen: false });
  const list = cleanCues([{ id: 'aaaa1', keys: 'F13' }, { id: 'bbbb2', keys: 'F13' }]);
  assert.equal(list[0].keys, 'F13');
  assert.equal(list[1].keys, '', 'a key never does two things');
  for (const l of LOOKS) assert.ok(FX[l.fx] && /^#[0-9a-f]{6}$/.test(l.color), l.name);
  for (const a of Object.values(ACTIONS)) assert.ok(a.label && a.group);
});

test('colours become Hue xy and brightness', () => {
  const [rx, ry] = hexToXy('#ff0000');
  assert.ok(rx > 0.68 && ry < 0.32, 'red sits at the red corner');
  const [bx, by] = hexToXy('#0000ff');
  assert.ok(bx < 0.2 && by < 0.1, 'blue');
  assert.deepEqual(hexToXy('#000000'), [0.3227, 0.329]);
  assert.equal(hueBri(0), 0);
  assert.equal(hueBri(100), 254);
  assert.equal(hueBri(1), 3);
  assert.equal(cleanLook({ bri: -5 }).bri, 0);
});

/** A pretend bridge: records requests, needs its button pressed before it gives a key. */
function fakeBridge() {
  const calls = [];
  const bridge = { pressed: false, calls };
  bridge.request = async (method, url, body) => {
    calls.push({ method, url, body });
    if (method === 'POST' && url.endsWith('/api')) return bridge.pressed ? [{ success: { username: 'key123' } }] : [{ error: { type: 101, description: 'link button not pressed' } }];
    if (method === 'GET' && url.endsWith('/lights')) return { 1: { name: 'Lounge lamp', state: { on: true, xy: [0.3, 0.3] } }, 2: { name: 'Hall', state: { on: false } } };
    if (method === 'PUT') return [{ success: {} }];
    return [];
  };
  return bridge;
}

test('Hue: pair after the button, pick lights, set a look, effects run and stop', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-hue-'));
  try {
    const b = fakeBridge();
    const hue = new HueLights(dir, { request: b.request });
    assert.equal(hue.ready, false);
    await assert.rejects(hue.pair('nonsense'), /address/);
    await assert.rejects(hue.pair('192.168.1.20'), /Press the round button/);
    b.pressed = true;
    const st = await hue.pair('192.168.1.20');
    assert.ok(st.paired);
    assert.deepEqual(st.lights, ['1', '2'], 'every light is used to start with');
    assert.equal(st.found[1].color, false, 'white-only bulbs are marked');
    // remembered across restarts
    assert.equal(new HueLights(dir, { request: b.request }).ready, true);

    hue.choose(['1']);
    b.calls.length = 0;
    await hue.look({ color: '#ff0000', bri: 50, fx: 'none', fade: 2 });
    const put = b.calls.find((c) => c.method === 'PUT');
    assert.equal(put.url, '192.168.1.20/api/key123/lights/1/state');
    assert.equal(put.body.bri, 127);
    assert.equal(put.body.transitiontime, 20);
    assert.ok(put.body.on && put.body.xy[0] > 0.6);
    assert.equal(b.calls.filter((c) => c.method === 'PUT').length, 1, 'only the chosen light');

    await hue.look({ color: '#ff9a3c', bri: 60, fx: 'flicker', fade: 0 });
    b.calls.length = 0;
    await new Promise((r) => setTimeout(r, 700));
    assert.ok(b.calls.filter((c) => c.method === 'PUT').length >= 1, 'flicker keeps sending');
    await hue.off();
    b.calls.length = 0;
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(b.calls.length, 0, 'off stops the effect');

    await hue.look({ bri: 0 });
    hue.forget();
    assert.equal(hue.ready, false);
    hue.stop();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Hue: a forgotten key says so', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-hue-'));
  try {
    fs.writeFileSync(path.join(dir, 'lights.json'), JSON.stringify({ bridge: '10.0.0.2', user: 'old', lights: ['1'] }));
    const hue = new HueLights(dir, { request: async () => [{ error: { type: 1, description: 'unauthorized user' } }] });
    await assert.rejects(hue.refresh(), /pair it again/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
