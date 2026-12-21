import React from 'react';
import {
  Hash,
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
  Shield,
  Settings,
  LogOut,
  Link2,
  X,
} from 'lucide-react';
import type { TextChannel, UserPublic, VoiceChannel, VoicePeer } from '../shared/types.ts';
import { Avatar } from './Avatar.tsx';

interface ChannelSidebarProps {
  serverName: string;
  currentUser: UserPublic;
  channels: TextChannel[];
  voiceChannels: VoiceChannel[];
  voiceRooms: Record<string, VoicePeer[]>;
  unreadCounts: Record<string, number>;
  currentChannel: string;
  currentVoiceRoom: string | null;
  currentVoiceRoomName: string;
  isMuted: boolean;
  isDeafened: boolean;
  isVideoOn: boolean;
  isScreenSharing: boolean;
  activeView: 'chat' | 'voice';
  mobileOpen: boolean;
  copiedInvite: boolean;
  onCloseMobile: () => void;
  onSelectChannel: (id: string) => void;
  onJoinVoice: (id: string, name: string) => void;
  onOpenStage: () => void;
  onLeaveVoice: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => void;
  onQuickInvite: () => void;
  onOpenAdmin: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

export const ChannelSidebar: React.FC<ChannelSidebarProps> = ({
  serverName,
  currentUser,
  channels,
  voiceChannels,
  voiceRooms,
  unreadCounts,
  currentChannel,
  currentVoiceRoom,
  currentVoiceRoomName,
  isMuted,
  isDeafened,
  isVideoOn,
  isScreenSharing,
  activeView,
  mobileOpen,
  copiedInvite,
  onCloseMobile,
  onSelectChannel,
  onJoinVoice,
  onOpenStage,
  onLeaveVoice,
  onToggleMute,
  onToggleDeafen,
  onToggleVideo,
  onToggleScreenShare,
  onQuickInvite,
  onOpenAdmin,
  onOpenProfile,
  onLogout,
}) => {
  return (
    <aside
      aria-label="Channels and server controls"
      className={`fixed inset-y-0 left-0 z-40 flex w-[256px] shrink-0 flex-col border-r border-[#1E1F22] bg-[#2B2D31] transition-transform duration-200 md:static md:translate-x-0 ${
        mobileOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      {/* Server Header */}
      <div className="flex h-13 shrink-0 items-center justify-between border-b border-[#1E1F22] px-4">
        <span className="truncate font-semibold text-white">{serverName}</span>
        <div className="flex items-center gap-1 shrink-0">
          {currentUser.isAdmin ? (
            <button
              type="button"
              onClick={onQuickInvite}
              aria-label="Copy invite link"
              title="Copy invite link"
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#B5BAC1] whitespace-nowrap hover:bg-[#3F4147] hover:text-white"
            >
              <Link2 className="h-3.5 w-3.5 shrink-0" />
              <span>{copiedInvite ? 'Copied' : 'Invite'}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close channel menu"
            className="rounded-md p-1.5 text-[#949BA4] hover:bg-[#3F4147] hover:text-white md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Channels */}
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
        <div>
          <h2 className="mb-1.5 px-2 text-xs font-semibold tracking-wide text-[#949BA4]">
            Text Channels
          </h2>
          <ul className="space-y-0.5">
            {channels.map((ch) => {
              const unread = unreadCounts[ch.id] || 0;
              const active = activeView === 'chat' && ch.id === currentChannel;
              return (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => onSelectChannel(ch.id)}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                      active
                        ? 'bg-[#3F4147] font-semibold text-white'
                        : 'text-[#949BA4] hover:bg-[#35373C] hover:text-[#DBDEE1]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Hash className="h-4 w-4 shrink-0 text-[#80848E]" />
                      <span className="truncate">{ch.name}</span>
                    </span>
                    {unread > 0 ? (
                      <span className="ml-2 rounded-full bg-[#DA373C] px-1.5 py-0.5 text-[11px] font-bold leading-none text-white tabular-nums">
                        {unread}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <h2 className="mb-1.5 px-2 text-xs font-semibold tracking-wide text-[#949BA4]">
            Voice Channels
          </h2>
          <ul className="space-y-1">
            {voiceChannels.map((vc) => {
              const isJoined = currentVoiceRoom === vc.id;
              const peers = voiceRooms[vc.id] || [];
              return (
                <li key={vc.id}>
                  <button
                    type="button"
                    onClick={() => onJoinVoice(vc.id, vc.name)}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                      isJoined
                        ? 'bg-[#23A559]/15 font-semibold text-[#23A559]'
                        : 'text-[#949BA4] hover:bg-[#35373C] hover:text-[#DBDEE1]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Volume2 className="h-4 w-4 shrink-0" />
                      <span className="truncate">{vc.name}</span>
                    </span>
                    {peers.length > 0 ? (
                      <span className="text-xs text-[#949BA4] tabular-nums">{peers.length}</span>
                    ) : null}
                  </button>

                  {peers.length > 0 ? (
                    <ul className="mt-1 space-y-1 pl-6 pr-1">
                      {peers.map((peer) => (
                        <li
                          key={peer.socketId}
                          className="flex items-center justify-between rounded py-1 px-1.5 text-xs text-[#DBDEE1]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Avatar
                              username={peer.username}
                              color={peer.color}
                              avatarUrl={peer.avatarUrl}
                              size="xs"
                              speaking={peer.speaking}
                            />
                            <span className="truncate">{peer.username}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 text-[#949BA4]">
                            {peer.screenSharing ? (
                              <span
                                className="rounded bg-[#DA373C] px-1 py-0.5 text-[9px] font-bold leading-none text-white"
                                aria-label="Sharing screen"
                              >
                                LIVE
                              </span>
                            ) : null}
                            {peer.videoOn ? (
                              <Video className="h-3.5 w-3.5 text-[#23A559]" aria-label="Camera on" />
                            ) : null}
                            {peer.deafened ? (
                              <HeadphoneOff className="h-3.5 w-3.5 text-[#DA373C]" aria-label="Deafened" />
                            ) : peer.muted ? (
                              <MicOff className="h-3.5 w-3.5 text-[#DA373C]" aria-label="Muted" />
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      {/* Voice Connected Dock */}
      {currentVoiceRoom ? (
        <div className="border-t border-[#1E1F22] bg-[#232428] px-3 py-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenStage}
              className="min-w-0 flex-1 rounded px-1 py-0.5 text-left transition-colors hover:bg-[#313338]"
              title="Open voice & video stage"
            >
              <div className="text-xs font-semibold text-[#23A559]">
                {isScreenSharing
                  ? 'Sharing Screen'
                  : isVideoOn
                    ? 'Video Connected'
                    : 'Voice Connected'}
              </div>
              <div className="truncate text-xs text-[#949BA4]">{currentVoiceRoomName}</div>
            </button>
            <button
              type="button"
              onClick={onLeaveVoice}
              aria-label="Disconnect from voice"
              title="Disconnect"
              className="rounded-md p-1.5 text-[#FF7B7E] hover:bg-[#3F4147]"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                isMuted
                  ? 'bg-[#DA373C] text-white'
                  : 'bg-[#313338] text-[#DBDEE1] hover:bg-[#3F4147]'
              }`}
            >
              {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{isMuted ? 'Muted' : 'Mute'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleDeafen}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                isDeafened
                  ? 'bg-[#DA373C] text-white'
                  : 'bg-[#313338] text-[#DBDEE1] hover:bg-[#3F4147]'
              }`}
            >
              {isDeafened ? (
                <HeadphoneOff className="h-3.5 w-3.5" />
              ) : (
                <Headphones className="h-3.5 w-3.5" />
              )}
              <span>{isDeafened ? 'Deafened' : 'Deafen'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleVideo}
              aria-label={isVideoOn ? 'Stop camera video' : 'Start camera video'}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                isVideoOn
                  ? 'bg-[#23A559] text-white'
                  : 'bg-[#313338] text-[#DBDEE1] hover:bg-[#3F4147]'
              }`}
            >
              {isVideoOn ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
              <span>{isVideoOn ? 'Video On' : 'Video'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleScreenShare}
              aria-label={isScreenSharing ? 'Stop screen share' : 'Share screen'}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                isScreenSharing
                  ? 'bg-[#5865F2] text-white'
                  : 'bg-[#313338] text-[#DBDEE1] hover:bg-[#3F4147]'
              }`}
            >
              {isScreenSharing ? (
                <MonitorOff className="h-3.5 w-3.5" />
              ) : (
                <MonitorUp className="h-3.5 w-3.5" />
              )}
              <span>{isScreenSharing ? 'Sharing' : 'Share'}</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Admin Panel Trigger */}
      {currentUser.isAdmin ? (
        <div className="border-t border-[#1E1F22] px-2.5 py-2">
          <button
            type="button"
            onClick={onOpenAdmin}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#383A40] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#5865F2]"
          >
            <Shield className="h-3.5 w-3.5 shrink-0" />
            <span>Admin & Invites</span>
          </button>
        </div>
      ) : null}

      {/* Current User Dock */}
      <div className="flex h-14 shrink-0 items-center justify-between border-t border-[#1E1F22] bg-[#232428] px-2.5">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 text-left hover:bg-[#35373C]"
        >
          <Avatar
            username={currentUser.username}
            color={currentUser.color}
            avatarUrl={currentUser.avatarUrl}
            size="sm"
            onlineStatus="online"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">{currentUser.username}</div>
            <div className="truncate text-xs text-[#949BA4]">
              {currentUser.statusText || 'Online'}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Edit profile"
            title="Profile settings"
            className="rounded-md p-1.5 text-[#949BA4] hover:bg-[#3F4147] hover:text-white"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-md p-1.5 text-[#949BA4] hover:bg-[#3F4147] hover:text-[#FF7B7E]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
