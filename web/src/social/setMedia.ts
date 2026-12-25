// What a lap of one's own is given to show: a clip, a picture, or word that one is being made (WEB-102). In a chunk of its own: Home only reads.
import { clipFile, removeClip } from './clipStore'
import { SocialError, type LapPost, type MediaUpdate } from './contracts'
import type { KeptMedia, KeptPost, LocalApi } from './localApi'

export async function setMedia(a: LocalApi, postId: string, u: MediaUpdate): Promise<LapPost> {
  const { trace } = await a.dress(a.ownLap(await a.state(), postId, 'Only its author can give a lap a video.'))
  const store = async (ext: 'jpg' | 'mp4', bytes: Blob) => {
    try {
      const w = await clipFile(postId, ext, true).then((h) => h.createWritable())
      await w.write(bytes)
      await w.close()
    } catch (e) {
      a.notKept(e)
    }
    a.forget(postId, ext)
  }
  let next: (was?: KeptMedia) => KeptMedia
  if (u.state === 'ready') {
    const { state, video: file, bytes, width, height, durationS, fps, t } = u, video = { bytes, width, height, durationS, ...(fps === undefined ? {} : { fps }), t }
    if (!file.size || file.size !== bytes || ![width, height, durationS, fps ?? 1].every((v) => v > 0 && Number.isFinite(v)) || t.length !== trace.t.length || !t.every((v, i) => v >= (t[i - 1] ?? 0) && Number.isFinite(v))) {
      throw new SocialError('invalid', "That video isn't of this lap.")
    }
    // The export worker writes the clip in place (clips.ts), and `file` is that very file: nothing to copy then.
    // Anything else is kept from here, as an HTTP client would send it (WEB-111).
    const there = await clipFile(postId, 'mp4').then((h) => h.getFile()).catch(() => null)
    if (there?.size === file.size && there.lastModified === (file as File).lastModified) a.forget(postId, 'mp4')
    else await store('mp4', file)
    next = (was) => ({ state, poster: was?.poster, video })
  } else if (u.state === 'still') {
    await store('jpg', u.poster)
    next = () => ({ state: 'still', poster: true })
  } else if (u.state === 'failed') next = (was) => ({ state: 'failed', line: u.line, poster: was?.poster })
  else {
    if (u.poster) await store('jpg', u.poster)
    next = (was) => ({ state: 'preparing', poster: !!u.poster || was?.poster })
  }
  // Read and put back in one transaction: a lap deleted meanwhile stays deleted, and so do its files.
  await a.keep([{ edit: [`post:${postId}`, (r: { id: string; post: KeptPost }) => ({ ...r, post: { ...r.post, media: next(r.post.media) } })] }])
  const s = await a.state()
  if (!s.own.some((p) => p.id === postId)) await removeClip(postId)
  return a.ownLap(s, postId, '')
}
