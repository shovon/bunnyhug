// Pure rules for the FileDropzone. No DOM, no I/O: works on anything shaped like a File.

export type FileLike = {
  readonly name: string
  readonly type: string
  readonly size: number
}

export type DropzonePolicy = {
  /** Extensions (".pdf") or MIME types ("image/png", "image/*"). Empty/undefined = accept all. */
  readonly accept?: readonly string[]
  /** Maximum size of a single file, in bytes. */
  readonly maxSize?: number
  /** Maximum number of files the dropzone may hold in total. */
  readonly maxFiles?: number
}

export type RejectReason = "type" | "size" | "count"

export type Rejection<T extends FileLike> = { readonly file: T; readonly reason: RejectReason }

export type Validation<T extends FileLike> = {
  readonly accepted: T[]
  readonly rejected: Rejection<T>[]
}

export function matchesAccept(file: FileLike, accept: readonly string[]): boolean {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.some((rule) => {
    const r = rule.toLowerCase()
    if (r.startsWith(".")) return name.endsWith(r)
    if (r.endsWith("/*")) return type.startsWith(r.slice(0, -1))
    return type === r
  })
}

/**
 * Splits incoming files into accepted and rejected.
 * `alreadyHeld` is how many files the caller already has, so `maxFiles` counts the total.
 */
export function validateFiles<T extends FileLike>(
  files: readonly T[],
  policy: DropzonePolicy,
  alreadyHeld = 0,
): Validation<T> {
  const accept = policy.accept ?? []
  const slots = policy.maxFiles === undefined ? Infinity : Math.max(0, policy.maxFiles - alreadyHeld)
  const accepted: T[] = []
  const rejected: Rejection<T>[] = []

  for (const file of files) {
    if (accept.length > 0 && !matchesAccept(file, accept)) {
      rejected.push({ file, reason: "type" })
    } else if (policy.maxSize !== undefined && file.size > policy.maxSize) {
      rejected.push({ file, reason: "size" })
    } else if (accepted.length >= slots) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`
}
