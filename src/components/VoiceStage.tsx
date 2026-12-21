import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  MessageSquare,
  Maximize2,
  Minimize2,
  LayoutGrid,
  Menu,
  Users,
  Pin,
} from 'lucide-react';
import type { UserPublic, VoicePeer } from '../shared/types.ts';
import { getStageGridClass } from '../utils/voice.ts';
import { Avatar } from './Avatar.tsx';

export interface PeerVideoStreams {
  camera: MediaStream | null;
  screen: MediaStream | null;
}

interface StageTile {
  id: string;
  userId: string;
  username: string;
  color: string;
  avatarUrl: string | null;
  kind: 'avatar' | 'camera' | 'screen';
  stream: MediaStream | null;
  isLocal: boolean;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
}

interface VoiceStageProps {
  roomName: string;
  currentUser: UserPublic;
  peers: VoicePeer[];
  activeTextChannelName: string;
  localCameraStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteStreams: Record<string, PeerVideoStreams>;
  isMuted: boolean;
  isDeafened: boolean;
  isVideoOn: boolean;
  isScreenSharing: boolean;
  onOpenLeftDrawer: () => void;
  onOpenRightDrawer: () => void;
  onOpenChat: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => void;
  onLeaveVoice: () => void;
}

interface VideoElementProps {
  stream: MediaStream;
  fit: 'contain' | 'cover';
  mirror: boolean;
  muted: boolean;
}

const VideoFeed: React.FC<VideoElementProps> = ({ stream, fit, mirror, muted }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={`h-full w-full ${fit === 'contain' ? 'object-contain' : 'object-cover'} ${
        mirror ? '-scale-x-100' : ''
      }`}
    />
  );
};

