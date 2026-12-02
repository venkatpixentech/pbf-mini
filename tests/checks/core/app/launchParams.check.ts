// Self-check: node --experimental-strip-types --no-warnings tests/checks/core/app/launchParams.check.ts
import assert from 'node:assert/strict';

import { createLaunchReader, parseLaunchParams, stripToken } from '../../../../src/core/app/launchParams.ts';

// parsing: hash wins over the query string, https links only
const p = parseLaunchParams({ search: '?token=q&lang=de', hash: '#/home?token=h&currency=eur&lobbyUrl=http://x' });
assert.equal(p.token, 'h');
assert.equal(p.language, 'de');
assert.equal(p.currency, 'EUR');
assert.equal(p.lobbyUrl, null);

// stripping: both places, other parameters and the hash path kept
assert.equal(stripToken({ search: '?lang=de', hash: '#/home?currency=EUR' }), null, 'no token: URL untouched');
assert.deepEqual(stripToken({ search: '?token=a&lang=de', hash: '#/home?token=b&currency=EUR' }), {
  search: '?lang=de',
  hash: '#/home?currency=EUR',
});
assert.deepEqual(stripToken({ search: '?token=a', hash: '#/home?token=b' }), { search: '', hash: '#/home' });
assert.deepEqual(stripToken({ search: '', hash: '#?token=b' }), { search: '', hash: '' });
assert.deepEqual(stripToken({ search: '?token=a&token=c&x=1', hash: '' }), { search: '?x=1', hash: '' });

// the reader: captures the token once, keeps it in memory, removes it from the URL, still follows later changes
const location = { pathname: '/game/', search: '?token=abc&lang=de', hash: '#/home?currency=EUR' };
const urls: string[] = [];
const read = createLaunchReader({
  location,
  replaceUrl: (url) => {
    urls.push(url);
    const at = url.indexOf('#');
    const beforeHash = at < 0 ? url : url.slice(0, at);
    location.search = beforeHash.includes('?') ? beforeHash.slice(beforeHash.indexOf('?')) : '';
    location.hash = at < 0 ? '' : url.slice(at);
  },
});
const first = read();
assert.equal(first.token, 'abc');
assert.deepEqual(urls, ['/game/?lang=de#/home?currency=EUR'], 'token removed, the rest kept');
location.hash = '#/home?lang=fr'; // the operator changes the language later
const later = read();
assert.equal(later.token, 'abc', 'the token captured at launch is kept for the session');
assert.equal(later.language, 'fr', 'a later language change is still read');
assert.equal(urls.length, 1, 'no rewrite when there is no token');
location.hash = '#/home?token=zzz&lang=fr'; // a token appearing later is removed but does not replace the session one
assert.equal(read().token, 'abc');
assert.equal(location.hash, '#/home?lang=fr');

console.log('launchParams.check: ok (parse, strip query and hash, memory token, later language change)');
