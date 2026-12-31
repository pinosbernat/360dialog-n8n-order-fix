# A WhatsApp order that arrived empty, and how my agents fixed it

[360dialog's n8n node](https://github.com/360Dialog-berlin/n8n-nodes) starts a workflow when a WhatsApp message arrives. This is a fix for its version 1.0.2, written by Claude Code agents that I direct. They wrote this page too. I'm not part of 360dialog, and nobody there has reviewed it.

I searched their file for "order" and ran the check at the end myself.

**See the fault in a minute.** Plain texts, probably most of what people send, arrive fine. An order doesn't.

- [Meta's sample order](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/order/) has two products, $85 and a note. The workflow gets the sender, the time and `type: "order"`, and no error.
- [Lines 241 to 299 of the trigger](https://github.com/360Dialog-berlin/n8n-nodes/blob/d78a7e160cd439d7e19ed3e67042d63b0c4d7136/nodes/Dialog360/Dialog360Trigger.node.ts#L241-L299) copy the message field by field. No line is for an order: search the file for "order" and nothing comes up.

Contacts, reactions and completed forms lose their content too. And when a user's ID changes, the new ID arrives labelled as the old one.

**What the fix changes.** [The patch](keep-message-content.patch) adds a version 1.1 of the trigger, with the whole message in a field called `raw`. Triggers already in use keep their output, except for those two IDs, now as Meta documents them. So a shop that already uses the trigger has to replace it to receive its orders. The patch adds a notice that says so.

**How it was made.** Five agents, one job each. One found the fault: of 25 sample messages, 9 arrived without their content, and 14 more lost some detail. One wrote [the spec](SPEC.md), with 13 criteria. One built it, and all 80 tests passed. One attacked it, without touching the code. One fixed what the attack found.

**What the attack found.** The first version also gave `raw` to triggers already in use, when the message had arrived empty. If the next step saves to Postgres and matches the columns by itself, n8n stops at a field that has no column. So a customer's thumbs-up could stop a workflow that runs today. On a table with a column for every field of 1.0.2, n8n's own check refused 9 of the 25 samples.

**The mistake was in the spec.** It accepted that such a workflow would stop "on an order". The builder followed it, noted the Postgres case as not run, and every criterion passed. The criteria were changed, and the code with them. Seven ways of breaking the code that the tests had let through now turn a test red.

| 25 samples | Arrive empty | Refused by that check |
|---|---|---|
| Version 1.0.2 | 9 | 0 |
| First version, trigger in use | 0 | 9 |
| The fix, trigger in use | 9 | 0 |
| The fix, new trigger | 0 | 25, until the table has a `raw` column |

**Still open.** In n8n's queue mode, a changed user ID can stop that Postgres step in a trigger already in use. It came up in [the last check](LOG.md#4-before-publishing), and the patch warns about it.

**Not tested:** a real message through 360dialog, a real database, the n8n editor, or their full CI.

## Run it

With git and Node 24, from this folder:

```
node verify/run.mjs
```

It downloads about 35 MB, clones that exact version of their code, runs the tests before and after the patch, breaks the fix on purpose and repeats the table. [What it prints](proof/8-verify.log). GitHub also runs it on Linux, macOS and Windows: [results](../../actions).

[The log](LOG.md) has the rest, agent by agent. [A second patch](ignore-history-sync.patch), to be applied on its own, is for an older fault found on the way: photos from a chat history sync start workflows as if they were new messages.

The patches contain 360dialog's code, which is MIT ([their licence](LICENSE-360dialog)). The samples are from Meta's docs; one, a form, had to be filled in. The rest is MIT too.
