import React, { useEffect, useState } from 'react';
import {
  X,
  Plus,
  Copy,
  Check,
  Trash2,
  UserPlus,
  Hash,
  Volume2,
  Link2,
} from 'lucide-react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  AllowlistEntry,
  InviteCode,
  TextChannel,
  UserPublic,
  VoiceChannel,
} from '../shared/types.ts';
import { buildInviteUrl, getShareableOrigin } from '../utils/format.ts';
import {
  addAllowlistFriend,
  createInviteCode,
  createServerChannel,
  deleteInviteCode,
  deleteServerChannel,
  removeAllowlistFriend,
  updateServerName,
} from '../services/chatService.ts';

interface AdminModalProps {
  open: boolean;
  currentUser: UserPublic;
  serverName: string;
  channels: TextChannel[];
  voiceChannels: VoiceChannel[];
  onClose: () => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  open,
  currentUser,
  serverName,
  channels,
  voiceChannels,
  onClose,
}) => {
  const [nameInput, setNameInput] = useState(serverName);
  const [nameSaved, setNameSaved] = useState(false);

  const [invites, setInvites] = useState<InviteCode[]>([]);
  const [allowlist, setAllowlist] = useState<AllowlistEntry[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);

  const [friendEmail, setFriendEmail] = useState('');
  const [friendLabel, setFriendLabel] = useState('');
  const [friendFeedback, setFriendFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [channelType, setChannelType] = useState<'text' | 'voice'>('text');
  const [channelName, setChannelName] = useState('');
  const [channelError, setChannelError] = useState('');

  const shareableOrigin = getShareableOrigin(window.location.origin);

  useEffect(() => {
    if (!open || !currentUser.isAdmin) return;
    setNameInput(serverName);
    setNameSaved(false);
    setFriendFeedback(null);
    setChannelError('');

    const invitesQuery = query(collection(db, 'invites'), limit(30));
    const unsubInvites = onSnapshot(
      invitesQuery,
      (snap) => {
        const list: InviteCode[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              code: String(data.code || d.id),
              createdBy: String(data.createdBy || ''),
              createdAt: data.createdAt?.toMillis?.() || 0,
              usedBy: data.usedBy ? String(data.usedBy) : null,
              usedByName: data.usedByName ? String(data.usedByName) : null,
              usedAt: data.usedAt?.toMillis?.() || null,
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setInvites(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invites'),
    );

    const allowQuery = query(collection(db, 'allowlist'), limit(30));
    const unsubAllow = onSnapshot(
      allowQuery,
      (snap) => {
        const list: AllowlistEntry[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              email: String(data.email || ''),
              label: String(data.label || ''),
              addedBy: String(data.addedBy || ''),
              createdAt: data.createdAt?.toMillis?.() || 0,
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setAllowlist(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'allowlist'),
    );

    return () => {
      unsubInvites();
      unsubAllow();
    };
  }, [open, serverName, currentUser.isAdmin]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSaveServerName(e: React.FormEvent) {
    e.preventDefault();
    await updateServerName(nameInput);
    setNameSaved(true);
    window.setTimeout(() => setNameSaved(false), 1800);
  }

  function handleCopyAppUrl() {
    navigator.clipboard?.writeText(shareableOrigin).catch(() => {});
    setCopiedAppUrl(true);
    window.setTimeout(() => setCopiedAppUrl(false), 2000);
  }

  async function handleGenerateInvite() {
    const invite = await createInviteCode(currentUser.id);
    const link = buildInviteUrl(window.location.origin, invite.code);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedCode(invite.code);
    window.setTimeout(() => setCopiedCode(null), 2000);
  }

  function handleCopyInvite(code: string) {
    const link = buildInviteUrl(window.location.origin, code);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1800);
  }

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    setFriendFeedback(null);
    const res = await addAllowlistFriend(friendEmail, friendLabel, currentUser.id);
    if (!res.ok) {
      setFriendFeedback({ ok: false, text: res.error });
      return;
    }
    setFriendFeedback({
      ok: true,
      text: `Approved ${friendEmail.trim().toLowerCase()}. Share the app link so they can sign in with Google.`,
    });
    setFriendEmail('');
    setFriendLabel('');
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    setChannelError('');
    const res = await createServerChannel(channelType, channelName, currentUser.id);
    if (!res.ok) {
      setChannelError(res.error);
      return;
    }
    setChannelName('');
  }

  async function handleDeleteChannel(type: 'text' | 'voice', id: string) {
    setChannelError('');
    if (type === 'text' && channels.length <= 1) {
      setChannelError('You must keep at least one text channel.');
      return;
    }
    await deleteServerChannel(id);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-xl border border-white/10 bg-[#313338] p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
          <h2 id="admin-modal-title" className="text-lg font-bold text-white">
            Admin & Server Controls
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin panel"
            className="rounded-md p-1 text-[#949BA4] hover:bg-[#3F4147] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6">
          {/* Shareable App URL Banner */}
          <section className="rounded-lg border border-[#5865F2]/30 bg-[#5865F2]/10 p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-white">
              <Link2 className="h-3.5 w-3.5 text-[#8B96FF]" />
              <span>Shareable App Link (for friends)</span>
            </div>
            <p className="mb-2.5 text-xs text-[#C9CDF9]">
              Always send this shared link — not the private dev preview URL.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                aria-label="Shareable app link"
                value={shareableOrigin}
                className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#1E1F22] px-2.5 py-1.5 font-mono text-xs text-[#DBDEE1]"
              />
              <button
                type="button"
                onClick={handleCopyAppUrl}
                className="flex shrink-0 items-center gap-1 rounded-md bg-[#5865F2] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#4752C4]"
              >
                {copiedAppUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Server Name */}
          <section>
            <h3 className="mb-2 text-xs font-semibold text-[#B5BAC1]">Server Name</h3>
            <form onSubmit={handleSaveServerName} className="flex gap-2">
              <input
                type="text"
                aria-label="Server Name"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                minLength={2}
                maxLength={24}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#1E1F22] px-3 py-2 text-sm text-white focus:border-[#5865F2] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#5865F2] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#4752C4]"
              >
                {nameSaved ? 'Saved' : 'Save'}
              </button>
            </form>
          </section>

          <hr className="border-white/5" />

          {/* Single-Use Invite Links */}
          <section>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#B5BAC1]">One-Time Invite Links</h3>
              <button
                type="button"
                onClick={handleGenerateInvite}
                className="flex items-center gap-1.5 rounded-lg bg-[#23A559] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#1E8E4B]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Generate Invite</span>
              </button>
            </div>

            {invites.length === 0 ? (
              <p className="text-xs text-[#949BA4]">
                No invite codes yet. Generate one to copy a private shareable link for a friend.
              </p>
            ) : (
              <ul className="divide-y divide-white/5">
                {invites.slice(0, 8).map((inv) => (
                  <li key={inv.code} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="rounded bg-[#1E1F22] px-2 py-0.5 font-mono text-xs font-semibold text-white">
                        {inv.code}
                      </span>
                      {inv.usedBy ? (
                        <span className="truncate text-xs text-[#949BA4]">
                          Used by {inv.usedByName || 'member'}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!inv.usedBy ? (
                        <button
                          type="button"
                          onClick={() => handleCopyInvite(inv.code)}
                          className="flex items-center gap-1 rounded-md bg-[#383A40] px-2.5 py-1 text-xs font-medium text-white whitespace-nowrap hover:bg-[#4E5058]"
                        >
                          {copiedCode === inv.code ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#23A559]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => deleteInviteCode(inv.code)}
                        aria-label={`Delete invite ${inv.code}`}
                        className="rounded p-1 text-[#949BA4] hover:bg-[#3F4147] hover:text-[#FF7B7E]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <hr className="border-white/5" />

          {/* Pre-Approve Friends by Gmail */}
          <section>
            <h3 className="mb-2 text-xs font-semibold text-[#B5BAC1]">
              Pre-Approve Friend by Gmail
            </h3>
            <form onSubmit={handleAddFriend} className="space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="email"
                  aria-label="Friend Gmail"
                  required
                  value={friendEmail}
                  onChange={(e) => setFriendEmail(e.target.value)}
                  placeholder="friend@gmail.com"
                  className="rounded-lg border border-white/10 bg-[#1E1F22] px-3 py-2 text-sm text-white placeholder-[#72767D] focus:border-[#5865F2] focus:outline-none"
                />
                <input
                  type="text"
                  aria-label="Friend Name"
                  maxLength={24}
                  value={friendLabel}
                  onChange={(e) => setFriendLabel(e.target.value)}
                  placeholder="Nickname (optional)"
                  className="rounded-lg border border-white/10 bg-[#1E1F22] px-3 py-2 text-sm text-white placeholder-[#72767D] focus:border-[#5865F2] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5865F2] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#4752C4]"
              >
                <UserPlus className="h-4 w-4" />
                <span>Approve Gmail</span>
              </button>
            </form>
            {friendFeedback ? (
              <p
                className={`mt-2 text-xs ${
                  friendFeedback.ok ? 'text-[#23A559]' : 'text-[#FF9EA1]'
                }`}
              >
                {friendFeedback.text}
              </p>
            ) : null}

            {allowlist.length > 0 ? (
              <ul className="mt-3 divide-y divide-white/5">
                {allowlist.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#DBDEE1]">{entry.label}</span>
                      <span className="ml-2 text-[#949BA4] truncate">{entry.email}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeAllowlistFriend(entry.id)}
                      aria-label={`Remove ${entry.email} from allowlist`}
                      className="rounded p-1 text-[#949BA4] hover:bg-[#3F4147] hover:text-[#FF7B7E]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <hr className="border-white/5" />

          {/* Manage Channels */}
          <section>
            <h3 className="mb-2 text-xs font-semibold text-[#B5BAC1]">Manage Channels</h3>
            <form onSubmit={handleCreateChannel} className="mb-3 flex gap-2">
              <select
                aria-label="Channel type"
                value={channelType}
                onChange={(e) => setChannelType(e.target.value === 'voice' ? 'voice' : 'text')}
                className="rounded-lg border border-white/10 bg-[#1E1F22] px-2.5 py-2 text-sm text-white focus:border-[#5865F2] focus:outline-none"
              >
                <option value="text">Text</option>
                <option value="voice">Voice</option>
              </select>
              <input
                type="text"
                aria-label="New channel name"
                required
                minLength={2}
                maxLength={24}
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="e.g. music"
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#1E1F22] px-3 py-2 text-sm text-white placeholder-[#72767D] focus:border-[#5865F2] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#5865F2] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#4752C4]"
              >
                Add
              </button>
            </form>

            {channelError ? (
              <p className="mb-2 text-xs text-[#FF9EA1]">{channelError}</p>
            ) : null}

            <ul className="divide-y divide-white/5">
              {channels.map((ch) => (
                <li key={ch.id} className="flex items-center justify-between py-1.5 text-sm">
                  <span className="flex items-center gap-2 text-[#DBDEE1]">
                    <Hash className="h-4 w-4 text-[#80848E]" />
                    <span>{ch.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteChannel('text', ch.id)}
                    aria-label={`Delete #${ch.name}`}
                    className="rounded p-1 text-[#949BA4] hover:bg-[#3F4147] hover:text-[#FF7B7E]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
              {voiceChannels.map((vc) => (
                <li key={vc.id} className="flex items-center justify-between py-1.5 text-sm">
                  <span className="flex items-center gap-2 text-[#DBDEE1]">
                    <Volume2 className="h-4 w-4 text-[#80848E]" />
                    <span>{vc.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteChannel('voice', vc.id)}
                    aria-label={`Delete voice channel ${vc.name}`}
                    className="rounded p-1 text-[#949BA4] hover:bg-[#3F4147] hover:text-[#FF7B7E]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