export const VoiceStage: React.FC<VoiceStageProps> = ({
  roomName,
  currentUser,
  peers,
  activeTextChannelName,
  localCameraStream,
  localScreenStream,
  remoteStreams,
  isMuted,
  isDeafened,
  isVideoOn,
  isScreenSharing,
  onOpenLeftDrawer,
  onOpenRightDrawer,
  onOpenChat,
  onToggleMute,
  onToggleDeafen,
  onToggleVideo,
  onToggleScreenShare,
  onLeaveVoice,
}) => {
  const [pinnedTileId, setPinnedTileId] = useState<string | null>(null);
  const [autoPinDisabled, setAutoPinDisabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const spotlightRef = useRef<HTMLDivElement | null>(null);

  // Build normalized tiles for local user + remote peers
  const tiles: StageTile[] = [];

  // Ensure local user always appears even before Firestore snapshot echoes back
  const hasSelfInPeers = peers.some((p) => p.userId === currentUser.id);
  const orderedPeers: VoicePeer[] = hasSelfInPeers
    ? peers
    : [
        {
          socketId: currentUser.id,
          userId: currentUser.id,
          username: currentUser.username,
          color: currentUser.color,
          avatarUrl: currentUser.avatarUrl,
          muted: isMuted,
          deafened: isDeafened,
          speaking: false,
          videoOn: isVideoOn,
          screenSharing: isScreenSharing,
        },
        ...peers,
      ];

  for (const peer of orderedPeers) {
    const isLocal = peer.userId === currentUser.id;
    const cameraStream = isLocal ? localCameraStream : remoteStreams[peer.userId]?.camera || null;
    const screenStream = isLocal ? localScreenStream : remoteStreams[peer.userId]?.screen || null;
    const muted = isLocal ? isMuted : peer.muted;
    const deafened = isLocal ? isDeafened : peer.deafened;

    // Show screen share as its own spotlightable tile whenever live
    if (screenStream) {
      tiles.push({
        id: `${peer.userId}-screen`,
        userId: peer.userId,
        username: peer.username,
        color: peer.color,
        avatarUrl: peer.avatarUrl,
        kind: 'screen',
        stream: screenStream,
        isLocal,
        muted,
        deafened,
        speaking: peer.speaking,
      });
    }

    // Show camera video tile or voice avatar tile
    tiles.push({
      id: `${peer.userId}-${cameraStream ? 'camera' : 'avatar'}`,
      userId: peer.userId,
      username: peer.username,
      color: peer.color,
      avatarUrl: peer.avatarUrl,
      kind: cameraStream ? 'camera' : 'avatar',
      stream: cameraStream,
      isLocal,
      muted,
      deafened,
      speaking: peer.speaking,
    });
  }

  // Auto-spotlight the newest screen share unless user manually clicked Grid view
  const firstScreenTile = tiles.find((t) => t.kind === 'screen');
  const effectivePinId =
    pinnedTileId && tiles.some((t) => t.id === pinnedTileId)
      ? pinnedTileId
      : !autoPinDisabled && firstScreenTile
        ? firstScreenTile.id
        : null;

  const spotlightTile = effectivePinId ? tiles.find((t) => t.id === effectivePinId) || null : null;
  const sideTiles = spotlightTile ? tiles.filter((t) => t.id !== spotlightTile.id) : tiles;

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Re-enable auto-spotlight when screen sharing stops completely
  useEffect(() => {
    if (!firstScreenTile && autoPinDisabled) {
      setAutoPinDisabled(false);
    }
  }, [firstScreenTile, autoPinDisabled]);

  function handleToggleFullscreen() {
    if (!spotlightRef.current) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void spotlightRef.current.requestFullscreen().catch(() => {});
    }
  }

  function renderTile(tile: StageTile, compact = false) {
    const isVideo = Boolean(tile.stream && (tile.kind === 'camera' || tile.kind === 'screen'));
    return (
      <div
        key={tile.id}
        onClick={() => {
          if (spotlightTile?.id === tile.id) {
            setPinnedTileId(null);
            setAutoPinDisabled(true);
          } else {
            setPinnedTileId(tile.id);
            setAutoPinDisabled(false);
          }
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setPinnedTileId(tile.id);
            setAutoPinDisabled(false);
          }
        }}
        aria-label={`Focus ${tile.username}${tile.kind === 'screen' ? ' screen share' : ''}`}
        className={`group relative flex cursor-pointer items-center justify-center overflow-hidden rounded-xl border bg-[#2B2D31] transition-all ${
          tile.speaking && !tile.muted
            ? 'border-[#23A559] ring-2 ring-[#23A559]/60'
            : 'border-white/5 hover:border-white/20'
        } ${
          compact
            ? 'h-28 w-44 shrink-0 sm:h-32 sm:w-52'
            : 'aspect-video min-h-[180px] w-full'
        }`}
      >
        {isVideo && tile.stream ? (
          <div className="h-full w-full bg-[#111214]">
            <VideoFeed
              stream={tile.stream}
              fit={tile.kind === 'screen' ? 'contain' : 'cover'}
              mirror={tile.isLocal && tile.kind === 'camera'}
              muted
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2.5 p-4">
            <Avatar
              username={tile.username}
              color={tile.color}
              avatarUrl={tile.avatarUrl}
              size={compact ? 'md' : 'lg'}
              speaking={tile.speaking && !tile.muted}
            />
            <span className="max-w-[140px] truncate text-sm font-medium text-[#DBDEE1]">
              {tile.username}
              {tile.isLocal ? ' (You)' : ''}
            </span>
          </div>
        )}

        {/* Top-left LIVE badge for screen shares */}
        {tile.kind === 'screen' ? (
          <span className="absolute top-2 left-2 rounded bg-[#DA373C] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow">
            LIVE
          </span>
        ) : null}

        {/* Top-right pin hint */}
        <span className="absolute top-2 right-2 rounded bg-black/60 p-1 text-[#DBDEE1] opacity-0 transition-opacity group-hover:opacity-100">
          <Pin className="h-3.5 w-3.5" />
        </span>

        {/* Bottom-left identity overlay */}
        <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-16px)] items-center gap-1.5 rounded-md bg-black/65 px-2 py-1 text-xs text-white backdrop-blur-sm">
          <span className="truncate font-medium">
            {tile.username}
            {tile.kind === 'screen' ? ' · Screen' : tile.isLocal ? ' (You)' : ''}
          </span>
          {tile.deafened ? (
            <HeadphoneOff className="h-3 w-3 shrink-0 text-[#FF7B7E]" aria-label="Deafened" />
          ) : tile.muted ? (
            <MicOff className="h-3 w-3 shrink-0 text-[#FF7B7E]" aria-label="Muted" />
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-[#1E1F22]">
      {/* Stage Header */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-white/5 bg-[#232428] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenLeftDrawer}
            aria-label="Open channels"
            className="rounded-md p-1.5 text-[#B5BAC1] hover:bg-[#3F4147] hover:text-white md:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Volume2 className="h-5 w-5 shrink-0 text-[#23A559]" />
          <h1 className="truncate text-base font-semibold text-white">{roomName}</h1>
          <span className="hidden text-xs text-[#949BA4] tabular-nums sm:inline">
            · {orderedPeers.length} in call
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenChat}
            className="flex items-center gap-1.5 rounded-md bg-[#383A40] px-2.5 py-1.5 text-xs font-medium text-[#DBDEE1] whitespace-nowrap transition-colors hover:bg-[#4E5058] hover:text-white"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">#{activeTextChannelName}</span>
            <span className="sm:hidden">Chat</span>
          </button>
          <button
            type="button"
            onClick={onOpenRightDrawer}
            aria-label="Toggle members list"
            className="rounded-md p-1.5 text-[#B5BAC1] hover:bg-[#3F4147] hover:text-white lg:hidden"
          >
            <Users className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Video / Screen-Share Stage */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:p-4">
        {spotlightTile ? (
          <>
            <div
              ref={spotlightRef}
              className="relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#111214]"
            >
              {spotlightTile.stream ? (
                <VideoFeed
                  stream={spotlightTile.stream}
                  fit={spotlightTile.kind === 'screen' ? 'contain' : 'cover'}
                  mirror={spotlightTile.isLocal && spotlightTile.kind === 'camera'}
                  muted
                />
              ) : (
                <div className="flex flex-col items-center gap-3 p-6">
                  <Avatar
                    username={spotlightTile.username}
                    color={spotlightTile.color}
                    avatarUrl={spotlightTile.avatarUrl}
                    size="lg"
                    speaking={spotlightTile.speaking && !spotlightTile.muted}
                  />
                  <span className="text-base font-semibold text-white">
                    {spotlightTile.username}
                    {spotlightTile.isLocal ? ' (You)' : ''}
                  </span>
                </div>
              )}

              {/* Spotlight top-left badge */}
              <div className="absolute top-3 left-3 flex items-center gap-2 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                {spotlightTile.kind === 'screen' ? (
                  <span className="rounded bg-[#DA373C] px-1.5 py-0.5 text-[10px] font-bold tracking-wide">
                    LIVE
                  </span>
                ) : null}
                <span>
                  {spotlightTile.username}
                  {spotlightTile.kind === 'screen' ? "'s screen" : ''}
                  {spotlightTile.isLocal && spotlightTile.kind !== 'screen' ? ' (You)' : ''}
                </span>
              </div>

              {/* Spotlight top-right controls */}
              <div className="absolute top-3 right-3 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPinnedTileId(null);
                    setAutoPinDisabled(true);
                  }}
                  aria-label="Switch to grid view"
                  title="Grid view"
                  className="rounded-md bg-black/70 p-2 text-[#DBDEE1] backdrop-blur-sm hover:bg-black/90 hover:text-white"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                {spotlightTile.stream ? (
                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    className="rounded-md bg-black/70 p-2 text-[#DBDEE1] backdrop-blur-sm hover:bg-black/90 hover:text-white"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-4 w-4" />
                    ) : (
                      <Maximize2 className="h-4 w-4" />
                    )}
                  </button>
                ) : null}
              </div>
            </div>

            {sideTiles.length > 0 ? (
              <div className="flex shrink-0 gap-2.5 overflow-x-auto pb-1">
                {sideTiles.map((tile) => renderTile(tile, true))}
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <div className={`grid w-full gap-3 ${getStageGridClass(tiles.length)}`}>
              {tiles.map((tile) => renderTile(tile, false))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Call Control Dock */}
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/5 bg-[#232428] px-3 py-3 sm:gap-3">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          title={isMuted ? 'Unmute' : 'Mute'}
          className={`flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
            isMuted
              ? 'bg-[#DA373C] text-white hover:bg-[#C03035]'
              : 'bg-[#383A40] text-[#DBDEE1] hover:bg-[#4E5058] hover:text-white'
          }`}
        >
          {isMuted ? <MicOff className="h-4 w-4 shrink-0" /> : <Mic className="h-4 w-4 shrink-0" />}
          <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Mic'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleDeafen}
          aria-label={isDeafened ? 'Undeafen audio' : 'Deafen audio'}
          title={isDeafened ? 'Undeafen' : 'Deafen'}
          className={`flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
            isDeafened
              ? 'bg-[#DA373C] text-white hover:bg-[#C03035]'
              : 'bg-[#383A40] text-[#DBDEE1] hover:bg-[#4E5058] hover:text-white'
          }`}
        >
          {isDeafened ? (
            <HeadphoneOff className="h-4 w-4 shrink-0" />
          ) : (
            <Headphones className="h-4 w-4 shrink-0" />
          )}
          <span className="hidden sm:inline">{isDeafened ? 'Deafened' : 'Audio'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleVideo}
          aria-label={isVideoOn ? 'Turn off camera' : 'Turn on camera'}
          title={isVideoOn ? 'Stop Video' : 'Start Video'}
          className={`flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
            isVideoOn
              ? 'bg-[#23A559] text-white hover:bg-[#1E8E4B]'
              : 'bg-[#383A40] text-[#DBDEE1] hover:bg-[#4E5058] hover:text-white'
          }`}
        >
          {isVideoOn ? (
            <Video className="h-4 w-4 shrink-0" />
          ) : (
            <VideoOff className="h-4 w-4 shrink-0" />
          )}
          <span>{isVideoOn ? 'Stop Video' : 'Camera'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleScreenShare}
          aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share your screen'}
          title={isScreenSharing ? 'Stop Sharing' : 'Share Screen'}
          className={`flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
            isScreenSharing
              ? 'bg-[#5865F2] text-white hover:bg-[#4752C4]'
              : 'bg-[#383A40] text-[#DBDEE1] hover:bg-[#4E5058] hover:text-white'
          }`}
        >
          {isScreenSharing ? (
            <MonitorOff className="h-4 w-4 shrink-0" />
          ) : (
            <MonitorUp className="h-4 w-4 shrink-0" />
          )}
          <span>{isScreenSharing ? 'Stop Share' : 'Share Screen'}</span>
        </button>

        <button
          type="button"
          onClick={onLeaveVoice}
          aria-label="Leave voice call"
          title="Leave Call"
          className="flex h-11 items-center gap-2 rounded-lg bg-[#DA373C] px-3.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#C03035]"
        >
          <PhoneOff className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Leave</span>
        </button>
      </div>
    </main>
  );
};
