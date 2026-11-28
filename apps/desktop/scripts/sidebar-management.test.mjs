import assert from 'node:assert/strict';
import test from 'node:test';
import { titleForActiveSession, visibleChats, sortProjectsForSidebar, restoreFromTrash, retainRecentSessions, mergeTitleBackfill } from '../src/app/studio/sidebar-management.ts';

const messages = [{ role: 'user', content: 'إنشاء آلة حاسبة احترافية' }];
const sessions = [
  {id:'chat-one',title:'تطبيق المستشفى',workspacePath:'C:/work/hospital'},
  {id:'chat-two',title:'آلة حاسبة',workspacePath:'C:/work/calc'},
  {id:'chat-three',title:'تصميم واجهة',workspacePath:'C:/work/calc'}
];

test('manual or previously saved titles remain stable in the active project tree', () => {
  assert.equal(titleForActiveSession('إنشاء آلة حاسبة احترافية', 'حاسبة العملاء 2026'), 'حاسبة العملاء 2026');
  assert.equal(titleForActiveSession('إنشاء آلة حاسبة احترافية', ''), 'إنشاء آلة حاسبة احترافية');
  assert.equal(titleForActiveSession('إنشاء آلة حاسبة احترافية', '{'), 'إنشاء آلة حاسبة احترافية');
});

test('trash is reversible, and project archiving does not delete chat records', () => {
  const original = structuredClone(sessions);
  assert.deepEqual(visibleChats(sessions, [], ['chat-two'], [] ).map(s=>s.id), ['chat-one','chat-three']);
  assert.deepEqual(visibleChats(sessions, [], [], ['C:/work/calc']).map(s=>s.id), ['chat-one']);
  assert.deepEqual(visibleChats(sessions, ['chat-one'], [], []).map(s=>s.id), ['chat-two','chat-three']);
  assert.deepEqual(restoreFromTrash(['chat-one','chat-two'], 'chat-one'), ['chat-two']);
  assert.deepEqual(sessions, original, 'UI trash must not mutate persistent session metadata');
});

test('pinned projects come before other projects and preserve the former ordering within each group', () => {
  const projects = [{path:'C:/a'}, {path:'C:/b'}, {path:'C:/c'}, {path:'C:/d'}];
  assert.deepEqual(sortProjectsForSidebar(projects, ['C:/c','C:/d']).map(p=>p.path), ['C:/c','C:/d','C:/a','C:/b']);
});


test('pinned, archived, and trashed session metadata survives the recent-history limit', () => {
  const rows = Array.from({length:8}, (_,i)=>({id:`chat-${i}`,workspacePath:'C:/work'}));
  const kept = retainRecentSessions(rows, 3, ['chat-6','chat-7']);
  assert.deepEqual(kept.map(x=>x.id), ['chat-0','chat-1','chat-2','chat-6','chat-7']);
  assert.deepEqual(rows.map(x=>x.id), Array.from({length:8},(_,i)=>`chat-${i}`));
});


test('late title migration must not overwrite a rename made while it was loading', () => {
  const current = [{id:'x',title:'My chosen title',status:'running'}, {id:'y',title:'{' ,status:'idle'}];
  const migrated = [{id:'x',title:'Auto title'}, {id:'y',title:'Generated topic'}];
  assert.deepEqual(mergeTitleBackfill(current, migrated, title => title === '{'), [
    {id:'x',title:'My chosen title',status:'running'}, {id:'y',title:'Generated topic',status:'idle'}
  ]);
});
