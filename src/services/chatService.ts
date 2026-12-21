import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  AllowlistEntry,
  Attachment,
  InviteCode,
  ReplyQuote,
  UserPublic,
} from '../shared/types.ts';
import { generateInviteCode, sanitizeChannelSlug } from '../utils/format.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'abdoobenhadi1@gmail.com';
const AVATAR_COLORS = [
  '#5865F2',
  '#23A559',
  '#F0B232',
  '#EB459E',
  '#00A8FC',
  '#F23F43',
  '#A855F7',
];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function sanitizeAvatarUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.length > 500) return null;
  if (raw.startsWith('https://') || raw.startsWith('/uploads/')) return raw;
  return null;
}

function sanitizeDisplayName(raw: string | null | undefined, fallback: string): string {
  const cleaned = (raw || fallback).trim().slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'Friend';
}

export function isBootstrappedAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL);
}

export async function ensureAdminServerBootstrapped(user: User): Promise<void> {
  const email = (user.email || '').toLowerCase();
  if (!email) return;

  const metaRef = doc(db, 'meta', 'server');
  let metaExists = false;
  try {
    const metaSnap = await getDoc(metaRef);
    metaExists = metaSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'meta/server');
  }

  if (!metaExists) {
    const batch = writeBatch(db);
    batch.set(metaRef, {
      name: 'SahbiCord',
      ownerId: user.uid,
      updatedAt: serverTimestamp(),
    });

    const defaults = [
      { id: 'general', name: 'general', type: 'text', topic: 'Main hangout for the crew' },
      { id: 'gaming', name: 'gaming', type: 'text', topic: 'Squad up, clips, and match lobbies' },
      { id: 'memes', name: 'memes', type: 'text', topic: 'Drop screenshots and clips' },
      { id: 'voice-lounge', name: 'Lounge', type: 'voice', topic: '' },
      { id: 'voice-gaming', name: 'Gaming', type: 'voice', topic: '' },
    ];

    for (const ch of defaults) {
      batch.set(doc(db, 'channels', ch.id), {
        id: ch.id,
        name: ch.name,
        type: ch.type,
        topic: ch.topic,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'meta/server');
    }
  }
}

export async function checkAllowlistForUser(email: string): Promise<AllowlistEntry | null> {
  const lower = email.trim().toLowerCase();
  if (!lower) return null;
  try {
    const q = query(
      collection(db, 'allowlist'),
      where('email', '==', lower),
      limit(1),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    const data = d.data();
    return {
      id: d.id,
      email: String(data.email || ''),
      label: String(data.label || ''),
      addedBy: String(data.addedBy || ''),
      createdAt: data.createdAt?.toMillis?.() || Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'allowlist');
  }
}

export async function joinAsAdmin(user: User, preferredName?: string): Promise<void> {
  const email = (user.email || '').toLowerCase();
  const batch = writeBatch(db);
  const memberRef = doc(db, 'members', user.uid);
  const privateRef = doc(db, 'usersPrivate', user.uid);

  batch.set(memberRef, {
    id: user.uid,
    username: sanitizeDisplayName(preferredName || user.displayName, email.split('@')[0]),
    color: pickColor(user.uid),
    avatarUrl: sanitizeAvatarUrl(user.photoURL),
    statusText: '',
    role: 'admin',
    banned: false,
    online: true,
    joinMethod: 'admin',
    joinRef: '',
    lastSeen: serverTimestamp(),
    createdAt: serverTimestamp(),
  });

  batch.set(privateRef, {
    uid: user.uid,
    email,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `members/${user.uid}`);
  }
}

export async function joinWithAllowlist(
  user: User,
  entryId: string,
  preferredName?: string,
): Promise<void> {
  const email = (user.email || '').toLowerCase();
  const batch = writeBatch(db);
  const memberRef = doc(db, 'members', user.uid);
  const privateRef = doc(db, 'usersPrivate', user.uid);

  batch.set(memberRef, {
    id: user.uid,
    username: sanitizeDisplayName(preferredName || user.displayName, email.split('@')[0]),
    color: pickColor(user.uid),
    avatarUrl: sanitizeAvatarUrl(user.photoURL),
    statusText: '',
    role: 'member',
    banned: false,
    online: true,
    joinMethod: 'allowlist',
    joinRef: entryId,
    lastSeen: serverTimestamp(),
    createdAt: serverTimestamp(),
  });

  batch.set(privateRef, {
    uid: user.uid,
    email,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `members/${user.uid}`);
  }
}

export async function redeemInviteAndJoin(
  user: User,
  rawCode: string,
  preferredName?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return { ok: false, error: 'Invite code must be 6 letters or numbers.' };
  }

  const inviteRef = doc(db, 'invites', code);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `invites/${code}`);
  }

  if (!inviteSnap.exists()) {
    return { ok: false, error: 'Invite code not found. Ask the admin for a fresh link.' };
  }

  const invData = inviteSnap.data();
  if (invData.usedBy) {
    return { ok: false, error: 'This invite code has already been used.' };
  }

  const email = (user.email || '').toLowerCase();
  const displayName = sanitizeDisplayName(preferredName || user.displayName, email.split('@')[0]);

  const batch = writeBatch(db);
  batch.set(doc(db, 'members', user.uid), {
    id: user.uid,
    username: displayName,
    color: pickColor(user.uid),
    avatarUrl: sanitizeAvatarUrl(user.photoURL),
    statusText: '',
    role: 'member',
    banned: false,
    online: true,
    joinMethod: 'invite',
    joinRef: code,
    lastSeen: serverTimestamp(),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'usersPrivate', user.uid), {
    uid: user.uid,
    email,
    createdAt: serverTimestamp(),
  });

  batch.update(inviteRef, {
    usedBy: user.uid,
    usedByName: displayName,
    usedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invites/${code}`);
  }

  return { ok: true };
}

export async function updateServerName(name: string): Promise<void> {
  const cleaned = name.trim().slice(0, 24);
  if (cleaned.length < 2) return;
  try {
    await updateDoc(doc(db, 'meta', 'server'), {
      name: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'meta/server');
  }
}

export async function createInviteCode(adminUid: string): Promise<InviteCode> {
  const code = generateInviteCode(6);
  const inviteRef = doc(db, 'invites', code);
  try {
    await setDoc(inviteRef, {
      code,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      usedBy: null,
      usedByName: null,
      usedAt: null,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invites/${code}`);
  }
  return {
    code,
    createdBy: adminUid,
    createdAt: Date.now(),
    usedBy: null,
    usedByName: null,
    usedAt: null,
  };
}

