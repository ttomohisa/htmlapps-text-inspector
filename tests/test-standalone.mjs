import {execFileSync} from 'node:child_process';
function expandAboutSource() {
  const script = "$t=[IO.File]::ReadAllText((Join-Path $PWD 'src/index.template.html'));" +
    "$s=& ./scripts/expand-app-info.ps1 -Template $t;" +
    "[Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)))";
  const bytes = execFileSync('pwsh', ['-NoProfile','-Command',script],
    {cwd: new URL('../', import.meta.url), encoding:'utf8', maxBuffer: 12 * 1024 * 1024});
  return Buffer.from(bytes, 'base64').toString('utf8');
}

function normalizeAboutBuild(value) {
  return value.replace(/ data-built="\d{4}-\d\d-\d\d \d\d:\d\d UTC" data-revision="(?:[a-f0-9]{40})?"/g, ' data-built="BUILD_TIME" data-revision=""')
    .replace(/(https:\/\/github\.com\/ttomohisa\/htmlapps-text-inspector)\/tree\/[0-9a-f]{40}(?=["<])/g, '$1')
    .replace(/(<span data-bk-en>Built<\/span><\/dt><dd(?: id="builtAt")?>)\d{4}-\d\d-\d\d \d\d:\d\d UTC<\/dd>/g, '$1BUILD_TIME</dd>');
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import vm from 'node:vm';
import { test } from 'node:test';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const readable = read('dist/index.html');
const selfExtract = read('dist/index.self-extract.html');

test('root download is the exact readable release', () => {
  assert.equal(read('text-inspector.html'), readable, 'rebuild the root download together with dist');
});

test('standalone output matches the current source template', () => {
  const config = JSON.parse(read('app.config.json'));
  const report = JSON.parse(read('dist/build-size-report.json').replace(/^\uFEFF/, ''));
  const expected = expandAboutSource().replaceAll('{{VERSION}}', config.version).replaceAll('{{BUILD_TIMESTAMP}}', report.generatedAt);
  const stable = text => normalizeAboutBuild(text).replace(/\r/g, '');
  assert.equal(stable(readable), stable(expected), 'rebuild stale standalone artifacts');
  assert.equal(Buffer.byteLength(readable), report.readableBytes);
  assert.equal(Buffer.byteLength(selfExtract), report.selfExtractBytes);
});

test('self-extract payload restores the exact readable release', () => {
  const payload = selfExtract.match(/atob\("([A-Za-z0-9+/=]+)"\)/)?.[1];
  assert.ok(payload);
  assert.equal(gunzipSync(Buffer.from(payload, 'base64')).toString('utf8'), readable);
});

test('readable release includes the native modal root and body scroll lock', () => {
  const css = readable.match(/<style>([\s\S]*?)<\/style>/)[1];
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  for (const element of ['html', 'body']) {
    const selector = `${element}:has(dialog:modal)`;
    const rule = rules.find(([, selectors]) => selectors.split(',').some(value => value.trim() === selector));
    assert.ok(rule, `${selector} must be present in the generated release`);
    assert.match(rule[2], /(?:^|;)\s*overflow\s*:\s*hidden\s*(?:;|$)/);
  }
});

test('release JavaScript parses and preserves offline CSP and app boundaries', () => {
  for (const html of [readable, selfExtract]) {
    for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
  }
  for (const marker of ["connect-src 'none'", 'APP:BEGIN', 'APP:END', 'APP:HELP:BEGIN', 'APP:HELP:END']) assert.ok(readable.includes(marker));
  const sources = /<a (?:class="footer-link"|data-bk-source) href="https:\/\/github\.com\/ttomohisa\/htmlapps-text-inspector(?:\/tree\/[0-9a-f]{40})?"/g;
  assert.equal(readable.match(sources)?.length, 2, 'Only explicit source links are allowed');
  assert.doesNotMatch(readable.replace(sources, '<a '), /<script[^>]+src=|<link[^>]+rel=["']stylesheet["'][^>]+href=|<iframe|(?:src|href)=["']https?:\/\//i);
});
