import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generatedCommandProblem } from '../tools/GeneratedOutputGuard.js';
const cases = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/protocol/command-shape-fixtures.json', import.meta.url)), 'utf8')) as {command:string;valid:boolean}[];

test('command/prose separation works for Python, web, shell and Arabic or English instructions', () => {
 for(const row of cases) assert.equal(generatedCommandProblem(row.command)===undefined,row.valid,row.command);
});
