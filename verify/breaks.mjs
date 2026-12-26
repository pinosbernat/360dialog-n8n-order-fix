// Breaks the trigger on purpose, one way at a time, and runs the repository's own trigger tests on each copy.
// A break that turns no test red is something the tests would let through.
//
// "first" is the version before the attack: the seven breaks the attacker found have to go unnoticed.
// "fixed" is the final one: those seven and eleven more have to turn a test red.
//
// Usage: node breaks.mjs <first|fixed> <repository> <folder for the copies>
import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [which, repository, root] = process.argv.slice(2);

const swap = (from, to) => (code) => {
	if (code.split(from).length !== 2) throw new Error(`"${from}" is not in the code exactly once`);
	return code.replace(from, () => to);
};
const versions = 'version: [1, 1.1]';
const gate = 'if (version >= 1.1) {';
const raw = 'flat.raw = msg;';
const push = '\t\t\t\t\tout.push(flat);\n';
const sharedNumber = '((msg.contacts as IDataObject[] | undefined)?.[0]?.phones as IDataObject[] | undefined)?.[0]?.wa_id';

const theSeven = {
	'version 1.1 not offered': swap(versions, 'version: 1'),
	'version 1 dropped': swap(versions, 'version: 1.1'),
	'raw on status updates from 1.1': swap(
		'out.push(flattenStatus(status, metadata));',
		'out.push(version >= 1.1 ? { ...flattenStatus(status, metadata), raw: status } : flattenStatus(status, metadata));',
	),
	'raw in version 1 on video, audio, document and sticker':
		which === 'first'
			? swap('MEDIA_TYPES.some((mediaType) => msg[mediaType])', 'msg.image')
			: swap(gate, 'if (version >= 1.1 || msg.video || msg.audio || msg.document || msg.sticker) {'),
	'shared number copied into from': swap(push, `\t\t\t\t\tif (!flat.from) flat.from = ${sharedNumber};\n${push}`),
	'echoes let through from 1.1': swap(
		'if (businessNumber && digits(msg.from) === businessNumber) {',
		'if (version < 1.1 && businessNumber && digits(msg.from) === businessNumber) {',
	),
	'resends let through from 1.1': swap('if (messageId && seen[messageId]) {', 'if (version < 1.1 && messageId && seen[messageId]) {'),
};
const elevenMore = {
	'raw in version 1 on orders and other messages without fields': swap(
		gate,
		'if (version >= 1.1 || !(system || text || location || button || interactive || MEDIA_TYPES.some((t) => msg[t]))) {',
	),
	'raw on every version 1 item': swap(gate, 'if (version >= 1) {'),
	'one item per product': swap(
		push,
		'\t\t\t\t\tfor (const _ of ((msg.order as IDataObject | undefined)?.product_items as IDataObject[] | undefined) ?? [{}]) out.push(flat);\n',
	),
	'the two IDs swapped': (code) =>
		swap('flat.newUserId = system.user_id;', 'flat.newUserId = system.previous_user_id;')(
			swap('flat.oldUserId = system.previous_user_id;', 'flat.oldUserId = system.user_id;')(code),
		),
	'no raw at all': swap(raw, ''),
	'raw is the whole request': swap(raw, 'flat.raw = value;'),
	'raw as text': swap(raw, 'flat.raw = JSON.stringify(msg);'),
	'prices turned to text': swap(raw, "flat.raw = JSON.parse(JSON.stringify(msg, (k, v) => (k === 'item_price' ? String(v) : v)));"),
	'raw only on messages without fields': swap(
		gate,
		'if (version >= 1.1 && !(text || location || button || MEDIA_TYPES.some((t) => msg[t]))) {',
	),
	"an order's note copied into text": swap(push, `\t\t\t\t\tif (msg.order) flat.text = (msg.order as IDataObject).text;\n${push}`),
	'shared number copied into waId': swap(push, `\t\t\t\t\tif (!flat.waId) flat.waId = ${sharedNumber};\n${push}`),
};
const breaks = { ...theSeven, ...(which === 'first' ? {} : elevenMore) };

// An unbroken copy goes along, to prove that the red comes from the break and not from copying
const all = { unbroken: (code) => code, ...breaks };
const names = Object.keys(all);
const folderOf = (name) => `b${String(names.indexOf(name)).padStart(2, '0')}`;
for (const [name, change] of Object.entries(all)) {
	for (const part of ['nodes', 'tests']) cpSync(join(repository, part), join(root, folderOf(name), part), { recursive: true });
	const file = join(root, folderOf(name), 'nodes', 'Dialog360', 'Dialog360Trigger.node.ts');
	writeFileSync(file, change(readFileSync(file, 'utf8')));
}

// One worker without isolation, so n8n-workflow is loaded once and not once per file
const file = join(root, 'report.json');
spawnSync(
	process.execPath,
	[join(here, 'node_modules', 'vitest', 'vitest.mjs'), 'run', 'Dialog360Trigger', '--reporter=json', `--outputFile=${file}`, '--no-isolate', '--maxWorkers=1'],
	{ cwd: root, encoding: 'utf8', maxBuffer: 1e8 },
);
const { testResults } = JSON.parse(readFileSync(file, 'utf8'));
const redIn = (name) => {
	const tests = testResults
		.filter((result) => result.name.replaceAll('\\', '/').includes(`/${folderOf(name)}/`))
		.flatMap((result) => result.assertionResults);
	if (!tests.length) throw new Error(`no tests ran on "${name}"`);
	return tests.filter((test) => test.status === 'failed').length;
};

const noticed = Object.keys(breaks).filter((name) => redIn(name) > 0);
const total = Object.keys(breaks).length;
const fine = redIn('unbroken') === 0 && noticed.length === (which === 'first' ? 0 : total);
if (which === 'fixed') for (const name of Object.keys(breaks)) console.log(`      ${name}: ${redIn(name)} red`);
console.log(`${fine ? 'ok  ' : 'FAIL'}  ${which === 'first' ? 'the first version' : 'the fix'}: its tests notice ${noticed.length} of ${total} breaks`);
process.exitCode = fine ? 0 : 1;
