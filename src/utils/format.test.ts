import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInviteUrl,
  generateInviteCode,
  getShareableOrigin,
  parseMessageSegments,
  sanitizeChannelSlug,
} from './format.ts';

test('parseMessageSegments splits plain text, URLs, and image URLs safely', () => {
  const segments = parseMessageSegments(
    'Check this out https://example.com/photo.png and https://example.com/docs',
  );
  assert.equal(segments.length, 4);
  assert.deepEqual(segments[0], { type: 'text', value: 'Check this out ', isImage: false });
  assert.deepEqual(segments[1], {
    type: 'link',
    value: 'https://example.com/photo.png',
    isImage: true,
  });
  assert.deepEqual(segments[2], { type: 'text', value: ' and ', isImage: false });
  assert.deepEqual(segments[3], {
    type: 'link',
    value: 'https://example.com/docs',
    isImage: false,
  });
});

test('getShareableOrigin converts ais-dev preview URL to shareable ais-pre URL', () => {
  assert.equal(
    getShareableOrigin('https://ais-dev-abc123.europe-west2.run.app/'),
    'https://ais-pre-abc123.europe-west2.run.app',
  );
  assert.equal(
    getShareableOrigin('https://sahbicord.example.com/'),
    'https://sahbicord.example.com',
  );
});

test('buildInviteUrl trims trailing slash, upgrades dev origin, and uppercases code', () => {
  assert.equal(
    buildInviteUrl('https://ais-dev-xyz.run.app/', 'a1b2c3'),
    'https://ais-pre-xyz.run.app/?invite=A1B2C3',
  );
});

test('generateInviteCode produces strictly 6 uppercase alphanumeric characters', () => {
  const code = generateInviteCode(6);
  assert.match(code, /^[A-Z0-9]{6}$/);
});

test('sanitizeChannelSlug normalizes channel names cleanly', () => {
  assert.equal(sanitizeChannelSlug('  FIFA Night #1! '), 'fifa-night-1');
});
