// Counts two things for each version of the trigger, over the 25 messages in samples.json:
//
//   arrive empty   nothing of what the customer sent is in the item that starts the workflow
//   stop Postgres  n8n's Postgres step, mapping columns by itself, refuses that item
//
// The Postgres part is n8n's own function, checkItemAgainstSchema. It isn't copied in this repository: it's read
// from n8n 3.7.6 on GitHub when this runs. The table is made up, with a column for every field 1.0.2 can send.
// There is no database, and the request around each message is made up too.
//
// Usage: node samples.mjs <their code> <first version> <the fix> <folder to write in>
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const [theirs, first, fixed, work] = process.argv.slice(2);
const samples = JSON.parse(readFileSync(join(here, 'samples.json'), 'utf8'));

const n8nFile = 'https://raw.githubusercontent.com/n8n-io/n8n/n8n%403.7.6/packages/nodes-base/nodes/Postgres/v2/helpers/utils.ts';
const n8nHash = 'ad2938249ce660b275309da7e4e97bf8957196b8387aaa24c959ffb229435432';
const response = await fetch(n8nFile);
if (!response.ok) throw new Error(`${n8nFile} answered ${response.status}`);
const n8nCode = await response.text();
assert.equal(createHash('sha256').update(n8nCode).digest('hex'), n8nHash, "n8n's file is not the one these checks were written for");
const start = n8nCode.indexOf('export function checkItemAgainstSchema(');
const cut = n8nCode.slice(start, n8nCode.indexOf('\n}\n', start) + 3);
const cutFile = join(work, 'n8n-column-check.ts');
writeFileSync(cutFile, `import { NodeOperationError } from 'n8n-workflow';\n\n${cut}`);

// noExternal: Node can't load n8n-workflow's ES build by itself, because its imports have no file extensions
const options = { logLevel: 'error', resolve: { noExternal: ['n8n-workflow'] } };
const load = async (file) => (await runnerImport(file, options)).module;
const { checkItemAgainstSchema } = await load(cutFile);
const triggerIn = async (repository) =>
	(await load(join(repository, 'nodes', 'Dialog360', 'Dialog360Trigger.node.ts'))).Dialog360Trigger;

const deliver = async (Trigger, typeVersion, payload) => {
	const result = await new Trigger().webhook.call({
		getNode: () => ({ typeVersion }),
		getCredentials: async () => ({}),
		getBodyData: () => structuredClone(payload),
		getWorkflowStaticData: () => ({}),
		getNodeParameter: (_name, fallback) => fallback,
		helpers: { returnJsonArray: (items) => items.map((json) => ({ json })) },
	});
	const items = result.workflowData[0];
	assert.equal(items.length, 1);
	return items[0].json;
};

const envelope = ['from', 'from_user_id', 'from_parent_user_id', 'id', 'timestamp', 'type'];
const valuesIn = (value) => (value !== null && typeof value === 'object' ? Object.values(value).flatMap(valuesIn) : [value]);
const arrivesEmpty = (item, payload) => {
	const message = payload.entry[0].changes[0].value.messages[0];
	const sent = valuesIn(Object.fromEntries(Object.entries(message).filter(([key]) => !envelope.includes(key))));
	const received = new Set(valuesIn(item));
	return !sent.some((value) => received.has(value));
};
const stops = (item, columns, missing) => {
	const table = columns.map((column_name) => ({ column_name, data_type: 'text', is_nullable: 'YES' }));
	try {
		checkItemAgainstSchema({ name: 'Postgres', type: 'n8n-nodes-base.postgres', typeVersion: 2.6 }, item, table, 0);
		return false;
	} catch (error) {
		assert.equal(error.message, `Column '${missing}' does not exist in selected table`);
		return true;
	}
};

const Theirs = await triggerIn(theirs);
const First = await triggerIn(first);
const Fixed = await triggerIn(fixed);
const columns = [...new Set((await Promise.all(samples.map((s) => deliver(Theirs, 1, s.payload)))).flatMap(Object.keys))];

console.log(`      ${samples.length} messages, a table with ${columns.length} columns     arrive empty   stop Postgres`);
let wrong = 0;
for (const [name, Trigger, typeVersion, table, expected] of [
	['1.0.2, their code', Theirs, 1, columns, [9, 0]],
	['first version, trigger already in use', First, 1, columns, [0, 9]],
	['the fix, trigger already in use', Fixed, 1, columns, [9, 0]],
	['the fix, new trigger', Fixed, 1.1, columns, [0, 25]],
	['the fix, new trigger, column raw added', Fixed, 1.1, [...columns, 'raw'], [0, 0]],
]) {
	const items = await Promise.all(samples.map((s) => deliver(Trigger, typeVersion, s.payload)));
	const empty = items.filter((item, i) => arrivesEmpty(item, samples[i].payload)).length;
	const stopped = items.filter((item) => stops(item, table, 'raw')).length;
	const fine = empty === expected[0] && stopped === expected[1];
	if (!fine) wrong += 1;
	console.log(`${fine ? 'ok  ' : 'FAIL'}  ${name.padEnd(40)}${String(empty).padStart(12)}${String(stopped).padStart(16)}`);
	if (Trigger === Theirs) {
		const which = samples.filter((s, i) => arrivesEmpty(items[i], s.payload));
		console.log(`      empty: ${which.map((s) => s.name).join(', ')}`);
	}
}

// In queue mode n8n saves the items as JSON before the next step runs, and JSON drops the empty fields. A table made
// for 1.0.2 may then have no column for newUserId, which 1.0.2 never fills and the fix does.
const saved = async (Trigger) =>
	JSON.parse(JSON.stringify(await Promise.all(samples.map((s) => deliver(Trigger, 1, s.payload)))));
const savedColumns = [...new Set((await saved(Theirs)).flatMap(Object.keys))];
for (const [name, Trigger, expected] of [
	['1.0.2, their code', Theirs, 0],
	['the fix, trigger already in use', Fixed, 2],
]) {
	const items = await saved(Trigger);
	const stopped = samples.filter((_, i) => stops(items[i], savedColumns, 'newUserId'));
	const fine = stopped.length === expected && stopped.every((s) => s.name === 'system');
	if (!fine) wrong += 1;
	console.log(`${fine ? 'ok  ' : 'FAIL'}  ${`${name}, in queue mode`.padEnd(52)}${String(stopped.length).padStart(16)}`);
}
process.exitCode = wrong ? 1 : 0;
