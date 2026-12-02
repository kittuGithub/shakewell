const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

test('Metro reads PNG dimensions with the patched image-size API', async () => {
  const metroDirectory = path.dirname(require.resolve('metro/package.json'));
  const { getAssetData } = require(path.join(metroDirectory, 'src', 'Assets.js'));
  const result = await getAssetData(path.resolve('assets/icon.png'), 'assets/icon.png', [], null, '/assets');
  assert.equal(result.width, 1024);
  assert.equal(result.height, 1024);
});
