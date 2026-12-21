export interface UserPublic {
  id: string;
  username: string;
  isAdmin: boolean;
  color: string;
  avatarUrl: string | null;
  statusText: string;
  banned: boolean;
  online?: boolean;
  role?: 'admin' | 'member';
  joinMethod?: 'admin' | 'invite' | 'allowlist';
  joinRef?: string;
}

export interface TextChannel {
  id: string;
  name: string;
  topic?: string;
}

export interface VoiceChannel {
  id: string;
  name: string;
}

export interface Attachment {
  url: string;
  type: 'image' | 'video' | 'file';
  name: string;
}

export interface ReplyQuote {
  id: string;
  username: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  userId: string;
  username: string;
  color: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  text: string;
  attachment: Attachment | null;
  replyTo: ReplyQuote | null;
  reactions: Record<string, string[]>;
  timestamp: number;
}

export interface InviteCode {
  code: string;
  createdBy: string;
  createdAt: number;
  usedBy: string | null;
  usedByName: string | null;
  usedAt: number | null;
}

export interface AllowlistEntry {
  id: string;
  email: string;
  label: string;
  addedBy: string;
  createdAt: number;
}

export interface VoicePeer {
  socketId: string;
  userId: string;
  username: string;
  color: string;
  avatarUrl: string | null;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
  videoOn?: boolean;
  screenSharing?: boolean;
}
