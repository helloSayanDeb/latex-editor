// Regression tests for PDF Page-1 thumbnail API boundaries and preview retention cleanup.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');

function loadTs(relPath, stubs = {}) {
  const filename = path.resolve(repoRoot, relPath);
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = [path.join(repoRoot, 'node_modules'), ...module.paths];
  const req = mod.require.bind(mod);
  mod.require = (name) => {
    if (name in stubs) return stubs[name];
    if (name.startsWith('@/')) {
      const target = path.resolve(repoRoot, 'src', name.slice(2));
      for (const ext of ['.ts', '.tsx', '.js', '.jsx']) {
        if (fs.existsSync(target + ext)) {
          return loadTs(path.relative(repoRoot, target + ext), stubs);
        }
      }
    }
    return req(name);
  };
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  mod._compile(compiled, filename);
  return mod.exports;
}

function makePng(totalBytes = 64) {
  const buf = Buffer.alloc(totalBytes, 0x41);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  return buf;
}

function makeWebp(totalBytes = 64) {
  const buf = Buffer.alloc(totalBytes, 0x42);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(totalBytes - 8, 4);
  buf.write('WEBP', 8, 'ascii');
  return buf;
}

function createNextResponseMock() {
  class MockNextResponse {
    constructor(body, init = {}) {
      this._body = body;
      this.status = init.status ?? 200;
      this.headers = new Headers(init.headers);
    }
    static json(data, init = {}) {
      const res = new MockNextResponse(JSON.stringify(data), {
        status: init.status ?? 200,
        headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
      });
      res._json = data;
      return res;
    }
    async json() {
      return this._json !== undefined ? this._json : JSON.parse(Buffer.from(this._body).toString('utf8'));
    }
    async arrayBuffer() {
      const b = typeof this._body === 'string' ? Buffer.from(this._body) : Uint8Array.from(this._body);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    }
  }
  return MockNextResponse;
}

