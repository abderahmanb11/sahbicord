export interface TextSegment {
  type: 'text' | 'link';
  value: string;
  isImage: boolean;
}

const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+)/g;
const URL_TEST_REGEX = /^https?:\/\/[^\s]+$/i;
const IMAGE_EXT_REGEX = /\.(png|jpg|jpeg|gif|webp)(\?.*)?$/i;

export function parseMessageSegments(text: string): TextSegment[] {
  if (!text) return [];
  const parts = text.split(URL_SPLIT_REGEX);
  const segments: TextSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (URL_TEST_REGEX.test(part)) {
      segments.push({
        type: 'link',
        value: part,
        isImage: IMAGE_EXT_REGEX.test(part),
      });
    } else {
      segments.push({
        type: 'text',
        value: part,
        isImage: false,
      });
    }
  }

  return segments;
}

export function formatMessageTime(timestamp: number): string {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getShareableOrigin(currentOrigin: string): string {
  const trimmed = currentOrigin.replace(/\/$/, '');
  if (trimmed.includes('://ais-dev-')) {
    return trimmed.replace('://ais-dev-', '://ais-pre-');
  }
  return trimmed;
}

export function buildInviteUrl(origin: string, code: string): string {
  const shareableOrigin = getShareableOrigin(origin);
  return `${shareableOrigin}/?invite=${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function sanitizeChannelSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
