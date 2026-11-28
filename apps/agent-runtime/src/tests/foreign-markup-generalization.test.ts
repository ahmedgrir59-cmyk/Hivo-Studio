import assert from 'node:assert/strict';
import test from 'node:test';
import { newSourceFileProblem } from '../tools/GeneratedOutputGuard.js';

test('raw HTML in non-markup new source is rejected across multiple languages', () => {
  for (const ext of ['py', 'js', 'ts', 'java', 'rs', 'go', 'cs', 'cpp', 'rb', 'sh', 'ps1']) {
    assert.match(newSourceFileProblem(`app.${ext}`, '<script src="client.js"></script>\n') ?? '', /HTML|markup/i, ext);
  }
});

test('HTML and TSX sources are not misclassified as invalid HTML', () => {
  assert.equal(newSourceFileProblem('index.html','<html>\n</html>'), undefined);
  assert.equal(newSourceFileProblem('view.tsx','<div>Hi</div>'), undefined);
  assert.equal(newSourceFileProblem('main.py','import streamlit as st\nst.title("Hi")'), undefined);
});
