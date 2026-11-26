// Pure file-selection rules for the dropzone. No DOM, so it is testable as-is.

export type FileLike = { name: string; size: number; type: string }

export type DropzoneOptions = {
  // Extensions (".pdf") or MIME patterns ("image/*", "text/plain"). Omit to accept all.
  accept?: string[]
  // Max bytes per file. Omit for no limit.
  maxSize?: number
  // Default true. When false, only the first file is kept.
  multiple?: boolean
}

export type Rejection = { name: string; reason: string }

export function matchesAccept(file: FileLike, accept: string[]): boolean {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.some((rule) => {
    const r = rule.toLowerCase()
    if (r.startsWith(".")) return name.endsWith(r)
    if (r.endsWith("/*")) return type.startsWith(r.slice(0, -1))
    return type === r
  })
}

// Returns a reason string if the file is rejected, otherwise null.
export function checkFile(file: FileLike, opts: DropzoneOptions): string | null {
  if (opts.accept && opts.accept.length > 0 && !matchesAccept(file, opts.accept)) {
    return "file type not allowed"
  }
  if (opts.maxSize !== undefined && file.size > opts.maxSize) {
    return `larger than ${(opts.maxSize / 2 ** 20).toFixed(1)} MB`
  }
  return null
}

export function selectFiles<T extends FileLike>(
  files: T[],
  opts: DropzoneOptions,
): { accepted: T[]; rejected: Rejection[] } {
  const accepted: T[] = []
  const rejected: Rejection[] = []
  const pool = opts.multiple === false ? files.slice(0, 1) : files

  for (const file of files.slice(pool.length)) {
    rejected.push({ name: file.name, reason: "only one file allowed" })
  }
  for (const file of pool) {
    const reason = checkFile(file, opts)
    if (reason) rejected.push({ name: file.name, reason })
    else accepted.push(file)
  }
  return { accepted, rejected }
}
