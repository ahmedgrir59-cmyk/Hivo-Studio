import assert from 'node:assert/strict';
import test from 'node:test';
import { attachableTextFile, formatAttachedTextContext } from '../src/app/studio/chat-attachments.ts';

test('text and code attachments enter the model context as explicitly untrusted data', async () => {
  const files = [new File(['hello world'], 'notes.md', {type:'text/markdown'})];
  const result = await formatAttachedTextContext(files);
  assert.match(result, /notes\.md/);
  assert.match(result, /hello world/);
  assert.match(result, /untrusted/);
});
test('reject binary and oversized attachments rather than pretending to analyze them', async () => {
  assert.equal(attachableTextFile({name:'screenshot.png',size:4,type:'image/png'}), false);
  assert.equal(attachableTextFile({name:'document.pdf',size:4,type:'application/pdf'}), false);
  assert.equal(attachableTextFile({name:'secrets.pfx',size:4,type:''}), false);
  assert.equal(attachableTextFile({name:'app.py',size:4,type:''}), true);
  await assert.rejects(formatAttachedTextContext([new File(['x'], 'image.png')]), /Unsupported attachment/);
});
