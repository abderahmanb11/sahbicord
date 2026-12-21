export interface StreamMeta {
  cameraStreamId: string | null;
  screenStreamId: string | null;
}

export interface ParsedSdpSignal {
  sdp: RTCSessionDescriptionInit;
  meta: StreamMeta;
}

/**
 * Deterministic Perfect Negotiation role assignment so simultaneous
 * camera / screen-share renegotiations never deadlock.
 */
export function isPolitePeer(myUid: string, remoteUid: string): boolean {
  return myUid < remoteUid;
}

export function buildSdpSignalPayload(
  sdp: RTCSessionDescriptionInit,
  meta: StreamMeta,
): ParsedSdpSignal {
  return {
    sdp,
    meta: {
      cameraStreamId: meta.cameraStreamId || null,
      screenStreamId: meta.screenStreamId || null,
    },
  };
}

export function parseSdpSignalPayload(rawPayload: string): ParsedSdpSignal | null {
  if (!rawPayload) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawPayload);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;

  if (obj.sdp && typeof obj.sdp === 'object') {
    const metaObj = (obj.meta && typeof obj.meta === 'object'
      ? obj.meta
      : {}) as Record<string, unknown>;
    return {
      sdp: obj.sdp as RTCSessionDescriptionInit,
      meta: {
        cameraStreamId:
          typeof metaObj.cameraStreamId === 'string' ? metaObj.cameraStreamId : null,
        screenStreamId:
          typeof metaObj.screenStreamId === 'string' ? metaObj.screenStreamId : null,
      },
    };
  }

  if (typeof obj.type === 'string' && typeof obj.sdp === 'string') {
    return {
      sdp: { type: obj.type as RTCSdpType, sdp: obj.sdp },
      meta: { cameraStreamId: null, screenStreamId: null },
    };
  }

  return null;
}

export function classifyRemoteVideoStream(
  streamId: string,
  meta: StreamMeta | undefined,
  peerScreenSharing: boolean,
  peerVideoOn: boolean,
): 'screen' | 'camera' {
  if (meta?.screenStreamId && streamId === meta.screenStreamId) {
    return 'screen';
  }
  if (meta?.cameraStreamId && streamId === meta.cameraStreamId) {
    return 'camera';
  }
  if (peerScreenSharing && !peerVideoOn) {
    return 'screen';
  }
  return 'camera';
}

export function getStageGridClass(tileCount: number): string {
  if (tileCount <= 1) return 'grid-cols-1 max-w-3xl mx-auto';
  if (tileCount === 2) return 'grid-cols-1 md:grid-cols-2';
  if (tileCount <= 4) return 'grid-cols-1 sm:grid-cols-2';
  return 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3';
}
