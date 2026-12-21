import React from 'react';

interface AvatarProps {
  username: string;
  color?: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  speaking?: boolean;
  onlineStatus?: 'online' | 'offline';
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[11px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-sm',
  lg: 'h-14 w-14 text-lg',
};

export const Avatar: React.FC<AvatarProps> = ({
  username,
  color = '#5865F2',
  avatarUrl,
  size = 'md',
  speaking = false,
  onlineStatus,
}) => {
  const initial = (username || '?').slice(0, 1).toUpperCase();

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center">
      <div
        style={{ backgroundColor: color }}
        className={`${SIZE_CLASSES[size]} flex items-center justify-center overflow-hidden rounded-full font-semibold text-white select-none transition-shadow ${
          speaking ? 'ring-2 ring-[#23A559] shadow-[0_0_8px_rgba(35,165,89,0.65)]' : ''
        }`}
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={username}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{initial}</span>
        )}
      </div>
      {onlineStatus ? (
        <span
          aria-label={onlineStatus === 'online' ? 'Online' : 'Offline'}
          className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#2B2D31] ${
            onlineStatus === 'online' ? 'bg-[#23A559]' : 'bg-[#747F8D]'
          }`}
        />
      ) : null}
    </div>
  );
};
