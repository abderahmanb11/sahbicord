import React, { useEffect, useRef, useState } from 'react';
import {
  Hash,
  Menu,
  Users,
  Paperclip,
  Smile,
  Send,
  Reply,
  Trash2,
  X,
  FileText,
  CornerDownRight,
} from 'lucide-react';
import type { ChatMessage, ReplyQuote, TextChannel, UserPublic } from '../shared/types.ts';
import { formatMessageTime, parseMessageSegments } from '../utils/format.ts';
import { Avatar } from './Avatar.tsx';

const QUICK_EMOJIS = ['😂', '🔥', '❤️', '👍', '😎', '🎮', '💀', '🇲🇦', '😭', '🤝'];
const REACTION_EMOJIS = ['👍', '❤️', '😂', '🔥'];

interface ChatAreaProps {
  channel: TextChannel | undefined;
  currentUser: UserPublic;
  messages: ChatMessage[];
  typingNames: string[];
  onlineCount: number;
  onOpenLeftDrawer: () => void;
  onOpenRightDrawer: () => void;
  onSendMessage: (text: string, replyTo: ReplyQuote | null) => void;
  onUploadFile: (file: File, caption: string, replyTo: ReplyQuote | null) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onTyping: (isTyping: boolean) => void;
  onOpenLightbox: (url: string) => void;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  channel,
  currentUser,
  messages,
  typingNames,
  onlineCount,
  onOpenLeftDrawer,
  onOpenRightDrawer,
  onSendMessage,
  onUploadFile,
  onToggleReaction,
  onDeleteMessage,
  onTyping,
  onOpenLightbox,
}) => {
  const [text, setText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ReplyQuote | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [channel?.id, messages.length]);

  useEffect(() => {
    setReplyingTo(null);
    setUploadError('');
  }, [channel?.id]);

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendMessage(trimmed, replyingTo);
    onTyping(false);
    setText('');
    setReplyingTo(null);
    setEmojiOpen(false);
  }

  function handleTextChange(value: string) {
    setText(value);
    onTyping(true);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      onTyping(false);
    }, 1500);
  }

  async function processFile(file: File) {
    setUploadError('');
    if (file.size > 6 * 1024 * 1024) {
      setUploadError('File must be 6 MB or smaller.');
      return;
    }
    setUploading(true);
    try {
      await onUploadFile(file, text.trim(), replyingTo);
      setText('');
      setReplyingTo(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void processFile(file);
          break;
        }
      }
    }
  }

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-[#313338]">
      {/* Channel Header */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-[#26272B] px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenLeftDrawer}
            aria-label="Open channels"
            className="rounded-md p-1.5 text-[#B5BAC1] hover:bg-[#3F4147] hover:text-white md:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Hash className="h-5 w-5 shrink-0 text-[#80848E]" />
          <h1 className="truncate text-base font-semibold text-white">
            {channel ? channel.name : 'general'}
          </h1>
          {channel?.topic ? (
            <span className="hidden truncate text-xs text-[#949BA4] lg:inline">
              · {channel.topic}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden text-xs text-[#949BA4] tabular-nums sm:inline">
            {onlineCount} online
          </span>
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

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto px-4 pt-6 pb-4" data-testid="messages-feed">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-end pb-4">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#3F4147] text-white">
              <Hash className="h-7 w-7" />
            </div>
            <h2 className="text-2xl font-bold text-white">
              Welcome to #{channel?.name || 'general'}
            </h2>
            <p className="mt-1 text-sm text-[#949BA4]">
              This is the start of the channel. Send a message, paste a screenshot, or share a clip.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg) => {
              const segments = parseMessageSegments(msg.text);
              const inlineImages = segments.filter((s) => s.type === 'link' && s.isImage);
              const canDelete = msg.userId === currentUser.id || currentUser.isAdmin;

              return (
                <article
                  key={msg.id}
                  className="group relative flex gap-3.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-[#2E3035]"
                >
                  {/* Hover Action Bar */}
                  <div className="absolute -top-3 right-2 z-10 flex items-center gap-0.5 rounded-md border border-[#1E1F22] bg-[#2B2D31] p-0.5 opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => onToggleReaction(msg.id, emoji)}
                        aria-label={`React with ${emoji}`}
                        className="rounded px-1.5 py-1 text-sm hover:bg-[#3F4147]"
                      >
                        {emoji}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo({
                          id: msg.id,
                          username: msg.username,
                          text: msg.text || '[Attachment]',
                        });
                        inputRef.current?.focus();
                      }}
                      aria-label={`Reply to ${msg.username}`}
                      title="Reply"
                      className="rounded p-1.5 text-[#B5BAC1] hover:bg-[#3F4147] hover:text-white"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => onDeleteMessage(msg.id)}
                        aria-label="Delete message"
                        title="Delete"
                        className="rounded p-1.5 text-[#B5BAC1] hover:bg-[#3F4147] hover:text-[#FF7B7E]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  <div className="pt-0.5">
                    <Avatar
                      username={msg.username}
                      color={msg.color}
                      avatarUrl={msg.avatarUrl}
                      size="md"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    {msg.replyTo ? (
                      <div className="mb-1 inline-flex max-w-full items-center gap-1.5 rounded bg-[#2B2D31] px-2 py-0.5 text-xs text-[#B5BAC1]">
                        <CornerDownRight className="h-3 w-3 shrink-0 text-[#5865F2]" />
                        <span className="font-semibold text-white">@{msg.replyTo.username}</span>
                        <span className="truncate text-[#949BA4]">{msg.replyTo.text}</span>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-baseline gap-2">
                      <span
                        style={{ color: msg.color || '#FFFFFF' }}
                        className="text-sm font-semibold"
                      >
                        {msg.username}
                      </span>
                      {msg.isAdmin ? (
                        <span className="text-[11px] font-medium text-[#8EA1E1]">Admin</span>
                      ) : null}
                      <time className="font-mono text-[11px] text-[#949BA4] tabular-nums">
                        {formatMessageTime(msg.timestamp)}
                      </time>
                    </div>

                    {msg.text ? (
                      <div className="mt-0.5 break-words whitespace-pre-wrap text-[15px] leading-relaxed text-[#DBDEE1]">
                        {segments.map((seg, idx) =>
                          seg.type === 'link' ? (
                            <a
                              key={idx}
                              href={seg.value}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#00A8FC] hover:underline"
                            >
                              {seg.value}
                            </a>
                          ) : (
                            <React.Fragment key={idx}>{seg.value}</React.Fragment>
                          ),
                        )}
                      </div>
                    ) : null}

                    {inlineImages.map((imgSeg, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onOpenLightbox(imgSeg.value)}
                        aria-label="Open image preview"
                        className="mt-2 block overflow-hidden rounded-lg border border-white/10"
                      >
                        <img
                          src={imgSeg.value}
                          alt="Shared attachment"
                          referrerPolicy="no-referrer"
                          className="max-h-64 max-w-xs object-contain"
                        />
                      </button>
                    ))}

                    {msg.attachment ? (
                      msg.attachment.type === 'image' ? (
                        <button
                          type="button"
                          onClick={() => onOpenLightbox(msg.attachment!.url)}
                          aria-label={`View ${msg.attachment.name}`}
                          className="mt-2 block overflow-hidden rounded-lg border border-white/10"
                        >
                          <img
                            src={msg.attachment.url}
                            alt={msg.attachment.name}
                            referrerPolicy="no-referrer"
                            className="max-h-64 max-w-xs object-contain"
                          />
                        </button>
                      ) : msg.attachment.type === 'video' ? (
                        <video
                          src={msg.attachment.url}
                          controls
                          className="mt-2 max-h-64 max-w-sm rounded-lg border border-white/10"
                        />
                      ) : (
                        <a
                          href={msg.attachment.url}
                          download={msg.attachment.name}
                          className="mt-2 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#2B2D31] px-3 py-2 text-xs font-medium text-[#00A8FC] hover:bg-[#35373C]"
                        >
                          <FileText className="h-4 w-4 shrink-0" />
                          <span>{msg.attachment.name}</span>
                        </a>
                      )
                    ) : null}

                    {Object.keys(msg.reactions || {}).length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {Object.entries(msg.reactions).map(([emoji, userIds]) => {
                          if (!userIds.length) return null;
                          const mine = userIds.includes(currentUser.id);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => onToggleReaction(msg.id, emoji)}
                              aria-label={`${emoji} reaction, ${userIds.length}`}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors ${
                                mine
                                  ? 'border-[#5865F2] bg-[#5865F2]/20 text-white'
                                  : 'border-white/5 bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#383A40]'
                              }`}
                            >
                              <span>{emoji}</span>
                              <span>{userIds.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Typing Indicator & Errors */}
      <div className="flex h-5 shrink-0 items-center justify-between px-4 text-xs text-[#949BA4]">
        <span>
          {typingNames.length > 0
            ? `${typingNames.join(', ')} ${typingNames.length === 1 ? 'is' : 'are'} typing...`
            : ''}
        </span>
        {uploadError ? <span className="text-[#FF9EA1]">{uploadError}</span> : null}
      </div>

      {/* Reply Banner */}
      {replyingTo ? (
        <div className="mx-4 mb-2 flex items-center justify-between rounded-t-lg border border-b-0 border-white/10 bg-[#2B2D31] px-3 py-1.5 text-xs text-[#B5BAC1]">
          <span className="truncate">
            Replying to <strong className="text-white">@{replyingTo.username}</strong>
          </span>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            aria-label="Cancel reply"
            className="rounded p-0.5 text-[#949BA4] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Emoji Bar */}
      {emojiOpen ? (
        <div className="mx-4 mb-2 flex flex-wrap gap-1 rounded-lg border border-white/10 bg-[#2B2D31] p-2">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                setText((prev) => prev + emoji);
                inputRef.current?.focus();
              }}
              className="rounded p-1.5 text-lg hover:bg-[#3F4147]"
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}

      {/* Composer */}
      <div className="shrink-0 px-4 pb-4">
        <form
          onSubmit={handleFormSubmit}
          className="flex items-center gap-2 rounded-lg bg-[#383A40] px-3 py-1.5"
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept="image/*,video/mp4,video/webm,.pdf,.txt,.zip"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void processFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach image or file"
            title="Attach image or file"
            className="rounded-md p-1.5 text-[#B5BAC1] hover:bg-[#4E5058] hover:text-white disabled:opacity-50"
          >
            <Paperclip className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setEmojiOpen((prev) => !prev)}
            aria-label="Toggle emoji picker"
            title="Insert emoji"
            className="rounded-md p-1.5 text-[#B5BAC1] hover:bg-[#4E5058] hover:text-white"
          >
            <Smile className="h-5 w-5" />
          </button>

          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            onPaste={handlePaste}
            placeholder={
              uploading
                ? 'Uploading attachment...'
                : `Message #${channel?.name || 'general'} (or paste screenshot)`
            }
            aria-label={`Message #${channel?.name || 'general'}`}
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white placeholder-[#949BA4] focus:outline-none"
          />

          <button
            type="submit"
            disabled={!text.trim() || uploading}
            aria-label="Send message"
            className="flex items-center gap-1.5 rounded-md bg-[#5865F2] px-3 py-1.5 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-[#4752C4] disabled:opacity-40"
          >
            <Send className="h-4 w-4 shrink-0" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </main>
  );
};
