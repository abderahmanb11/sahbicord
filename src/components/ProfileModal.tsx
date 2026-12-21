import React, { useEffect, useState } from 'react';
import { X, Upload, RotateCcw } from 'lucide-react';
import { auth } from '../firebase.ts';
import { updateMemberProfile } from '../services/chatService.ts';
import type { UserPublic } from '../shared/types.ts';
import { fileToDataUrl } from '../utils/format.ts';
import { Avatar } from './Avatar.tsx';

interface ProfileModalProps {
  open: boolean;
  currentUser: UserPublic;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  currentUser,
  onClose,
}) => {
  const [username, setUsername] = useState(currentUser.username);
  const [color, setColor] = useState(currentUser.color);
  const [statusText, setStatusText] = useState(currentUser.statusText);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentUser.avatarUrl);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setUsername(currentUser.username);
    setColor(currentUser.color);
    setStatusText(currentUser.statusText);
    setAvatarFile(null);
    setAvatarRemoved(false);
    setPreviewUrl(currentUser.avatarUrl);
    setError('');
  }, [open, currentUser]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    setAvatarRemoved(false);
    const dataUrl = await fileToDataUrl(file);
    setPreviewUrl(dataUrl);
  }

  function handleResetAvatar() {
    setAvatarFile(null);
    setAvatarRemoved(true);
    setPreviewUrl(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const trimmedName = username.trim();
    if (trimmedName.length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      let avatarUrl: string | null = avatarRemoved ? null : currentUser.avatarUrl;
      if (avatarFile && auth.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        const dataUrl = await fileToDataUrl(avatarFile);
        const upRes = await fetch('/api/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ filename: avatarFile.name, dataUrl }),
        });
        const upData = await upRes.json();
        if (!upRes.ok) {
          setError(upData.error || 'Could not upload avatar image.');
          return;
        }
        if (upData.type === 'image' && typeof upData.url === 'string') {
          avatarUrl = upData.url;
        }
      }

      await updateMemberProfile(currentUser.id, {
        username: trimmedName,
        color,
        statusText,
        avatarUrl,
      });
      onClose();
    } catch {
      setError('Could not save profile changes. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-white/10 bg-[#313338] p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-3">
          <h2 id="profile-modal-title" className="text-lg font-bold text-white">
            Your Profile
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile settings"
            className="rounded-md p-1 text-[#949BA4] hover:bg-[#3F4147] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-[#DA373C]/40 bg-[#DA373C]/10 px-3 py-2 text-xs text-[#FF9EA1]"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar
              username={username || currentUser.username}
              color={color}
              avatarUrl={previewUrl}
              size="lg"
            />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="avatar-upload-input"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#383A40] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4E5058]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Change Avatar</span>
                </label>
                {previewUrl ? (
                  <button
                    type="button"
                    onClick={handleResetAvatar}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#2B2D31] px-2.5 py-2 text-xs font-medium text-[#B5BAC1] hover:bg-[#3F4147] hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                ) : null}
              </div>
              <input
                id="avatar-upload-input"
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <p className="text-xs text-[#949BA4]">PNG, JPG, GIF, or WebP up to 6 MB.</p>
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-username-input"
              className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]"
            >
              Display Name
            </label>
            <input
              id="profile-username-input"
              type="text"
              required
              minLength={2}
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Your crew nickname"
              className="w-full rounded-lg border border-white/10 bg-[#1E1F22] px-3 py-2 text-sm text-white placeholder-[#72767D] focus:border-[#5865F2] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="profile-color-input"
              className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]"
            >
              Display Color
            </label>
            <input
              id="profile-color-input"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-full cursor-pointer rounded-lg border border-white/10 bg-[#1E1F22] p-1"
            />
          </div>

          <div>
            <label
              htmlFor="profile-status-input"
              className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]"
            >
              Custom Status
            </label>
            <input
              id="profile-status-input"
              type="text"
              maxLength={40}
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              placeholder="e.g. Playing FIFA with the squad"
              className="w-full rounded-lg border border-white/10 bg-[#1E1F22] px-3 py-2 text-sm text-white placeholder-[#72767D] focus:border-[#5865F2] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[#383A40] px-4 py-2 text-sm font-medium text-white hover:bg-[#4E5058]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#5865F2] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4752C4] disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
