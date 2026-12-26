// Repeats the checks from a clean copy of 360dialog's code. It needs Node 24, git and a connection.
//
//   node verify/run.mjs
//
// 1. Installs vitest and n8n-workflow in verify/node_modules, at the versions in 360dialog's own lock file.
// 2. Clones their repository, at the exact version, into verify/work/<date>/.
// 3. Runs their tests before and after each patch, breaks the fix on purpose and counts what the samples do.
//    For the samples it reads one file from n8n's repository.
//
// It writes only inside verify/ (and npm's cache), sends nothing and deletes nothing.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const patches = join(here, '..');
const work = join(here, 'work', new Date().toISOString().slice(0, 19).replace(/[-:]/g, ''));
const theirRepository = 'https://github.com/360Dialog-berlin/n8n-nodes';
const theirVersion = 'd78a7e160cd439d7e19ed3e67042d63b0c4d7136';

const run = (command, args, options = {}) => {
	const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 1e8, ...options });
	if (result.error) throw result.error;
	return result;
};
const git = (...args) => {
	const result = run('git', args);
	if (result.status !== 0) throw new Error(`git ${args.join(' ')}\n${result.stderr}`);
};

let wrong = 0;
const report = (fine, text) => {
	if (!fine) wrong += 1;
	console.log(`${fine ? 'ok  ' : 'FAIL'}  ${text}`);
};

// A copy of their code in work/<name>. autocrlf is off so that the patches also apply on Windows.
const copy = (name, source = join(work, 'theirs')) => {
	const folder = join(work, name);
	git('clone', '-q', '-c', 'core.autocrlf=false', source, folder);
	git('-C', folder, 'checkout', '-q', theirVersion);
	return folder;
};
const apply = (folder, patch, ...only) => git('-C', folder, 'apply', ...only, patch);

// Their `npm test`, with the numbers read from vitest's own report
const test = (folder, expected, text, note = '') => {
	const file = `${folder}-tests-${expected.failed}-${expected.passed}.json`;
	const vitest = join(here, 'node_modules', 'vitest', 'vitest.mjs');
	const { stdout, stderr } = run(process.execPath, [vitest, 'run', '--reporter=json', `--outputFile=${file}`], { cwd: folder });
	if (!existsSync(file)) throw new Error(`vitest wrote no report\n${stdout}\n${stderr}`);
	const { numFailedTests: failed, numPassedTests: passed } = JSON.parse(readFileSync(file, 'utf8'));
	report(failed === expected.failed && passed === expected.passed, `${text}: ${failed} fail${note}, ${passed} pass`);
};

const script = (file, ...args) => {
	const { status, stdout, stderr } = run(process.execPath, [join(here, file), ...args]);
	console.log(stdout.trimEnd());
	if (status !== 0) {
		wrong += 1;
		console.log(stderr);
	}
};

if (!existsSync(join(here, 'node_modules', 'vitest'))) {
	console.log('Installing vitest and n8n-workflow...');
	const install = run('npm ci --ignore-scripts --no-audit --no-fund', [], { cwd: here, shell: true });
	if (install.status !== 0) throw new Error(`npm ci\n${install.stdout}\n${install.stderr}`);
}
mkdirSync(work, { recursive: true });

console.log(`\nTheir code at ${theirVersion.slice(0, 7)}, and the fix`);
const theirs = copy('theirs', theirRepository);
test(theirs, { failed: 0, passed: 41 }, 'their code, their tests');
const fixed = copy('fixed');
apply(fixed, join(patches, 'keep-message-content.patch'), '--include=tests/*');
test(fixed, { failed: 33, passed: 58 }, 'their code, with our tests added', ' (11 for the faults, 22 because there is no version 1.1)');
apply(fixed, join(patches, 'keep-message-content.patch'), '--exclude=tests/*');
test(fixed, { failed: 0, passed: 91 }, 'the fix');

console.log('\nWhat the builder delivered, before the attack');
const first = copy('first');
apply(first, join(here, 'first-version.patch'));
test(first, { failed: 0, passed: 80 }, 'the first version, with its own tests');

console.log('\nBroken on purpose, one way at a time');
script('breaks.mjs', 'first', first, join(work, 'breaks-first'));
script('breaks.mjs', 'fixed', fixed, join(work, 'breaks-fixed'));

console.log('\nThe samples');
script('samples.mjs', theirs, first, fixed, work);

console.log('\nThe second patch, for old photos that start workflows');
const history = copy('history');
apply(history, join(patches, 'ignore-history-sync.patch'), '--include=tests/*');
test(history, { failed: 1, passed: 41 }, 'their code, with the new test');
apply(history, join(patches, 'ignore-history-sync.patch'), '--exclude=tests/*');
test(history, { failed: 0, passed: 42 }, 'with the patch');

console.log(wrong ? `\n${wrong} not as expected` : '\nEverything as expected');
process.exitCode = wrong ? 1 : 0;
