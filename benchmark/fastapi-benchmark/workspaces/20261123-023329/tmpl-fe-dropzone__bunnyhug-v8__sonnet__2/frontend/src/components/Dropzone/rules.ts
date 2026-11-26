export type DropzoneLimits = {
  /** MIME types or extensions (e.g. "image/png", "image/*", ".pdf"). Empty = any. */
  accept: readonly string[]
  /** Maximum size in bytes per file. */
  maxSize: number
  /** Maximum number of files. */
  maxFiles: number
}

export type Rejection = { file: File; reason: string }

export type Partition = { accepted: File[]; rejected: Rejection[] }

export function matchesAccept(
  file: Pick<File, "name" | "type">,
  accept: readonly string[],
): boolean {
  if (accept.length === 0) return true
  const name = file.name.toLowerCase()
  return accept.some((rule) => {
    const r = rule.trim().toLowerCase()
    if (r.startsWith(".")) return name.endsWith(r)
    if (r.endsWith("/*")) return file.type.toLowerCase().startsWith(r.slice(0, -1))
    return file.type.toLowerCase() === r
  })
}

/** The single rule deciding which dropped files are acceptable. */
export function partitionFiles(
  files: readonly File[],
  limits: DropzoneLimits,
): Partition {
  const accepted: File[] = []
  const rejected: Rejection[] = []
  for (const file of files) {
    if (!matchesAccept(file, limits.accept)) {
      rejected.push({ file, reason: "File type not allowed" })
    } else if (file.size > limits.maxSize) {
      rejected.push({ file, reason: "File is too large" })
    } else if (accepted.length >= limits.maxFiles) {
      rejected.push({ file, reason: "Too many files" })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}
