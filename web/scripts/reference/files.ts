// Stands in for src/social/clipStore.ts in the reference server (WEB-146): the clips and posters are files in its temporary
// directory. The names, and which of them there are, stay the app's.

import { mkdirSync, openAsBlob, readdirSync, rmSync, statSync } from 'node:fs'
import { open, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { DIR, test } from './store'

const CLIPS = join(DIR, 'clips')
mkdirSync(CLIPS)
export const pathOf = (id: string, ext: string): string => join(CLIPS, `${id}.${ext}`)
/** Size and age; null: there is none. */
export const statOf = (id: string, ext: string): { size: number; mtimeMs: number } | null => statSync(pathOf(id, ext), { throwIfNoEntry: false }) ?? null

export class NoFiles extends Error {}
export const canWriteFiles = (): boolean => true
export const whyNoFiles = async (): Promise<string | null> => null

let parts = 0
/** As much of a FileSystemFileHandle as is used. What is written is there once it is closed, and whole. */
export async function clipFile(id: string, ext: 'mp4' | 'jpg', create = false) {
  const path = pathOf(id, ext)
  if (test.broken) throw new Error('no storage')
  if (!create && !statOf(id, ext)) throw new Error(`no ${path}`)
  return {
    getFile: async (): Promise<Blob & { lastModified: number }> => Object.assign(await openAsBlob(path), { lastModified: statSync(path).mtimeMs }),
    async createWritable() {
      const part = `${path}.part${++parts}`, f = await open(part, 'w')
      const w = new WritableStream<Uint8Array>({ write: async (c) => { await f.write(c) }, close: async () => { await f.close(); await rename(part, path) }, abort: async () => { await f.close(); rmSync(part, { force: true }) } })
      return Object.assign(w, {
        write: async (b: Blob | Uint8Array) => { await f.write(b instanceof Blob ? new Uint8Array(await b.arrayBuffer()) : b) },
        close: async () => { const c = w.getWriter(); await c.close() },
      })
    },
  }
}
export const clipNames = async (): Promise<string[]> => readdirSync(CLIPS)
export async function removeClip(id: string, ext = ''): Promise<void> {
  for (const n of await clipNames()) if (n.startsWith(`${id}.${ext}`)) rmSync(join(CLIPS, n), { force: true })
}

export { isSampleFile, sampleFile, SAMPLE_FPS, SAMPLE_H, SAMPLE_W, sampleFrames } from '../../src/social/clipStore'
