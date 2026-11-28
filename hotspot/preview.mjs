// Render the MikroTik hotspot pages with sample values so they can be viewed in a normal browser.
//   node hotspot/preview.mjs [outDir]
// RouterOS template syntax handled: $(var), $(if var) … $(else) … $(endif)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(here, '.preview'));
mkdirSync(out, { recursive: true });

const base = {
  'link-login-only': '#',
  'link-login': 'login.html',
  'link-orig': '',
  'link-logout': 'logout.html',
  'link-redirect': 'status-data.html',
  'chap-id': '', // preview uses PAP so md5.js isn't needed
  username: '',
};

const scenarios = [
  ['login.html', 'login.html', {}],
  ['login.html', 'login-error.html', { error: 'invalid username or password', username: 'flat-2-ada' }],
  ['login.html', 'login-expired.html', { error: 'user flat-2-ada is disabled', username: 'flat-2-ada' }],
  ['login.html', 'login-device-limit.html', { error: 'no more sessions are allowed for user', username: 'flat-2-ada' }],
  ['alogin.html', 'alogin.html', { username: 'flat-2-ada' }],
  [
    'status.html',
    'status-data.html',
    {
      username: 'flat-3-chioma',
      uptime: '2h14m',
      'bytes-out-nice': '1.8 GiB',
      'bytes-in-nice': '212.4 MiB',
      'limit-bytes-total': String(20 * 1024 ** 3),
      'remain-bytes-total': String(Math.round(13.6 * 1024 ** 3)),
    },
  ],
  [
    'status.html',
    'status-unlimited.html',
    { username: 'flat-1-ada', uptime: '5h02m', 'bytes-out-nice': '6.3 GiB', 'bytes-in-nice': '640.0 MiB', 'limit-bytes-total': '0' },
  ],
  ['terms.html', 'terms.html', {}],
  ['logout.html', 'logout.html', { uptime: '2h14m', 'bytes-out-nice': '1.8 GiB', 'bytes-in-nice': '212.4 MiB' }],
];

function render(tpl, vars) {
  const v = (k) => vars[k] ?? '';
  return tpl
    .replace(/\$\(if ([\w-]+)\)([\s\S]*?)(?:\$\(else\)([\s\S]*?))?\$\(endif\)/g, (_, k, yes, no = '') => (v(k) && v(k) !== '0' ? yes : no))
    .replace(/\$\(([\w-]+)\)/g, (_, k) => v(k));
}

await import('./build-terms.mjs'); // keep terms.html in sync with terms.json
const links = [];
for (const [src, dest, vars] of scenarios) {
  const html = render(readFileSync(path.join(here, src), 'utf8'), { ...base, ...vars })
    // Point portal links at the local dev server for previewing.
    .replaceAll('https://admin.pulsefibre.ng', 'http://localhost:5173');
  writeFileSync(path.join(out, dest), html);
  links.push(`<li><a href="${dest}">${dest}</a></li>`);
}
writeFileSync(
  path.join(out, 'index.html'),
  `<!doctype html><meta charset="utf-8"><title>Hotspot preview</title><body style="font:16px system-ui;padding:24px"><h1>PulseFibre Wi-Fi pages (preview)</h1><ul>${links.join('')}</ul>`,
);
console.log(out);
