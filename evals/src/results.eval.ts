/**
 * `npm run eval`: solve every case, write evals/results/{results.md,results.json,plans.md} and
 * fail if any case breaks a hard check. Commit the results with the change that moved them.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { CASES } from './cases';
import { loadPack } from './packs';
import { passes, plansMarkdown, resultsMarkdown, summarize, type ResultsFile } from './report';
import { runCase } from './run';

const OUT = fileURLToPath(new URL('../results/', import.meta.url));

test('eval suite', () => {
  // Three timed runs per case; the median keeps one-off JIT or GC pauses out of the table.
  const results = CASES.map((c) => runCase(loadPack(c.pack), c, 3));
  const commit = execSync('git describe --always --dirty', { encoding: 'utf8' }).trim();
  const run = summarize(results, new Date().toISOString(), commit);

  const previousPath = `${OUT}results.json`;
  const previous = existsSync(previousPath)
    ? (JSON.parse(readFileSync(previousPath, 'utf8')) as ResultsFile)
    : undefined;

  writeFileSync(`${OUT}results.md`, resultsMarkdown(run, previous));
  writeFileSync(`${OUT}plans.md`, plansMarkdown(results));
  writeFileSync(previousPath, `${JSON.stringify(run, null, 2)}\n`);

  expect(run.cases.filter((c) => !passes(c)).map((c) => c.id)).toEqual([]);
});
