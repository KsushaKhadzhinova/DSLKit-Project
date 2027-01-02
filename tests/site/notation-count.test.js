import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLACES, registryCount, syncPlaces } from '../../ci/notation-count.mjs';

test('every text that states the number of notations agrees with the NOTATIONS registry', async () => {
  const count = await registryCount();
  const stale = syncPlaces(count);
  assert.deepEqual(
    stale,
    [],
    `Notation count is ${count} in site/js/notations/index.js. Update here: run "node ci/notation-count.mjs --write" (places: ${PLACES.map(([file]) => file).join(', ')})`,
  );
});