export async function deleteInviteCode(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invites', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `invites/${code}`);
  }
}

export async function addAllowlistFriend(
  email: string,
  label: string,
  adminUid: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanLabel = label.trim().slice(0, 24) || cleanEmail.split('@')[0] || 'Friend';

  if (!cleanEmail.includes('@') || cleanEmail.length < 5 || cleanEmail.length > 120) {
    return { ok: false, error: 'Enter a valid Gmail / email address.' };
  }

  const entryId = crypto.randomUUID();
  try {
    await setDoc(doc(db, 'allowlist', entryId), {
      email: cleanEmail,
      label: cleanLabel,
      addedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `allowlist/${entryId}`);
  }
  return { ok: true };
}

export async function removeAllowlistFriend(entryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'allowlist', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `allowlist/${entryId}`);
  }
}

export async function createServerChannel(
  type: 'text' | 'voice',
  rawName: string,
  adminUid: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (type === 'text') {
    const slug = sanitizeChannelSlug(rawName);
    if (slug.length < 2) {
      return { ok: false, error: 'Channel name must be at least 2 valid characters.' };
    }
    try {
      await setDoc(doc(db, 'channels', slug), {
        id: slug,
        name: slug,
        type: 'text',
        topic: '',
        createdBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `channels/${slug}`);
    }
    return { ok: true };
  }

  const name = rawName.trim().slice(0, 24);
  if (name.length < 2) {
    return { ok: false, error: 'Voice channel name must be at least 2 characters.' };
  }
  const id = `voice-${generateInviteCode(6).toLowerCase()}`;
  try {
    await setDoc(doc(db, 'channels', id), {
      id,
      name,
      type: 'voice',
      topic: '',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `channels/${id}`);
  }
  return { ok: true };
}

export async function deleteServerChannel(channelId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'channels', channelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `channels/${channelId}`);
  }
}

