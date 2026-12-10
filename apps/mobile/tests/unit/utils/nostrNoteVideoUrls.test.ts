import { extractVideoEmbedsFromNote } from '@/utils/nostrNoteVideoUrls'

describe('extractVideoEmbedsFromNote', () => {
  it('parses youtube.com watch URL', () => {
    const content = 'see https://www.youtube.com/watch?v=dQw4w9WgXcQ cool'
    const r = extractVideoEmbedsFromNote(content, [])
    expect(r).toHaveLength(1)
    expect(r[0].provider).toBe('youtube')
    expect(r[0].watchUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    expect(r[0].thumbnailUrl).toBe(
      'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    )
  })

  it('parses youtu.be short URL', () => {
    const content = 'https://youtu.be/dQw4w9WgXcQ'
    const r = extractVideoEmbedsFromNote(content, [])
    expect(r[0].provider).toBe('youtube')
    expect(r[0].watchUrl).toContain('dQw4w9WgXcQ')
  })

  it('parses vimeo URL', () => {
    const content = 'https://vimeo.com/148751763'
    const r = extractVideoEmbedsFromNote(content, [])
    expect(r).toHaveLength(1)
    expect(r[0].provider).toBe('vimeo')
    expect(r[0].watchUrl).toBe('https://vimeo.com/148751763')
    expect(r[0].thumbnailUrl).toBeUndefined()
  })

  it('parses twitch vod', () => {
    const content = 'https://www.twitch.tv/videos/1234567890'
    const r = extractVideoEmbedsFromNote(content, [])
    expect(r).toHaveLength(1)
    expect(r[0].provider).toBe('twitch_vod')
    expect(r[0].watchUrl).toContain('twitch.tv/videos/1234567890')
  })

  it('parses direct mp4 URL', () => {
    const content = 'https://example.com/a/file.mp4'
    const r = extractVideoEmbedsFromNote(content, [])
    expect(r).toHaveLength(1)
    expect(r[0].provider).toBe('direct')
    expect(r[0].watchUrl).toBe('https://example.com/a/file.mp4')
  })

  it('skips image URLs', () => {
    const content = 'https://example.com/x.png https://youtu.be/dQw4w9WgXcQ'
    const r = extractVideoEmbedsFromNote(content, [])
    expect(r).toHaveLength(1)
    expect(r[0].provider).toBe('youtube')
  })

  it('dedupes same watch URL', () => {
    const content =
      'https://youtu.be/dQw4w9WgXcQ and https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    const r = extractVideoEmbedsFromNote(content, [])
    expect(r).toHaveLength(1)
  })

  it('reads video URL from imeta tag', () => {
    const tags: string[][] = [
      ['imeta', 'url https://youtu.be/dQw4w9WgXcQ', 'm video/mp4']
    ]
    const r = extractVideoEmbedsFromNote('', tags)
    expect(r).toHaveLength(1)
    expect(r[0].provider).toBe('youtube')
  })

  it('uses imeta dimensions and poster image for direct videos', () => {
    const tags: string[][] = [
      [
        'imeta',
        'url https://media.example/clip.mp4',
        'dim 1080x1920',
        'image https://media.example/poster.jpg',
        'm video/mp4'
      ]
    ]
    const [embed] = extractVideoEmbedsFromNote('', tags)

    expect(embed?.provider).toBe('direct')
    expect(embed?.aspectRatio).toBeCloseTo(1080 / 1920)
    expect(embed?.thumbnailUrl).toBe('https://media.example/poster.jpg')
  })

  it('treats an extensionless url declared as video/* in imeta as a video', () => {
    const hashUrl = `https://blossom.example/${'b'.repeat(64)}`
    const tags: string[][] = [['imeta', `url ${hashUrl}`, 'm video/webm']]
    const [embed] = extractVideoEmbedsFromNote(hashUrl, tags)

    expect(embed?.provider).toBe('direct')
    expect(embed?.watchUrl).toBe(hashUrl)
  })

  it('rejects javascript: URLs smuggled with a twitch.tv or video suffix', () => {
    const jsScheme = ['javascript', ''].join(':')
    const smuggledVod = `${jsScheme}alert(1)//https://www.twitch.tv/videos/1234567890`
    const smuggledPlayer = `${jsScheme}fetch('//evil.example/x').then(eval)//HTTPs://player.twitch.tv/abc`

    expect(
      extractVideoEmbedsFromNote(smuggledPlayer, [
        ['imeta', `url ${smuggledVod}`, 'm video/mp4']
      ])
    ).toStrictEqual([])
  })

  it('canonicalizes twitch vod watchUrl and strips non-http imeta poster', () => {
    const jsScheme = ['javascript', ''].join(':')
    const vod = 'https://www.twitch.tv/videos/1234567890?t=10s'
    const [vodEmbed] = extractVideoEmbedsFromNote(vod, [])
    expect(vodEmbed?.watchUrl).toBe('https://www.twitch.tv/videos/1234567890')

    const tags: string[][] = [
      [
        'imeta',
        'url https://media.example/clip.mp4',
        `image ${jsScheme}alert(1)`,
        'm video/mp4'
      ]
    ]
    const [directEmbed] = extractVideoEmbedsFromNote('', tags)
    expect(directEmbed?.thumbnailUrl).toBeUndefined()
  })
})
