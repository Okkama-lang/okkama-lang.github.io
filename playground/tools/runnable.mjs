// Mark the Bible's examples that run in the playground: node playground/tools/runnable.mjs
//
// Builds every example of playground/examples.json on the compiler (pkg/okkama_wasm) and asks the runtime
// (pkg/sparrow_wasm) what it needs. An example runs when the playground's profile refuses none of the natives it
// can reach (`runs`; otherwise `refused` names them). It is then run with empty standard input, as the Bible's
// build.py runs it (a test suite, NAME-tests, runs its tests as `okkama run -t`), and what it shows (standard
// output, then "exit N" for a status other than 0) is compared with the Bible's expected output (`matches`),
// without the Bible's doctest lines: the playground does not run documentation examples. Compiler rejections do not run. Intentional RuntimeError fixtures are built and checked at runtime. Prints the counts and every mismatch.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = `${root}pkg/`;
const compiler = await import(`${pkg}okkama_wasm.js`);
const runtime = await import(`${pkg}sparrow_wasm.js`);
compiler.initSync({ module: new WebAssembly.Module(readFileSync(`${pkg}okkama_wasm_bg.wasm`)) });
runtime.initSync({ module: new WebAssembly.Module(readFileSync(`${pkg}sparrow_wasm_bg.wasm`)) });

const index = JSON.parse(readFileSync(`${root}examples.json`, 'utf8'));
const files = Object.fromEntries(Object.entries(index.files).filter(([path]) => path.endsWith('.ok')));
compiler.setFiles(JSON.stringify({ files }));
const provided = new Set();
const counts = { runs: 0, matches: 0, refused: 0, rejected: 0, runtimeFailures: 0, tests: 0 };
const mismatches = [];

for (const example of index.examples) {
  delete example.runs;
  delete example.refused;
  delete example.matches;
  delete example.runtimeFailure;
  const runtimeFailure = example.rejected && example.expected?.startsWith("RuntimeError:");
  if (example.rejected && !runtimeFailure) {
    counts.rejected++;
    continue;
  }
  if (runtimeFailure) example.runtimeFailure = true;
  const path = `${example.name}.ok`;
  const built = JSON.parse(compiler.build(JSON.stringify({ source: example.source, path, tests: example.tests })));
  if (!built.ok) {
    example.runs = false;
    mismatches.push(`${example.name}: does not build: ${built.stderr.trim().split('\n')[0]}`);
    continue;
  }
  const spb = compiler.builtSpb();
  const needs = JSON.parse(runtime.requirements(spb));
  if (needs.error || needs.refused.length) {
    example.runs = false;
    example.refused = needs.refused || [];
    counts.refused++;
    continue;
  }
  for (const name of needs.files) {
    if (provided.has(name)) continue;
    const given = JSON.parse(runtime.provide(name, readFileSync(`${pkg}${name}`)));
    if (given.error) throw new Error(`${name}: ${given.error}`);
    provided.add(name);
  }
  // A test suite (NAME-tests) runs its tests, as `okkama run -t` does (#1127).
  const ran = JSON.parse((example.tests ? runtime.test : runtime.run)(spb, JSON.stringify({ stdin: '' })));
  if (example.tests) counts.tests++;
  if (example.expected === null) {
    // The playground's own examples have no expected output: what they print may depend on the scheduler.
    example.runs = true;
    counts.runs++;
    if (ran.exit !== 0) mismatches.push(`${example.name}: exit ${ran.exit}`);
    continue;
  }
  const stdout = ran.output.filter(piece => piece.stream === 'stdout').map(piece => piece.text).join('');
  if (runtimeFailure) {
    example.runs = true;
    example.matches = ran.exit === 1 && ran.output.length === 0
      && (ran.report || '').trimEnd() === example.expected.trimEnd();
    counts.runtimeFailures++;
    if (!example.matches) mismatches.push(`${example.name}: expected runtime failure; exit ${ran.exit}, report ${JSON.stringify(ran.report)}`);
    continue;
  }
  // As build.py compares: the output without its last newlines, by lines.
  const trimmed = stdout.replace(/\n+$/, '');
  const lines = trimmed ? trimmed.split('\n') : [];
  if (ran.exit !== 0) lines.push(`exit ${ran.exit}`);
  // The playground does not run documentation examples: the Bible's doctest lines are left out.
  const expected = (example.expected || '').replace(/\n+$/, '').split('\n')
    .filter(line => !/^(not )?ok - doctest /.test(line)).join('\n');
  example.runs = true;
  example.matches = lines.join('\n') === expected;
  counts.runs++;
  if (example.matches) counts.matches++;
  else mismatches.push(`${example.name}: printed ${JSON.stringify(lines.join('\n').slice(0, 160))}, the Bible ${JSON.stringify(expected.slice(0, 160))}`);
}

writeFileSync(`${root}examples.json`, `${JSON.stringify(index)}\n`);
console.log(`examples: ${counts.runs} run (${counts.matches} exact output matches), ${counts.refused} need what the playground lacks, ${counts.rejected} compiler rejections, ${counts.runtimeFailures} expected runtime failure(s); ${counts.tests} of the runs are test suites (okkama run -t)`);
if (mismatches.length) process.exitCode = 1;
for (const line of mismatches) console.log(`  ${line}`);
