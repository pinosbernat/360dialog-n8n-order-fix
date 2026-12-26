# Spec: the 360dialog Trigger must not lose what the customer sent

26 December 2026. `@360dialog/n8n-nodes-360dialog` 1.0.2, same code as `main` at `d78a7e1`. Written before the fix. One agent builds it; another, which didn't, checks the criteria.

## The fault

A customer sends a WhatsApp order: two products, prices, a note. The workflow gets her name, the time and `type: "order"`. n8n shows no error, and a resend is dropped as a duplicate.

- **Proof.** 25 sample messages through the published package, 24 printed in Meta's docs and one filled in from its Flows page: 9 arrive with none of their content (`proof/1-published-1.0.2.log`). Of nine new tests, seven fail on `main`.
- **Cause.** The item is built [field by field](https://github.com/360Dialog-berlin/n8n-nodes/blob/d78a7e160cd439d7e19ed3e67042d63b0c4d7136/nodes/Dialog360/Dialog360Trigger.node.ts#L241-L299). Anything without a line there disappears.
- **Second fault, same block.** When a user's ID changes, `oldUserId` holds the new ID and `newUserId` is empty. The code reads `new_user_id`; [Meta sends](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/system/) `user_id` (current) and `previous_user_id`.

## What must happen

A new field, `raw`, holds the message object exactly as received. 360dialog's chat-adapter already uses that name for the original status object.

| Message | Today | Node already in a workflow (version 1) | Node added from now on (1.1) |
|---|---|---|---|
| Text, media, location, button, button or list reply | flat fields | **identical to today** | same + `raw` |
| Order, contact, reaction (set or removed), completed form (`nfm_reply`), shared product, edit, revoke, unsupported, any type Meta adds later | sender and type only | same + `raw` | same + `raw` |
| Changed user ID (`system`) | IDs wrong | IDs right | IDs right + `raw` |
| Status updates | flat fields | identical | identical |

In version 1, `raw` appears when the trigger finds no content it knows, whatever the type is called.

## What must not break

The short fix, the IDs swapped and the whole message on every item, passed all nine tests in a throwaway copy and can still stop a working shop. n8n's Postgres node, when it maps columns automatically, [throws on a field with no column](https://github.com/n8n-io/n8n/blob/n8n%403.7.6/packages/nodes-base/nodes/Postgres/v2/helpers/utils.ts#L934-L960), so in that workflow every text message would fail. Google Sheets would add a column. (Read in n8n 3.7.6, not run.) Hence the two versions, as the repo's own `.agents/versioning.md` asks.

Two changes do reach existing workflows, on purpose. That same Postgres workflow will stop on an order, where it used to save an empty row. And the IDs are corrected in both versions, because the node's own notice already promises that meaning.

## Out of scope

- Named fields such as `orderItems`: 360dialog's choice.
- In version 1, details still missing from messages that do arrive: the ad, the product asked about, the message replied to, a place's name, a file's name. Version 1.1 has them in `raw`.
- Orders already lost, sending catalogs or forms, the package version number, the release.

## Criteria

1. Order, both versions: `raw` deep-equals the message sent. Numbers stay numbers, strings stay strings.
2. The other 8 empty samples, both versions: same. `response_json` stays as it came, string or object.
3. An invented type, and a message with no `type` and no known content: `raw` is there, both versions.
4. Version 1, the 14 samples that work today: same keys and values as 1.0.2 run side by side, counting keys set to `undefined`. No `raw`.
5. Version 1.1, all 25: version 1's flat fields, plus `raw`.
6. Nothing in `raw` leaks into an old field: an order's note isn't in `text`, a shared contact's number isn't in `from` or `waId`.
7. One message, one item: two products don't become two. Echoes, resends and bad signatures still start nothing.
8. Both `system` samples, both versions: `oldUserId` is `previous_user_id`, `newUserId` is `user_id`. If Meta omits the previous ID, `oldUserId` stays empty.
9. The seven failing tests pass with their assertions untouched. The existing 41 pass; only "flattens phone-change system events" changes, and only its input. Test contexts may gain `getNode`.
10. Each of these, broken on purpose, turns a test red: `raw` on every version 1 item; one item per product; the two IDs swapped.
11. The built node gives the same results inside n8n's real `WebhookContext`, as version 1 and as 1.1. A newly added node defaults to 1.1.
12. `npm run lint`, `npm test` and `npm run build` pass, as in CI. No new dependency or node setting.
13. README says when `raw` is present and shows an order. CHANGELOG says `oldUserId` changes meaning.

A criterion that wasn't run is reported as not run, never as passed.

## Not verified

We haven't sent a real order through 360dialog's servers. The shapes come from Meta's docs, and 360dialog says it [forwards them unchanged](https://github.com/360Dialog-berlin/chat-adapter/blob/main/sample-messages.md). `new_user_id` isn't in Meta's or 360dialog's docs; one real `system` webhook from their logs would settle it.

## Changed after the attack

26 December 2026, after the second agent's check (`LOG.md`). Everything above is as it was written before the fix, except for the paths to the logs. Where it differs from this section, this section counts.

**What was wrong above.** "That same Postgres workflow will stop on an order" fell short. With `raw` in version 1, it stopped on 9 of the 25 samples, a thumbs-up among them. A Google Sheet with automatic columns also got a new one, so three changes reached existing workflows, not two.

**What changes.** Version 1 no longer gets `raw`, on any message. Its items are those of 1.0.2, except for the corrected user IDs, now the only change that reaches existing workflows. That is what the repo's `.agents/versioning.md` asks for.

**What it costs.** A shop that already uses the trigger still doesn't get its orders after updating. It has to replace the trigger. The node now says so on screen, on version 1 only, and so do the README and the CHANGELOG.

**Criteria**

- 1, 2 and 3 apply to version 1.1. In version 1, those messages give the same item as 1.0.2.
- 4 covers every sample except the two `system` ones, which 8 covers.
- 9: the six content tests run on version 1.1.
- 10 also covers the seven breaks that the second agent found the tests let through.
- 12 still holds: the new on-screen notice isn't a setting.
- 14 (new). 360dialog's own template starts on 1.1, so whoever begins with it gets `raw`.
- 15 (new). The notice in the node doesn't say that `newUserId` means a new phone number. Meta also sends it when only the ID can be reported.

**Also lost in version 1**, and missing from the list in "Out of scope": the new phone number when a customer changes it (`system.wa_id`) and the group a message was sent in (`group_id`).

**Kept apart.** Photos from the chat history sync start workflows as if they were new messages. 1.0.2 already did that, so the fix is in its own branch and patch (`ignore-history-sync.patch`).
