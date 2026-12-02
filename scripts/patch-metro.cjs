const fs = require('node:fs');
const path = require('node:path');

// Metro 0.83 passes file paths to image-size 1. The security-patched image-size 2
// accepts bytes. Keep that adapter at the call site, including ZIP-backed files.
const metroDirectory = path.dirname(require.resolve('metro/package.json'));
const filename = path.join(metroDirectory, 'src', 'Assets.js');
const source = fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
const previous = `  const isImageInput = assetInfo.files[0].includes(".zip/")
    ? _fs.default.readFileSync(assetInfo.files[0])
    : assetInfo.files[0];`;
const replacement = `  const isImageInput = isImage
    ? _fs.default.readFileSync(assetInfo.files[0])
    : null;`;

if (source.includes(previous)) {
  fs.writeFileSync(filename, source.replace(previous, replacement));
  console.log('Applied Metro compatibility for the patched image-size API.');
} else if (!source.includes(replacement)) {
  throw new Error('Metro asset handling changed. Review the image-size adapter before building.');
}
