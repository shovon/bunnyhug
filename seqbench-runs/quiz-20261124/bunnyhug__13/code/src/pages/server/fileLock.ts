// An exclusive lock file shared by every process that opens the same collection (the server and the
// command line). Generic: it knows nothing about pages.
import { rm, stat, writeFile } from 'node:fs/promises'

const RETRY_MS = 10
const GIVE_UP_MS = 10_000
// A lock this old was left behind by a process that died while holding it.
const STALE_MS = 30_000

export async function withFileLock<T>(lockFile: string, task: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + GIVE_UP_MS
  while (!(await tryCreate(lockFile))) {
    await removeIfStale(lockFile)
    if (Date.now() > deadline) throw new Error(`timed out waiting for lock ${lockFile}`)
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
  }
  try {
    return await task()
  } finally {
    await rm(lockFile, { force: true })
  }
}

async function tryCreate(file: string): Promise<boolean> {
  try {
    await writeFile(file, '', { flag: 'wx' })
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw error
  }
}

async function removeIfStale(file: string): Promise<void> {
  try {
    const info = await stat(file)
    if (Date.now() - info.mtimeMs > STALE_MS) await rm(file, { force: true })
  } catch {
    // The lock was released before we looked; the caller simply tries again.
  }
}
