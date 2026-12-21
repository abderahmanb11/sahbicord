import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSdpSignalPayload,
  classifyRemoteVideoStream,
  getStageGridClass,
  isPolitePeer,
  parseSdpSignalPayload,
} from './voice.ts';

test('isPolitePeer assigns opposite roles deterministically', () => {
  assert.equal(isPolitePeer('alice', 'bob'), true);
  assert.equal(isPolitePeer('bob', 'alice'), false);
});

test('buildSdpSignalPayload and parseSdpSignalPayload round-trip stream metadata', () => {
  const payload = buildSdpSignalPayload(
    { type: 'offer', sdp: 'v=0' },
    { cameraStreamId: 'cam-1', screenStreamId: 'scr-1' },
  );
  const parsed = parseSdpSignalPayload(JSON.stringify(payload));
  assert.deepEqual(parsed, {
    sdp: { type: 'offer', sdp: 'v=0' },
    meta: { cameraStreamId: 'cam-1', screenStreamId: 'scr-1' },
  });
});

test('parseSdpSignalPayload handles legacy flat SDP payloads safely', () => {
  const parsed = parseSdpSignalPayload(JSON.stringify({ type: 'answer', sdp: 'v=0\r\n' }));
  assert.deepEqual(parsed, {
    sdp: { type: 'answer', sdp: 'v=0\r\n' },
    meta: { cameraStreamId: null, screenStreamId: null },
  });
  assert.equal(parseSdpSignalPayload('not-json'), null);
});

test('classifyRemoteVideoStream prefers explicit stream IDs and falls back to flags', () => {
  assert.equal(
    classifyRemoteVideoStream('scr-1', { cameraStreamId: 'cam-1', screenStreamId: 'scr-1' }, false, true),
    'screen',
  );
  assert.equal(
    classifyRemoteVideoStream('cam-1', { cameraStreamId: 'cam-1', screenStreamId: 'scr-1' }, true, true),
    'camera',
  );
  assert.equal(
    classifyRemoteVideoStream('unknown', undefined, true, false),
    'screen',
  );
  assert.equal(
    classifyRemoteVideoStream('unknown', undefined, true, true),
    'camera',
  );
});

test('getStageGridClass picks balanced layouts by tile count', () => {
  assert.match(getStageGridClass(1), /grid-cols-1/);
  assert.match(getStageGridClass(2), /md:grid-cols-2/);
  assert.match(getStageGridClass(6), /xl:grid-cols-3/);
});
