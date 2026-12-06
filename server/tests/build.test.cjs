// src/build.cjs: the CLIENT_BUILD switch (docs/BUILD-c4e0fb041d42.md).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const build = require('../src/build.cjs');

test('the mirror build is the default and the live build is opt-in', () => {
  assert.equal(build.pick(''), build.MIRROR);
  assert.equal(build.pick(undefined), build.MIRROR);
  assert.equal(build.pick(' C4E0FB041D42 '), build.LIVE);
  assert.equal(build.isLive(build.LIVE), true);
  assert.equal(build.isLive(build.MIRROR), false);
});

test('an unknown build is refused rather than served with the wrong layouts', () => {
  assert.throws(() => build.pick('29ee050459b0'), /CLIENT_BUILD/);
});
