const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts the 11-character YouTube video ID from standard watch, share,
 * embed, live, or Shorts URLs, or returns null if invalid.
 */
export function extractYouTubeId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const segments = parsed.pathname.split('/').filter(Boolean);

  let candidate: string | null = null;
  if (host === 'youtu.be') {
    candidate = segments[0] || null;
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    if (segments[0] === 'watch' || parsed.searchParams.has('v')) {
      candidate = parsed.searchParams.get('v');
    } else if (
      segments[0] === 'embed' ||
      segments[0] === 'shorts' ||
      segments[0] === 'live' ||
      segments[0] === 'v'
    ) {
      candidate = segments[1] || null;
    }
  }

  return candidate && YOUTUBE_ID_PATTERN.test(candidate) ? candidate : null;
}

export function isYouTubeShortUrl(rawInput: string): boolean {
  try {
    const parsed = new URL(rawInput.startsWith('http') ? rawInput : `https://${rawInput}`);
    return parsed.pathname.toLowerCase().includes('/shorts/');
  } catch {
    return false;
  }
}

export function getYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}