export async function postMessage(params: {
  channelId: string;
  user: UserPublic;
  text: string;
  attachment?: Attachment | null;
  replyTo?: ReplyQuote | null;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, 2000);
  if (!cleanText && !params.attachment) return;

  const messageId = crypto.randomUUID();
  const path = `channels/${params.channelId}/messages/${messageId}`;
  const cleanReply: ReplyQuote | null =
    params.replyTo && params.replyTo.id && params.replyTo.username
      ? {
          id: params.replyTo.id,
          username: params.replyTo.username.slice(0, 24),
          text: (params.replyTo.text || '[Attachment]').slice(0, 100),
        }
      : null;

  try {
    await setDoc(doc(db, 'channels', params.channelId, 'messages', messageId), {
      id: messageId,
      channelId: params.channelId,
      userId: params.user.id,
      username: sanitizeDisplayName(params.user.username, 'Member'),
      color: params.user.color || AVATAR_COLORS[0],
      avatarUrl: sanitizeAvatarUrl(params.user.avatarUrl),
      isAdmin: Boolean(params.user.isAdmin),
      text: cleanText,
      attachment: params.attachment || null,
      replyTo: cleanReply,
      reactions: {},
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleMessageReaction(
  channelId: string,
  messageId: string,
  currentReactions: Record<string, string[]>,
  userId: string,
  emoji: string,
): Promise<void> {
  const next: Record<string, string[]> = {};
  for (const [k, list] of Object.entries(currentReactions || {})) {
    if (Array.isArray(list) && list.length > 0) next[k] = [...list];
  }
  const existing = next[emoji] ? [...next[emoji]] : [];
  const idx = existing.indexOf(userId);
  if (idx === -1) existing.push(userId);
  else existing.splice(idx, 1);

  if (existing.length === 0) delete next[emoji];
  else next[emoji] = existing;

  const path = `channels/${channelId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'channels', channelId, 'messages', messageId), {
      reactions: next,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMessage(channelId: string, messageId: string): Promise<void> {
  const path = `channels/${channelId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'channels', channelId, 'messages', messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateMemberProfile(
  uid: string,
  updates: {
    username: string;
    color: string;
    statusText: string;
    avatarUrl: string | null;
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'members', uid), {
      username: sanitizeDisplayName(updates.username, 'Member'),
      color: updates.color,
      statusText: updates.statusText.trim().slice(0, 40),
      avatarUrl: sanitizeAvatarUrl(updates.avatarUrl),
      online: true,
      lastSeen: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${uid}`);
  }
}

export async function setMemberOnline(uid: string, online: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'members', uid), {
      online,
      lastSeen: serverTimestamp(),
    });
  } catch {
    // Presence best-effort (e.g. if user was banned or tab is closing)
  }
}

export async function toggleMemberBan(uid: string, currentlyBanned: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'members', uid), {
      banned: !currentlyBanned,
      lastSeen: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${uid}`);
  }
}

// Voice signaling over Firestore
export async function joinVoiceParticipant(channelId: string, user: UserPublic): Promise<void> {
  const path = `voiceRooms/${channelId}/participants/${user.id}`;
  try {
    await setDoc(doc(db, 'voiceRooms', channelId, 'participants', user.id), {
      uid: user.id,
      username: sanitizeDisplayName(user.username, 'Member'),
      color: user.color || AVATAR_COLORS[0],
      avatarUrl: sanitizeAvatarUrl(user.avatarUrl),
      muted: false,
      deafened: false,
      speaking: false,
      videoOn: false,
      screenSharing: false,
      joinedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVoiceParticipant(
  channelId: string,
  uid: string,
  updates: {
    muted?: boolean;
    deafened?: boolean;
    speaking?: boolean;
    videoOn?: boolean;
    screenSharing?: boolean;
  },
): Promise<void> {
  const path = `voiceRooms/${channelId}/participants/${uid}`;
  try {
    await updateDoc(doc(db, 'voiceRooms', channelId, 'participants', uid), updates);
  } catch {
    // Participant may have already left the room
  }
}

export async function leaveVoiceParticipant(channelId: string, uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'voiceRooms', channelId, 'participants', uid));
  } catch {
    // Ignore cleanup errors on disconnect
  }
}

export async function sendVoiceSignalDoc(
  channelId: string,
  fromUid: string,
  toUid: string,
  type: 'offer' | 'answer' | 'candidate',
  data: unknown,
): Promise<void> {
  const signalId = crypto.randomUUID();
  const payload = JSON.stringify(data).slice(0, 24000);
  try {
    await setDoc(doc(db, 'voiceRooms', channelId, 'signals', signalId), {
      fromUid,
      toUid,
      type,
      payload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `voiceRooms/${channelId}/signals/${signalId}`);
  }
}

export async function deleteVoiceSignalDoc(channelId: string, signalId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'voiceRooms', channelId, 'signals', signalId));
  } catch {
    // Ignore if already deleted
  }
}
