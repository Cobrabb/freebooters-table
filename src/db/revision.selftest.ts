import assert from "node:assert/strict";
import {
  assertExpectedRevision,
  nextRevision,
  parseExpectedRevision,
  REVISION_CONFLICT,
} from "./revision.js";

assert.equal(parseExpectedRevision(undefined), undefined);
assert.equal(parseExpectedRevision(null), undefined);
assert.equal(parseExpectedRevision(""), undefined);
assert.equal(parseExpectedRevision("3"), 3);
assert.equal(parseExpectedRevision(4.9), 4);
assert.equal(parseExpectedRevision(-1), undefined);

assert.equal(nextRevision(1), 2);
assert.equal(nextRevision(0), 1);

const match = assertExpectedRevision(3, 3);
assert.equal(match.ok, true);

const stale = assertExpectedRevision(3, 2);
assert.equal(stale.ok, false);
if (!stale.ok) {
  assert.equal(stale.error, REVISION_CONFLICT);
  assert.equal(stale.revision, 3);
}

const missingRequired = assertExpectedRevision(1, undefined, { require: true });
assert.equal(missingRequired.ok, false);

const missingOptional = assertExpectedRevision(1, undefined, {
  require: false,
});
assert.equal(missingOptional.ok, true);

console.log("revision.selftest: ok");
