import React, { useState } from 'react';
import { LogOut, ShieldAlert, UserPlus, RefreshCw, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';

interface AuthViewProps {
  serverName: string;
  initialInviteCode: string;
  firebaseUser: User | null;
  authError: string;
  isBanned: boolean;
  isJoiningAuto: boolean;
  onGoogleSignIn: () => Promise<void>;
  onRedeemInvite: (code: string, displayName: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onRetryAllowlist: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
}

const GoogleIcon: React.FC = () => (
  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.6-5.5 3.6-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 2.9 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
    />
    <path
      fill="#34A853"
      d="M3.2 7.3l3.2 2.4C7.3 7.5 9.5 6 12 6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 2.9 14.6 2 12 2 8.1 2 4.8 4.2 3.2 7.3z"
      opacity="0"
    />
    <path
      fill="#FBBC05"
      d="M5.9 14.3l-.8 2.4-2.5.1A9.9 9.9 0 0 1 2 12c0-1.6.4-3.1 1.1-4.5l2.8 2.1c-.2.7-.4 1.5-.4 2.4 0 .8.2 1.6.4 2.3z"
    />
    <path
      fill="#34A853"
      d="M12 22c2.7 0 5-.9 6.6-2.4l-3.1-2.5c-.9.6-2 .9-3.5.9-2.7 0-5-1.8-5.8-4.2l-3.1 2.4C4.7 19.6 8.1 22 12 22z"
    />
    <path
      fill="#4285F4"
      d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4c-.2 1.2-.9 2.2-1.9 2.9l3.1 2.5c1.8-1.7 3-4.2 3-7.3z"
    />
  </svg>
);

export const AuthView: React.FC<AuthViewProps> = ({
  serverName,
  initialInviteCode,
  firebaseUser,
  authError,
  isBanned,
  isJoiningAuto,
  onGoogleSignIn,
  onRedeemInvite,
  onRetryAllowlist,
  onSignOut,
}) => {
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [displayName, setDisplayName] = useState(
    firebaseUser?.displayName?.slice(0, 24) ||
      firebaseUser?.email?.split('@')[0]?.slice(0, 24) ||
      '',
  );
  const [localError, setLocalError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(false);

  const errorText = localError || authError;

  async function handleGoogleClick() {
    setLocalError('');
    setStatusMessage('');
    setSubmitting(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError('');
    setStatusMessage('');
    setSubmitting(true);
    try {
      const result = await onRedeemInvite(inviteCode, displayName);
      if (!result.ok) {
        setLocalError(result.error);
      }
    } catch {
      setLocalError('Could not redeem invite code. Please check the code and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckAllowlist() {
    setLocalError('');
    setStatusMessage('');
    setCheckingAccess(true);
    try {
      const joined = await onRetryAllowlist();
      if (!joined) {
        setStatusMessage('Your email is not pre-approved yet. Enter an invite code from the admin.');
      }
    } finally {
      setCheckingAccess(false);
    }
  }

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[#1E1F22] px-4 py-8">
      <section className="w-full max-w-md rounded-xl border border-white/5 bg-[#313338] p-7 shadow-2xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#5865F2] text-xl font-bold text-white shadow-lg">
            S
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">{serverName}</h1>
          <p className="mt-1.5 text-balance text-sm text-[#949BA4]">
            Private invite-only voice and chat server for you and your crew.
          </p>
        </div>

        {errorText ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-[#DA373C]/40 bg-[#DA373C]/10 px-3 py-2 text-center text-sm text-[#FF9EA1]"
          >
            {errorText}
          </div>
        ) : null}

        {statusMessage ? (
          <div
            role="status"
            className="mb-4 rounded-lg border border-white/10 bg-[#2B2D31] px-3 py-2 text-center text-xs text-[#DBDEE1]"
          >
            {statusMessage}
          </div>
        ) : null}

        {/* State 1: Not signed in */}
        {!firebaseUser ? (
          <div className="space-y-4">
            {initialInviteCode ? (
              <div className="rounded-lg border border-[#23A559]/30 bg-[#23A559]/10 px-3.5 py-2.5 text-balance text-center text-xs text-[#B8F2CE]">
                Invite code detected:{' '}
                <span className="font-mono font-bold tracking-wider text-white">
                  {initialInviteCode}
                </span>
                . Sign in with Google to accept it.
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-[#1E1F22] whitespace-nowrap transition-colors hover:bg-[#EBEDEF] disabled:opacity-60"
            >
              <GoogleIcon />
              <span>{submitting ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
            </button>

            <div className="flex items-center justify-center gap-1.5 pt-1 text-center text-xs text-[#949BA4]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#5865F2]" />
              <span>Synced live across devices · Invite only</span>
            </div>
          </div>
        ) : !firebaseUser.emailVerified ? (
          /* State 2: Email not verified */
          <div className="space-y-4 text-center">
            <div className="rounded-lg border border-[#F0B232]/30 bg-[#F0B232]/10 p-4 text-sm text-[#F8DF9D]">
              Your Google email address needs to be verified before joining {serverName}.
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#383A40] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4E5058]"
            >
              <LogOut className="h-4 w-4" />
              <span>Switch Google Account</span>
            </button>
          </div>
        ) : isBanned ? (
          /* State 3: Banned member */
          <div className="space-y-4 text-center">
            <div className="flex flex-col items-center gap-2 rounded-lg border border-[#DA373C]/40 bg-[#DA373C]/10 p-4 text-sm text-[#FF9EA1]">
              <ShieldAlert className="h-6 w-6" />
              <p className="font-semibold text-white">Access Revoked</p>
              <p className="text-xs text-[#FF9EA1]">
                The admin has banned this account from {serverName}.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#383A40] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#4E5058]"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : isJoiningAuto ? (
          /* State 3b: Checking admin/allowlist */
          <div className="py-6 text-center text-sm text-[#B5BAC1]">
            Checking your server access...
          </div>
        ) : (
          /* State 4: Verified Google user, needs invite code or allowlist */
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#2B2D31] px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {firebaseUser.displayName || 'Signed in'}
                </div>
                <div className="truncate text-xs text-[#949BA4]">{firebaseUser.email}</div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="shrink-0 rounded-md px-2.5 py-1 text-xs font-medium text-[#B5BAC1] hover:bg-[#3F4147] hover:text-white"
              >
                Switch
              </button>
            </div>

            <form onSubmit={handleJoinSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="join-display-name"
                  className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]"
                >
                  Display Name
                </label>
                <input
                  id="join-display-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={24}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How friends see you"
                  className="w-full rounded-lg border border-white/10 bg-[#1E1F22] px-3.5 py-2.5 text-sm text-white placeholder-[#72767D] focus:border-[#5865F2] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="join-invite-code"
                  className="mb-1.5 block text-xs font-semibold text-[#B5BAC1]"
                >
                  Invite Code
                </label>
                <input
                  id="join-invite-code"
                  type="text"
                  required
                  maxLength={6}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="e.g. A1B2C3"
                  className="w-full rounded-lg border border-white/10 bg-[#1E1F22] px-3.5 py-2.5 font-mono text-sm uppercase tracking-widest text-white placeholder-[#72767D] focus:border-[#5865F2] focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-[#949BA4]">
                  Ask the server admin for a 6-character invite code, or ask them to add your Gmail
                  to the approved list.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#5865F2] px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#4752C4] disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>{submitting ? 'Joining Server...' : 'Join Server'}</span>
              </button>
            </form>

            <button
              type="button"
              onClick={handleCheckAllowlist}
              disabled={checkingAccess}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#2B2D31] px-3 py-2 text-xs font-medium text-[#DBDEE1] hover:bg-[#383A40] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingAccess ? 'animate-spin' : ''}`} />
              <span>{checkingAccess ? 'Checking...' : 'I was added by Gmail — Check Access'}</span>
            </button>
          </div>
        )}
      </section>
    </main>
  );
};
