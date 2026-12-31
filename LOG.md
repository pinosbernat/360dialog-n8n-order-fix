# Log

26 December 2026. Three agents wrote this, one after another: the builder, the attacker and the one who fixed what the attacker found. A fourth prepared it for publishing and wrote the last part. It's shortened: folder paths, notes about my machine and some detail are out, and the proofs point at the copies in `proof/`. No part was rewritten afterwards, so the first one says things that the later ones correct; a note in italics marks the main ones.

## 1. The builder

| Commit | What it does |
|---|---|
| Keep the original message in the trigger output | `raw`, node version 1.1, README, CHANGELOG, tests |
| Read the user IDs of system events from the fields Meta sends | `oldUserId` and `newUserId`, CHANGELOG, tests |

### Decided

1. **How version 1 knows it has no content.** It checks the blocks the trigger already reads: `system`, `text`, `location`, `button`, a button or list reply, and the five media types. It never looks at `type`, so an invented type or a missing one gets `raw`. *(No longer true: see part 3.)*
2. **`raw` is the received object itself**, not a copy. The node doesn't change it afterwards.
3. **`version: [1, 1.1]`, no `defaultVersion`.** The n8n 3.7.6 editor takes the last one in the list. `.agents/versioning.md` in the repo writes it the same way.
4. **`new_user_id` is no longer read**, not even as a fallback. Meta doesn't document it, and a fallback would keep the wrong reading alive.
5. **Tests go with the change they prove**, so each commit stands alone.
6. **CHANGELOG under "Unreleased"**, because the version number and the release are theirs. Their release command can also write the changelog itself, so whoever releases should check that the entry survives.
7. **Files left as they were:** the workflow template (its trigger stays on version 1), the notice in the node, and two lines that Prettier would reformat but were already like that. *(No longer true: see part 3.)*

### Doubted

1. **A known block with something new inside**, such as `text` without `body`. In version 1 it counts as known content, so there's no `raw`. The spec promises text items identical to today, and I followed that. Version 1.1 has it.
2. **A future type that also carries a `text` block.** Same answer: version 1 passes on the text and not the rest.
3. **Moving to `raw` on every message** means replacing the trigger, and the README says so. I didn't look for another way to change a node's version in n8n.
4. **Their CI will reject these commits as they are.** `Commit Email` only accepts `@360dialog.com` addresses and a few bots.

### How it was run

A full `npm ci` unpacks about 500 MB, over the 300 MB allowed for this job. The install keeps their exact versions and integrity hashes and drops one branch, `@n8n/ai-node-sdk`. The first build failed on missing Node types: their package doesn't declare `@types/node`, which only arrives through the branch I had dropped. I added it at their locked version. So this isn't their CI's exact install.

### Criteria

All 13 pass, with the install above. 80 of 80 tests.

**Not run:** the full `npm ci`, the other CI jobs (dependency review, secret scan), Linux, the n8n editor, the Postgres and Google Sheets cases, and a real message through 360dialog.

## 2. The attacker

I didn't write the branch, and I changed nothing in it.

**The code does what the 13 criteria ask. The weak points are what the spec says about existing workflows, and what the repo's own tests would let through.**

### Found

1. **More than orders will stop an existing Postgres workflow, and nobody using the node is told.** The spec says it "will stop on an order". I ran n8n 3.7.6's own `checkItemAgainstSchema` on a table with every column 1.0.2 fills. With 1.0.2, none of the 25 samples stops the workflow. With the branch, on version 1, nine do: the order, but also a thumbs-up, a removed reaction, a shared contact, an edit, a deleted message, an unsupported message, a form and a shared product. Reactions are probably far more common than orders. Neither the README nor the CHANGELOG mentions it. *Proof: `proof/2-attack-automatic-columns.log`.*
2. **Existing Google Sheets get the extra column too.** The spec gives that column as a reason for having two versions, then lists only two changes that reach existing workflows. There are three. *Same proof.*
3. **Seven breaks leave the repo's tests green.** *Proof: `proof/3-attack-breaks.log`.*
   - Version 1.1 no longer offered, so nobody gets `raw` on every message.
   - Version 1 dropped from the list, which leaves every existing workflow on a version the node doesn't declare.
   - `raw` added to status updates in 1.1.
   - `raw` added in version 1 to videos, audios, documents and stickers. Only an image is tested.
   - A shared contact's number copied into `from` when the customer hides theirs.
   - The business's own echoes let through in 1.1.
   - Resends let through in 1.1.
4. **The notice in the node is now wrong for one event.** It says `newUserId` "means the user changed phone numbers". With the IDs fixed, `user_changed_user_id` fills `newUserId` too, and Meta sends that one when only the ID can be reported.
5. **The spec's list of what version 1 still loses is short.** Missing from it: the new phone number when a customer changes it, and `group_id`, so a group message looks like a private one.
6. **"A trigger you add now" isn't always 1.1.** Their own template carries the trigger at `typeVersion: 1`, so whoever starts from it gets version 1.

### In the builder's log, not quite right

- **Prettier.** It leaves out that the new test file and the README example don't pass Prettier either, and the README did on `main`.
- **Install.** `undici-types` was added as well as `@types/node`. Both are at the locked versions.

