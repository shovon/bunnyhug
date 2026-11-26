// Generic: runs a task while holding a lock file, so processes that share a directory take turns.
// A lock file older than STALE_MS belongs to a process that died holding it, so it is removed.
import { open, rm, stat, type FileHandle } from 'node:fs/promises'

const STALE_MS = 10_000
const GIVE_UP_MS = 20_000
const RETRY_MS = 10

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function removeIfStale(path: string): Promise<void> {
  try {
    const { mtimeMs } = await stat(path)
    if (Date.now() - mtimeMs > STALE_MS) await rm(path, { force: true })
  } catch {
    // The lock was released while we looked; there is nothing to remove.
  }
}

async function acquire(path: string): Promise<FileHandle> {
  const giveUpAt = Date.now() + GIVE_UP_MS
  for (;;) {
    try {
      return await open(path, 'wx')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    await removeIfStale(path)
    if (Date.now() > giveUpAt) throw new Error(`could not take the lock ${path}`)
    await sleep(RETRY_MS)
  }
}

export async function withFileLock<T>(path: string, task: () => Promise<T>): Promise<T> {
  const handle = await acquire(path)
  try {
    return await task()
  } finally {
    await handle.close()
    await rm(path, { force: true })
  }
}
