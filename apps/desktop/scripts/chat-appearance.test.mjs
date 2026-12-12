import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, statSync } from 'node:fs';
import { parseZoom, stepZoom, clampZoom, consumeZoomWheel } from '../src/app/studio/zoom-model.ts';
import { petMood, heroPetMood, HERO_PET_TIMING } from '../src/app/studio/pet-mood.ts';
const read = (file) => readFileSync(new URL(`../src/app/${file}`, import.meta.url), 'utf8');
test('zoom defaults, persisted values and clamped discrete steps', () => {
  assert.equal(parseZoom(null), 1); assert.equal(parseZoom('broken'), 1); assert.equal(parseZoom(''), 1);
  assert.equal(parseZoom('1.25'), 1.25); assert.equal(clampZoom(Infinity), 1);
  assert.equal(stepZoom(1, -1), .9); assert.equal(stepZoom(1, 1), 1.1);
  assert.equal(stepZoom(.5, -1), .5); assert.equal(stepZoom(2, 1), 2);
  assert.equal(parseZoom('9'), 2); assert.equal(parseZoom('.1'), .5);
});
test('status is derived from actual runtime states', () => {
  assert.equal(petMood(undefined, false), 'ready'); assert.equal(petMood(undefined, true), 'thinking');
  assert.equal(petMood('running', true), 'working'); assert.equal(petMood('completed', false), 'success');
  assert.equal(petMood('failed_provider', false), 'error'); assert.equal(petMood('blocked', false), 'error');
  assert.equal(petMood('needs_approval', true), 'waiting'); assert.equal(petMood('completed', true), 'thinking');
});
test('decorative canvas unmounts outside the welcome state', () => {
  const app = read('App.tsx'); const hex = read('studio/HexGlow.tsx');
  assert.match(app, /const showWelcomeBackdrop = !runtimeSession && !agentBusy && !overviewOpen && !filesOpen && !projectPage/);
  assert.match(app, /showWelcomeBackdrop \? <HexGlow size=\{38\}/);
  assert.match(hex, /cancelAnimationFrame\(raf\)/); assert.match(hex, /removeEventListener\("pointermove"/);
});
test('global zoom uses the native webview, correct permission, and no nested CSS zoom', () => {
  const zoom = read('studio/useUiZoom.tsx'); const css = read('studio/studio-integration.css');
  const app = read('App.tsx');
  assert.match(zoom, /getCurrentWebview\(\)\.setZoom\(next\)/);
  assert.match(zoom, /localStorage\.setItem\(KEY, String\(next\)\)/);
  assert.match(zoom, /passive: false, capture: true/);
  assert.doesNotMatch(css + app, /--studio-chat-zoom/);
  assert.doesNotMatch(zoom, /root\.style\.transform/);
  const cap = JSON.parse(readFileSync(new URL('../src-tauri/capabilities/main.json', import.meta.url), 'utf8'));
  assert.ok(cap.permissions.includes('core:webview:allow-set-webview-zoom'));
});
test('pinch deltas accumulate; ordinary wheel direction, reversal and gesture gap are handled', () => {
  let x = consumeZoomWheel(0, -Infinity, 10, -6, 0);
  assert.deepEqual(x, {remainder:-6,direction:0});
  x = consumeZoomWheel(x.remainder, 10, 20, -18, 0); assert.equal(x.direction, 1);
  assert.equal(consumeZoomWheel(0, 20, 30, 120, 0).direction, -1);
  assert.equal(consumeZoomWheel(0, 20, 30, -3, 1).direction, 1);
  assert.equal(consumeZoomWheel(-20, 10, 20, 5, 0).remainder, 5);
  assert.equal(consumeZoomWheel(-20, 10, 500, -5, 0).remainder, -5);
  assert.equal(consumeZoomWheel(0, 10, 20, NaN, 0).direction, 0);
});
test('live mascot is in the pending and latest assistant message, historical avatars are static at 42px', () => {
  const app=read('App.tsx'), pet=read('studio/HivoPet.tsx'), css=read('studio/studio-integration.css');
  assert.match(app, /message.id === latestAssistantMessageId && !waitingForAssistant \? <HivoPet/);
  assert.match(app, /pending-assistant-entry[\s\S]{0,350}<HivoPet/);
  assert.match(app, /<BeeImage variant="avatar" size=\{42\}/);
  assert.match(pet, /IntersectionObserver/); assert.match(pet,/width=\{hero \? undefined : 42\}/);
  assert.match(css,/width: 42px; height: 42px/);
});
test('light and dark sidebar palettes differ', () => {
  const css = read('studio/studio-theme.css');
  assert.match(css, /--studio-sidebar-bg: #f1eae1/); assert.match(css, /--studio-sidebar-bg: #0c141b/);
});
test('mascot sprites fit disk budget, use finite animations and respect reduced motion', () => {
  const bytes = ['ready','thinking','success','error'].reduce((sum, name) => sum + statSync(new URL(`../public/hivo-pet/${name}.webp`, import.meta.url)).size, 0);
  assert.ok(bytes < 350 * 1024);
  const pet = read('studio/HivoPet.tsx'); assert.doesNotMatch(pet, /requestAnimationFrame|setInterval|WebGL/);
  const css = read('studio/studio-integration.css'); assert.match(css, /hivo-pet-greet \.8s ease-out 1/); assert.match(css, /prefers-reduced-motion: reduce/);
});

test('home mascot idles, gets bored, sleeps and wakes when typing or hovering', () => {
  assert.equal(heroPetMood(0, 'none'), 'ready');
  assert.equal(heroPetMood(19999, 'none'), 'ready');
  assert.equal(heroPetMood(20000, 'none'), 'bored');
  assert.equal(heroPetMood(44999, 'typing'), 'bored');
  assert.equal(heroPetMood(45000, 'none'), 'sleep');
  assert.equal(heroPetMood(0, 'typing'), 'attention');
  assert.equal(heroPetMood(0, 'hover'), 'attention');
  assert.equal(heroPetMood(HERO_PET_TIMING.attention, 'typing'), 'ready');
});
test('hero interactions are home-only and timers are cancelled when inactive', () => {
  const pet=read('studio/HivoPet.tsx'), app=read('App.tsx'), css=read('studio/studio-integration.css');
  assert.match(app, /<HivoPet hero busy=\{agentBusy\} draft=\{prompt\}/);
  assert.match(pet, /hero && previousDraft.current !== draft/);
  assert.match(pet, /if \(!hero \|\| busy \|\| inactive\) return/);
  assert.match(pet, /timers.forEach\(timer => window.clearTimeout\(timer\)\)/);
  assert.match(css, /data-hidden="true"\] \.hivo-pet-wings i/);
  for (const name of ['bored','sleep','attention']) assert.ok(statSync(new URL(`../public/hivo-pet/${name}.webp`, import.meta.url)).size < 100 * 1024);
});