I found nothing else untrue. I checked the test counts, the unchanged assertions, the versions and hashes of the install, and the first build's errors.

### Tried, and it held

- **18 odd messages, both versions**, inside n8n's `WebhookContext` next to 1.0.2: a call permission reply with no `type`, a one-click payment, orders with no lines and with 30, a location at 0,0, an empty text, a `__proto__` key. *Proof: `proof/4-attack-odd-messages.log`.*
- **One request with a status, an order, a text, a reaction and a deletion**: five items, `raw` only where it belongs.
- **Nine more breaks** turn tests red.
- **The basics again.** 80 of 80 tests and lint pass.

### Already there before the branch

**Old photos can start workflows.** When a number that also uses the WhatsApp Business app shares its chat history, Meta sends the photos of the last two weeks as ordinary `messages` under [`field: "history"`](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/history). The trigger never looks at `field`, so each one arrives as a new message.

### Not run by me

The whole Postgres and Google Sheets nodes (only the two functions, cut from n8n's source), the n8n editor, a full `npm ci`, Linux, and a real message through 360dialog.

## 3. After the attack

| Found | Now |
|---|---|
| 1 and 2. `raw` in version 1 stops Postgres and adds a column in Sheets | Version 1 has no `raw`. The attacker's script, unchanged, goes from 9 of 25 to 0, the same as 1.0.2 (`proof/6-after-automatic-columns.log`) |
| 1. Nobody using the node is told | README and CHANGELOG say what replacing the trigger does to automatic columns. A notice in the node, on version 1 only, says what is missing |
| 3. Seven breaks leave the tests green | Each one turns a test red, and so do eleven more (`proof/5-after-breaks.log`) |
| 4. The notice says `newUserId` means a new phone number | Reworded |
| 5. The spec's list was short, and so was its "on an order" | Corrected at the end of `SPEC.md`, with the criteria that change |
| 6. The template adds the trigger as version 1 | It uses 1.1. To be published after the package, because 1.0.2 has no 1.1 |
| Old photos start workflows | Fixed in its own patch, with a test that fails on `main` |
| Prettier | README, CHANGELOG and the new test file pass |

**I chose to change the criteria**, not only to write a warning. The alternative was to keep `raw` in version 1 and say in the CHANGELOG that some workflows would stop. It would give existing shops their orders without replacing the trigger. I left it out because an update that stops a running workflow on a thumbs-up is what the two versions were for. If 360dialog prefers it, it's a small change.

Everything was then run again from a fresh clone: `proof/7-everything-again.log`.

**Not run:** the full `npm ci`, their other CI jobs, Linux, the n8n editor (the notice was checked with n8n's own `displayParameter`), a real Postgres or Google Sheets, and a real message through 360dialog.

## 4. Before publishing

I didn't take part in the fix. I compared every figure on the page with its log, and wrote `verify/` so that anyone can repeat most of the checks: the earlier scripts needed folders that only exist on my machine.

- **`verify/run.mjs` repeats** the tests before and after each patch, the 18 breaks, and the count of messages that arrive empty or stop the Postgres step. It includes the first version as the builder left it (`verify/first-version.patch`): its 80 tests pass, none of them notices the seven breaks, and 9 of the 25 samples stop the workflow. *Proof: `proof/8-verify.log`.*
- **It doesn't repeat** the comparison with the published package inside n8n-core, Google Sheets, lint, build or Prettier. Those are in `proof/7-everything-again.log`. Lint and build need n8n's whole command-line tool, a much bigger install.
- **It installs** only `vitest` and `n8n-workflow`, 175 packages on Windows, at the versions and hashes in 360dialog's own lock file.
- **It needs a file of n8n's** for the Postgres step, and reads it from their repository when it runs. n8n's licence isn't MIT, so there's no copy here.
- **In `SPEC.md`** I changed only the paths to the logs.

I also asked another agent, with no part in any of this, to look for a false sentence. What came out:

1. **One kind of existing workflow can still stop.** 1.0.2 never fills `newUserId` and the fix does, in version 1 too. In queue mode, n8n saves the items as JSON before the next step runs, so the empty field disappeared and a table may have no column for it. There, a changed user ID stops the Postgres step: 2 of the 25 samples, against 0 with 1.0.2. I read the queue mode in n8n's code and ran only the column check. The CHANGELOG in the patch now warns about it. The code stays as it was: the alternative is to correct the IDs only from 1.1, and that's 360dialog's choice.
2. **The README in the patch said** that updating "doesn't change the fields your next steps receive". The two user IDs do change, and now it says so. These two sentences are the only change to the patch since part 3.
3. **The corrected IDs reach existing workflows on purpose**, but `SPEC.md` goes too far when it says that's what `.agents/versioning.md` asks for. That file says that breaking changes shouldn't alter existing workflows.
4. **The Postgres count depends on the table.** Here it has a column for every field that 1.0.2 can send. With only the columns of a text message, 1.0.2 already stops on 13 of the 25, and so does the fix in triggers already in use (`proof/6-after-automatic-columns.log`).
5. **The spec was written before the fix, but not before any code.** The agent that found the fault had tried a short version in a throwaway copy, to see that its tests could pass.
6. **The two patches don't go one on top of the other**: both add a line at the top of the CHANGELOG. Each one applies to `main` by itself.
