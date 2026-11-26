export type DropzoneLimits = {
  /** Mime types ("image/png", "image/*") or extensions (".pdf"). Empty = any. */
  accept: readonly string[]
  maxBytes: number
  maxFiles: number
}

export type Rejection = { file: File; reason: string }

export type Partitioned = { accepted: File[]; rejected: Rejection[] }

const matchesAccept = (file: File, accept: readonly string[]): boolean =>
  accept.length === 0 ||
  accept.some((a) => {
    const pattern = a.trim().toLowerCase()
    if (pattern.startsWith(".")) return file.name.toLowerCase().endsWith(pattern)
    if (pattern.endsWith("/*"))
      return file.type.toLowerCase().startsWith(pattern.slice(0, -1))
    return file.type.toLowerCase() === pattern
  })

/** The single rule for which dropped/selected files are allowed. */
export const partitionFiles = (
  files: readonly File[],
  limits: DropzoneLimits,
): Partitioned => {
  const accepted: File[] = []
  const rejected: Rejection[] = []
  for (const file of files) {
    if (!matchesAccept(file, limits.accept))
      rejected.push({ file, reason: "File type not allowed" })
    else if (file.size > limits.maxBytes)
      rejected.push({ file, reason: "File is too large" })
    else if (accepted.length >= limits.maxFiles)
      rejected.push({ file, reason: "Too many files" })
    else accepted.push(file)
  }
  return { accepted, rejected }
}
