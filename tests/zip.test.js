const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const Z = require('../extension/lib/zip.js');

test('crc32 matches the standard check value', () => {
  assert.strictEqual(Z.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('buildZip writes an archive that unzip can read back', () => {
  const files = [
    { name: 'Cozy autumn table-123.mp4', data: new Uint8Array([0, 1, 2, 3, 255]) },
    { name: 'Café photo-456.jpg', data: new TextEncoder().encode('hello photo') },
    { name: 'empty.txt', data: new Uint8Array(0) }
  ];
  const buf = Buffer.concat(Z.buildZip(files).map((p) => Buffer.from(p)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-test-'));
  const zip = path.join(dir, 'out.zip');
  fs.writeFileSync(zip, buf);
  const py = `import zipfile,sys,json
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
print(json.dumps({i.filename: list(z.read(i)) for i in z.infolist()}))`;
  const out = JSON.parse(execFileSync('python3', ['-c', py, zip]).toString());
  assert.deepStrictEqual(Object.keys(out), files.map((f) => f.name));
  assert.deepStrictEqual(out['Cozy autumn table-123.mp4'], [0, 1, 2, 3, 255]);
  assert.strictEqual(Buffer.from(out['Café photo-456.jpg']).toString(), 'hello photo');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('uniqueNames keeps names distinct, case-insensitively', () => {
  assert.deepStrictEqual(Z.uniqueNames(['a.jpg', 'A.jpg', 'a.jpg', 'b']), ['a.jpg', 'A (2).jpg', 'a (3).jpg', 'b']);
});
