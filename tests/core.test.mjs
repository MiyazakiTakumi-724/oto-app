import test from 'node:test';
import assert from 'node:assert/strict';

import { project, rubberband, stepSpring } from '../js/spring.js';
import { clampForDarkBackdrop, contrastRatio, hashColor } from '../js/theme.js';
import * as fx from '../js/fx.js';

test('spring.js: project() computes Apple exponential decay projection', () => {
  assert.equal(project(0), 0);
  const pos = project(1000, 0.998);
  assert.ok(Math.abs(pos - 499) < 0.01);
  assert.ok(project(-800, 0.998) < 0);
});

test('spring.js: rubberband() is monotonic and strictly bounded by dimension * constant', () => {
  const dim = 300;
  const k = 0.55;
  const a = rubberband(50, dim, k);
  const b = rubberband(200, dim, k);
  const c = rubberband(5000, dim, k);
  assert.ok(a > 0 && b > a && c > b);
  assert.ok(c < dim);
  assert.ok(rubberband(-100, dim, k) < 0);
});

test('spring.js: stepSpring() critically damped settles without overshoot', () => {
  let state = { value: 0, velocity: 0 };
  let maxVal = 0;
  let done = false;
  for (let i = 0; i < 120; i++) {
    const next = stepSpring(state, 100, { damping: 1.0, response: 0.35, dt: 1 / 60 });
    state = { value: next.value, velocity: next.velocity };
    maxVal = Math.max(maxVal, state.value);
    if (next.done) {
      done = true;
      break;
    }
  }
  assert.equal(done, true);
  assert.equal(state.value, 100);
  assert.ok(maxVal <= 100.5, `expected no significant overshoot, got ${maxVal}`);
});

test('spring.js: stepSpring() under-damped overshoots target and preserves initial velocity direction', () => {
  const first = stepSpring({ value: 0, velocity: 1200 }, 0, { damping: 0.75, response: 0.35, dt: 1 / 60 });
  assert.ok(first.value > 0, 'positive initial velocity moves positive first');

  let state = { value: 0, velocity: 0 };
  let maxVal = 0;
  for (let i = 0; i < 120; i++) {
    const next = stepSpring(state, 100, { damping: 0.7, response: 0.35, dt: 1 / 60 });
    state = { value: next.value, velocity: next.velocity };
    maxVal = Math.max(maxVal, state.value);
    if (next.done) break;
  }
  assert.ok(maxVal > 102, `expected overshoot > 102, got ${maxVal}`);
  assert.equal(state.value, 100);
});

test('theme.js: clampForDarkBackdrop() guarantees WCAG AA contrast for white and muted text', () => {
  const primaryText = { r: 245, g: 245, b: 247 };
  const mutedText = { r: 158, g: 158, b: 168 };
  const extremeInputs = [
    { r: 255, g: 255, b: 255 },
    { r: 0, g: 0, b: 0 },
    { r: 255, g: 255, b: 0 },
    { r: 0, g: 120, b: 255 },
    { r: 255, g: 40, b: 140 },
    { r: 100, g: 255, b: 180 },
  ];
  for (const input of extremeInputs) {
    const themed = clampForDarkBackdrop(input);
    const whiteContrast = contrastRatio(primaryText, themed.bgRgb);
    const mutedContrast = contrastRatio(mutedText, themed.bgRgb);
    assert.ok(whiteContrast >= 7.0, `primary contrast ${whiteContrast} < 7.0 for ${JSON.stringify(input)}`);
    assert.ok(mutedContrast >= 4.5, `muted contrast ${mutedContrast} < 4.5 for ${JSON.stringify(input)}`);
  }
});

test('theme.js: hashColor() is deterministic', () => {
  const a = hashColor('Night Dancer - imase');
  const b = hashColor('Night Dancer - imase');
  const c = hashColor('Different Song');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('fx.js: eqResponseAt() returns 0dB when flat and boosts target band accurately', () => {
  assert.equal(fx.eqResponseAt([0, 0, 0, 0, 0], 1000), 0);
  const bassBoosted = fx.eqResponseAt([10, 0, 0, 0, 0], 80);
  const trebleOnBassBoost = fx.eqResponseAt([10, 0, 0, 0, 0], 10000);
  assert.ok(bassBoosted > 4, `expected positive gain at 80Hz, got ${bassBoosted}`);
  assert.ok(Math.abs(trebleOnBassBoost) < 0.5, `expected near-0 gain at 10kHz, got ${trebleOnBassBoost}`);
});

test('fx.js: settings, updates, new effects, bypass, and reset behave consistently', () => {
  fx.reset();
  assert.equal(fx.settings.reverbType, 'hall');
  assert.equal(fx.settings.bassBoost, 0);
  assert.equal(fx.settings.warmth, 0);
  assert.equal(fx.settings.balance, 0);
  assert.equal(fx.settings.mono, false);
  assert.equal(fx.settings.vizMode, 'off');
  assert.equal(fx.hasEffects(), false);

  fx.update({ bassBoost: 45, warmth: 30, reverbType: 'cathedral', reverb: 40, vizMode: 'orb' });
  assert.equal(fx.settings.bassBoost, 45);
  assert.equal(fx.settings.warmth, 30);
  assert.equal(fx.settings.reverbType, 'cathedral');
  assert.equal(fx.settings.visualizer, true);
  assert.equal(fx.hasEffects(), true);
  assert.equal(fx.needsGraph(), true);

  fx.update({ bassBoost: 0, warmth: 0, reverb: 0, vizMode: 'off', mono: true });
  assert.equal(fx.hasEffects(), true);
  assert.equal(fx.needsGraph(), true);

  fx.setBypass(true);
  assert.equal(fx.playbackRate(), 1);
  fx.setBypass(false);

  fx.reset();
  assert.equal(fx.settings.mono, false);
  assert.equal(fx.settings.vizMode, 'off');
  assert.equal(fx.settings.visualizer, false);
  assert.equal(fx.hasEffects(), false);
});
