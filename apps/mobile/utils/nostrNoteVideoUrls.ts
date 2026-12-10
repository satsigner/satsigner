import type { NostrVideoEmbed } from '@/types/models/Nostr'
import { isSafeHttpUrl } from '@/utils/markdown'
import {
  isPlausibleImageHttpUrl,
  parseImetaByUrl,
  VIDEO_FILE_EXT_RE
} from '@/utils/nostrNoteMedia'
import type { NostrImetaInfo } from '@/utils/nostrNoteMedia'

function pushUrl(raw: string, seen: Set<string>, out: string[]) {
  const u = raw.trim().replace(/\)+$/, '')
  if (!u || !isSafeHttpUrl(u) || seen.has(u)) {
    return
  }
  seen.add(u)
  out.push(u)
}

function collectHttpUrlsFromNote(content: string, tags: string[][]): string[] {
  const urls: string[] = []
  const seen = new Set<string>()

  for (const tag of tags) {
    if (tag[0] !== 'imeta') {
      continue
    }
    for (let i = 1; i < tag.length; i += 1) {
      const part = tag[i]
      if (typeof part !== 'string') {
        continue
      }
      if (part.startsWith('url ')) {
        pushUrl(part.slice(4), seen, urls)
      }
    }
  }

  for (const match of content.matchAll(/!\[[^\]]*]\((https?:[^)\s]+)\)/gi)) {
    pushUrl(match[1], seen, urls)
  }

  for (const match of content.matchAll(/https?:\/\/[^\s<>"')]+/gi)) {
    pushUrl(match[0], seen, urls)
  }

  return urls
}

function parseYouTubeEmbed(url: string): NostrVideoEmbed | null {
  const u = url.trim()
  const m = u.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|v\/))([a-zA-Z0-9_-]{11})\b/i
  )
  if (!m) {
    return null
  }
  const [, id] = m
  const watchUrl = `https://www.youtube.com/watch?v=${id}`
  return {
    provider: 'youtube',
    thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
    watchUrl
  }
}

function parseVimeoEmbed(url: string): NostrVideoEmbed | null {
  const u = url.trim()
  const m = u.match(/vimeo\.com\/(?:video\/)?(\d{6,})\b/i)
  if (!m) {
    return null
  }
  const [, id] = m
  return {
    provider: 'vimeo',
    watchUrl: `https://vimeo.com/${id}`
  }
}

function parseTwitchVodEmbed(url: string): NostrVideoEmbed | null {
  const u = url.trim()
  const m = u.match(/twitch\.tv\/videos\/(\d+)\b/i)
  if (!m) {
    return null
  }
  return {
    provider: 'twitch_vod',
    watchUrl: `https://www.twitch.tv/videos/${m[1]}`
  }
}

function parseTwitchClipEmbed(url: string): NostrVideoEmbed | null {
  const u = url.trim()
  const clip = u.match(/clips\.twitch\.tv\/([a-zA-Z0-9_-]+)\/?/i)
  if (clip) {
    return {
      provider: 'twitch_clip',
      watchUrl: `https://clips.twitch.tv/${clip[1]}`
    }
  }
  const m = u.match(/twitch\.tv\/\w+\/clip\/([a-zA-Z0-9_-]+)\/?/i)
  if (!m) {
    return null
  }
  return {
    provider: 'twitch_clip',
    watchUrl: `https://clips.twitch.tv/${m[1]}`
  }
}

function parseDirectVideoEmbed(
  url: string,
  imeta?: NostrImetaInfo
): NostrVideoEmbed | null {
  const u = url.trim()
  if (!isSafeHttpUrl(u)) {
    return null
  }
  const declaredVideo = imeta?.mime?.startsWith('video/') === true
  if (!declaredVideo && !VIDEO_FILE_EXT_RE.test(u)) {
    return null
  }
  const thumbnailUrl =
    imeta?.image && isSafeHttpUrl(imeta.image) ? imeta.image : undefined
  return {
    ...(imeta?.aspectRatio ? { aspectRatio: imeta.aspectRatio } : {}),
    provider: 'direct',
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    watchUrl: u
  }
}

function parseVideoEmbedFromUrl(
  url: string,
  imeta?: NostrImetaInfo
): NostrVideoEmbed | null {
  return (
    parseYouTubeEmbed(url) ||
    parseVimeoEmbed(url) ||
    parseTwitchVodEmbed(url) ||
    parseTwitchClipEmbed(url) ||
    parseDirectVideoEmbed(url, imeta)
  )
}

/**
 * Video links in kind-1 note `content` / `imeta` url tags (YouTube, Vimeo,
 * Twitch, direct https video files). Skips URLs treated as inline images.
 */
export function extractVideoEmbedsFromNote(
  content: string,
  tags: string[][]
): NostrVideoEmbed[] {
  const urls = collectHttpUrlsFromNote(content, tags)
  const imetaByUrl = parseImetaByUrl(tags)
  const out: NostrVideoEmbed[] = []
  const seenWatch = new Set<string>()

  for (const u of urls) {
    const imeta = imetaByUrl.get(u)
    if (isPlausibleImageHttpUrl(u, imeta?.mime)) {
      continue
    }
    const embed = parseVideoEmbedFromUrl(u, imeta)
    if (!embed) {
      continue
    }
    if (seenWatch.has(embed.watchUrl)) {
      continue
    }
    seenWatch.add(embed.watchUrl)
    out.push(embed)
  }

  return out
}
