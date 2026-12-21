import React from 'react';
import { Crown, X, Ban, ShieldCheck } from 'lucide-react';
import type { UserPublic } from '../shared/types.ts';
import { Avatar } from './Avatar.tsx';

interface MembersSidebarProps {
  members: UserPublic[];
  currentUser: UserPublic;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleBan: (userId: string) => void;
}

export const MembersSidebar: React.FC<MembersSidebarProps> = ({
  members,
  currentUser,
  mobileOpen,
  onCloseMobile,
  onToggleBan,
}) => {
  const onlineMembers = members.filter((m) => m.online && !m.banned);
  const offlineMembers = members.filter((m) => !m.online || m.banned);

  function renderMemberRow(member: UserPublic) {
    return (
      <li
        key={member.id}
        className={`group flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-[#35373C] ${
          member.banned ? 'opacity-50' : !member.online ? 'opacity-65' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar
            username={member.username}
            color={member.color}
            avatarUrl={member.avatarUrl}
            size="sm"
            onlineStatus={member.online && !member.banned ? 'online' : 'offline'}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                style={{ color: member.online && !member.banned ? member.color : '#949BA4' }}
                className="truncate text-sm font-medium"
              >
                {member.username}
              </span>
              {member.isAdmin ? (
                <Crown className="h-3.5 w-3.5 shrink-0 text-[#F0B232]" aria-label="Admin" />
              ) : null}
            </div>
            {member.banned ? (
              <div className="truncate text-[11px] text-[#FF9EA1]">Banned</div>
            ) : member.statusText && member.online ? (
              <div className="truncate text-[11px] text-[#949BA4]">{member.statusText}</div>
            ) : null}
          </div>
        </div>

        {currentUser.isAdmin && !member.isAdmin ? (
          <button
            type="button"
            onClick={() => onToggleBan(member.id)}
            aria-label={`${member.banned ? 'Unban' : 'Ban'} ${member.username}`}
            title={member.banned ? 'Unban member' : 'Ban member'}
            className="rounded p-1 text-xs font-medium text-[#949BA4] opacity-0 transition-opacity hover:bg-[#3F4147] hover:text-white group-hover:opacity-100 focus:opacity-100"
          >
            {member.banned ? (
              <ShieldCheck className="h-3.5 w-3.5 text-[#23A559]" />
            ) : (
              <Ban className="h-3.5 w-3.5 text-[#DA373C]" />
            )}
          </button>
        ) : null}
      </li>
    );
  }

  return (
    <aside
      aria-label="Server members"
      className={`fixed inset-y-0 right-0 z-40 flex w-[232px] shrink-0 flex-col border-l border-[#1E1F22] bg-[#2B2D31] transition-transform duration-200 lg:static lg:translate-x-0 ${
        mobileOpen ? 'translate-x-0' : 'translate-x-full'
      }`}
    >
      <div className="flex h-13 shrink-0 items-center justify-between border-b border-[#1E1F22] px-4">
        <span className="text-sm font-semibold text-white">
          Members <span className="font-normal text-[#949BA4] tabular-nums">· {members.length}</span>
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close members list"
          className="rounded-md p-1.5 text-[#949BA4] hover:bg-[#3F4147] hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
        <div>
          <h2 className="mb-1.5 px-2 text-xs font-semibold text-[#949BA4] tabular-nums">
            Online — {onlineMembers.length}
          </h2>
          <ul className="space-y-0.5">{onlineMembers.map(renderMemberRow)}</ul>
        </div>

        {offlineMembers.length > 0 ? (
          <div>
            <h2 className="mb-1.5 px-2 text-xs font-semibold text-[#949BA4] tabular-nums">
              Offline — {offlineMembers.length}
            </h2>
            <ul className="space-y-0.5">{offlineMembers.map(renderMemberRow)}</ul>
          </div>
        ) : null}
      </div>
    </aside>
  );
};