function makePostRequest(buf, headers = {}) {
  return {
    headers: new Headers(headers),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  };
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vezquill-thumb-regress-'));
  try {
    // 1. preview-retention.ts boundaries
    const { purgePreviews } = loadTs('src/lib/preview-retention.ts');
    assert.throws(() => purgePreviews(root, 2), /Invalid preview retention/);

    const retentionDir = path.join(root, 'retention');
    const pWithIndex = path.join(retentionDir, 'with-index', '.synctex_cache');
    const pNoIndex = path.join(retentionDir, 'no-index', '.synctex_cache');
    const pFresh = path.join(retentionDir, 'fresh', '.synctex_cache');
    const externalDir = path.join(root, 'external-target');
    fs.mkdirSync(pWithIndex, { recursive: true });
    fs.mkdirSync(pNoIndex, { recursive: true });
    fs.mkdirSync(pFresh, { recursive: true });
    fs.mkdirSync(externalDir, { recursive: true });

    const oldDate = new Date(Date.now() - 10 * 86400_000);
    fs.writeFileSync(path.join(pWithIndex, 'source-root.json'), JSON.stringify({ pdf: 'main.pdf' }));
    fs.writeFileSync(path.join(pWithIndex, 'main.pdf'), 'pdf');
    fs.writeFileSync(path.join(pWithIndex, 'main.synctex.gz'), 'gz');
    fs.writeFileSync(path.join(pWithIndex, 'page1-thumb.webp'), 'webp');
    fs.writeFileSync(path.join(pWithIndex, 'keep.tex'), 'keep');
    fs.utimesSync(path.join(pWithIndex, 'source-root.json'), oldDate, oldDate);

    fs.writeFileSync(path.join(pNoIndex, 'page1-thumb.png'), 'old-png');
    fs.writeFileSync(path.join(pNoIndex, 'page1-thumb.webp'), 'fresh-webp');
    fs.writeFileSync(path.join(pNoIndex, 'keep.tex'), 'keep');
    fs.utimesSync(path.join(pNoIndex, 'page1-thumb.png'), oldDate, oldDate);

    fs.writeFileSync(path.join(pFresh, 'page1-thumb.webp'), 'fresh');
    fs.writeFileSync(path.join(pFresh, 'keep.tex'), 'keep');

    fs.writeFileSync(path.join(externalDir, 'page1-thumb.webp'), 'secret');
    fs.utimesSync(path.join(externalDir, 'page1-thumb.webp'), oldDate, oldDate);
    const symParent = path.join(retentionDir, 'sym-cache-proj');
    fs.mkdirSync(symParent, { recursive: true });
    fs.symlinkSync(externalDir, path.join(symParent, '.synctex_cache'), 'junction');

    assert.equal(purgePreviews(retentionDir, 7), 2);
    assert.deepEqual(fs.readdirSync(pWithIndex), ['keep.tex']);
    assert.deepEqual(fs.readdirSync(pNoIndex).sort(), ['keep.tex', 'page1-thumb.webp']);
    assert.deepEqual(fs.readdirSync(pFresh).sort(), ['keep.tex', 'page1-thumb.webp']);
    assert.equal(fs.existsSync(path.join(externalDir, 'page1-thumb.webp')), true);

    // 2. Thumbnail API route handler boundaries
    const projectsDir = path.join(root, 'projects');
    const activeId = 'proj-active-1';
    const recycledId = 'proj-recycled-1';
    const symlinkId = 'proj-symlink-1';
    const activeDir = path.join(projectsDir, activeId);
    const recycledDir = path.join(projectsDir, '.recycle', recycledId);
    const symlinkDir = path.join(projectsDir, symlinkId);

    fs.mkdirSync(activeDir, { recursive: true });
    fs.writeFileSync(path.join(activeDir, 'project.json'), JSON.stringify({ id: activeId }));
    fs.mkdirSync(path.join(recycledDir, '.synctex_cache'), { recursive: true });
    fs.writeFileSync(path.join(recycledDir, 'project.json'), JSON.stringify({ id: recycledId }));
    const recycledThumb = makeWebp(96);
    fs.writeFileSync(path.join(recycledDir, '.synctex_cache', 'page1-thumb.webp'), recycledThumb);
    fs.mkdirSync(symlinkDir, { recursive: true });
    fs.writeFileSync(path.join(symlinkDir, 'project.json'), JSON.stringify({ id: symlinkId }));
    fs.symlinkSync(externalDir, path.join(symlinkDir, '.synctex_cache'), 'junction');

    const MockNextResponse = createNextResponseMock();
    const route = loadTs('src/app/api/projects/[id]/thumbnail/route.ts', {
      'next/server': { NextResponse: MockNextResponse },
      '@/lib/data-path': { PROJECTS_DIR: projectsDir },
      '@/lib/request-limits': { acquireJob: () => () => {} },
    });

    // Invalid IDs
    for (const badId of ['..', '../escape', 'bad$id', 'a.b']) {
      assert.equal((await route.GET({}, { params: Promise.resolve({ id: badId }) })).status, 400);
      assert.equal(
        (await route.POST(makePostRequest(makePng()), { params: Promise.resolve({ id: badId }) })).status,
        400
      );
    }

    // Missing project
    assert.equal((await route.GET({}, { params: Promise.resolve({ id: 'missing-id' }) })).status, 404);
    assert.equal(
      (await route.POST(makePostRequest(makePng()), { params: Promise.resolve({ id: 'missing-id' }) })).status,
      404
    );

    // Upfront Content-Length > 262144 without buffering body
    let buffered = false;
    const clRes = await route.POST(
      {
        headers: new Headers({ 'content-length': '262145' }),
        arrayBuffer: async () => {
          buffered = true;
          return new ArrayBuffer(0);
        },
      },
      { params: Promise.resolve({ id: activeId }) }
    );
    assert.equal(clRes.status, 413);
    assert.equal(buffered, false);

    // Empty, oversize, and invalid magic bytes
    assert.equal(
      (await route.POST(makePostRequest(Buffer.alloc(0)), { params: Promise.resolve({ id: activeId }) })).status,
      400
    );
    assert.equal(
      (await route.POST(makePostRequest(makePng(262145)), { params: Promise.resolve({ id: activeId }) })).status,
      413
    );
    assert.equal(
      (await route.POST(makePostRequest(Buffer.from('GIF89a123456')), { params: Promise.resolve({ id: activeId }) })).status,
      400
    );
    assert.equal(
      (await route.POST(makePostRequest(Buffer.from('RIFF1234AVI ')), { params: Promise.resolve({ id: activeId }) })).status,
      400
    );

    // Exact 262144 boundary + WebP <-> PNG alternate extension cleanup
    const exactRes = await route.POST(makePostRequest(makePng(262144)), {
      params: Promise.resolve({ id: activeId }),
    });
    assert.equal(exactRes.status, 200);
    assert.deepEqual(await exactRes.json(), { ok: true, format: 'png' });
    assert.equal(fs.existsSync(path.join(activeDir, '.synctex_cache', 'page1-thumb.png')), true);

    const webpRes = await route.POST(makePostRequest(makeWebp(120)), {
      params: Promise.resolve({ id: activeId }),
    });
    assert.equal(webpRes.status, 200);
    assert.deepEqual(await webpRes.json(), { ok: true, format: 'webp' });
    assert.equal(fs.existsSync(path.join(activeDir, '.synctex_cache', 'page1-thumb.webp')), true);
    assert.equal(fs.existsSync(path.join(activeDir, '.synctex_cache', 'page1-thumb.png')), false);

    const getActive = await route.GET({}, { params: Promise.resolve({ id: activeId }) });
    assert.equal(getActive.status, 200);
    assert.equal(getActive.headers.get('content-type'), 'image/webp');
    assert.equal(getActive.headers.get('x-content-type-options'), 'nosniff');

    const cache = path.join(activeDir, '.synctex_cache');
    const preview = () => route.GET({ nextUrl: new URL('http://localhost/?preview=full') }, { params: Promise.resolve({ id: activeId }) });
    fs.writeFileSync(path.join(cache,'main.pdf'), '%PDF-legacy');
    fs.writeFileSync(path.join(cache,'source-root.json'), JSON.stringify({pdf:'main.pdf'}));
    assert.equal((await preview()).headers.get('x-preview-type'), 'legacy');
    fs.writeFileSync(path.join(cache,'source-root.json'), JSON.stringify({pdf:'main.pdf',chapter:true}));
    assert.equal((await preview()).status,404);
    fs.writeFileSync(path.join(cache,'full-preview.bin'), '%PDF-full');
    assert.equal(Buffer.from(await (await preview()).arrayBuffer()).toString(),'%PDF-full');

    // Recycled project: POST 404, GET 200
    assert.equal(
      (await route.POST(makePostRequest(makePng()), { params: Promise.resolve({ id: recycledId }) })).status,
      404
    );
    const getRecycled = await route.GET({}, { params: Promise.resolve({ id: recycledId }) });
    assert.equal(getRecycled.status, 200);
    assert.deepEqual(Buffer.from(await getRecycled.arrayBuffer()), recycledThumb);

    // Symlinked .synctex_cache: POST 400, GET 404
    assert.equal(
      (await route.POST(makePostRequest(makePng()), { params: Promise.resolve({ id: symlinkId }) })).status,
      400
    );
    assert.equal((await route.GET({}, { params: Promise.resolve({ id: symlinkId }) })).status, 404);

    console.log('PASS: thumbnail API boundaries and preview retention cleanup');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
