// Integrity check for the deployed web app (app/). Runs in CI on every push.
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';

const fail = (m) => { console.error(`FAIL: ${m}`); process.exitCode = 1; };
const ok = (m) => console.log(`ok   ${m}`);
const read = (p) => fs.readFileSync(p, 'utf8');

// 1. Manifest
try { const m = JSON.parse(read('app/manifest.webmanifest')); if (!m.name || !m.start_url) fail('manifest lacks name/start_url'); else ok('manifest parses'); } catch (e) { fail(`manifest: ${e.message}`); }

// 2. Service worker: parses and every precached file exists
const sw = read('app/service-worker.js');
try { new vm.Script(sw); ok('service worker parses'); } catch (e) { fail(`service worker: ${e.message}`); }
const shell = JSON.parse(/const SHELL = (\[.*?\]);/.exec(sw)?.[1] ?? '[]');
if (!shell.length) fail('service worker has no SHELL list');
for (const f of shell) { const p = `app/${f.replace(/^\.\//, '')}`; if (f === './') continue; if (!fs.existsSync(p)) fail(`precached file missing: ${p}`); }
ok(`${shell.length} precached entries present`);
const cacheVer = /ufc-v([^'"-]+(?:-[a-z]+\.\d+)?)/.exec(sw)?.[1];

// 3. Inline scripts of both editions parse; version matches the service worker
for (const page of ['app/index.html', 'app/ufc-offline-full.html']) {
  const html = read(page);
  const scripts = [...html.matchAll(/<script(?![^>]*type="application\/(?:octet-stream|json)")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.trim());
  if (!scripts.length) { fail(`${page}: no script`); continue; }
  for (const s of scripts) { try { new vm.Script(s); } catch (e) { fail(`${page}: script does not parse (${e.message})`); } }
  ok(`${page}: ${scripts.length} script(s) parse`);
  if (cacheVer && !html.includes(cacheVer)) fail(`${page}: version ${cacheVer} from the service worker not found`);
  if (!html.includes('DR. AHMED ELSHEWI')) fail(`${page}: watermark missing`);
  if (/sk-ant-[A-Za-z0-9]|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(html)) fail(`${page}: looks like a secret is embedded`);
}

// 4. Offline vocabularies decompress
for (const f of fs.readdirSync('app/vocab')) {
  try { const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(`app/vocab/${f}`)).toString('utf8')); ok(`vocab ${f} (${Object.keys(j).length} keys)`); } catch (e) { fail(`vocab ${f}: ${e.message}`); }
}

// 5. Root link opens the app
if (!/\.\/app\//.test(read('index.html'))) fail('root index.html does not open ./app/'); else ok('root link opens ./app/');
if (process.exitCode) console.error('App integrity check FAILED'); else console.log('App integrity check passed');
