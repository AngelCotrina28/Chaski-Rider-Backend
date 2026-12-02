const {test} = require("node:test");
const assert = require("node:assert/strict");
const {initializeApp, deleteApp} = require("firebase-admin/app");
const {getFirestore} = require("firebase-admin/firestore");
const {randomBytes} = require("node:crypto");
const {enqueue, sendNext} = require("../food-outbox");

test("duplicate mobile action, lost Food ACK and reassignment preserve order", async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "Firestore emulator required");
  const app = initializeApp({projectId: process.env.GCLOUD_PROJECT || "demo-chaski-outbox"}, "outbox");
  const db = getFirestore(app);
  try {
    const orderId = randomBytes(32).toString("hex");
    const body = {orderId, eventType: "ASSIGNMENT_RELEASED", assignment: {id: "first", version: 1}};
    const [first, duplicate] = await Promise.all([enqueue(db, "release", body, 3), enqueue(db, "release", body, 3)]);
    assert.deepEqual(first, duplicate);
    assert.equal(first.eventSequence, 4);
    const second = await enqueue(db, "accept", {...body, eventType: "ASSIGNMENT_ACCEPTED", assignment: {id: "second", version: 2}}, 3);
    assert.equal(second.eventSequence, 5);
    await assert.rejects(enqueue(db, "release", {...body, reason: "changed"}, 3));
    await assert.rejects(sendNext(db, orderId, async e => {assert.deepEqual(e, first); throw Error("lost ACK");}), /lost ACK/);
    await assert.rejects(sendNext(db, orderId, async () => ({})), /acknowledgement/);
    for (const expected of [first, second]) {
      assert.equal(await sendNext(db, orderId, async e => {
        assert.deepEqual(e, expected);
        return {orderId, eventId: e.eventId, applied: true, lastEventSequence: e.eventSequence};
      }), true);
    }
    assert.equal(await sendNext(db, orderId, () => assert.fail()), false);
  } finally { await deleteApp(app); }
});
