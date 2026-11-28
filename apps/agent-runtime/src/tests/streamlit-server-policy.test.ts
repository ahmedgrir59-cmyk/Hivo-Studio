import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyCommandRisk, looksLikeBackgroundCommand } from '../tools/CommandPolicy.js';

test('Streamlit launch commands are recognized as long-running servers, not foreground validation', () => {
  for (const command of [
    'streamlit run streamlit_app.py',
    'STREAMLIT RUN app.py --server.port 8502',
    'python -m streamlit run app.py',
    'python3 -m streamlit run app.py',
    'py -m streamlit run app.py',
    'py -3 -m streamlit run app.py',
  ]) {
    assert.equal(looksLikeBackgroundCommand(command), true, command);
    assert.equal(classifyCommandRisk(command, process.cwd()), 'medium', command);
  }
});

test('Mentioning Streamlit in prose or an echo does not start a background command', () => {
  for (const command of ['echo streamlit run app.py', 'printf "streamlit run app.py"', 'python -V']) {
    assert.equal(looksLikeBackgroundCommand(command), false, command);
  }
});
