export type FileConstraints = {
  /** Comma-separated list as in the HTML `accept` attribute. */
  accept?: string
  /** Maximum size in bytes. */
  maxSize?: number
  /** Maximum number of files. */
  maxFiles?: number
}

export type FileRejection = {
  file: File
  reason: "type" | "size" | "count"
}

export type PartitionedFiles = {
  accepted: File[]
  rejected: FileRejection[]
}

/** Pure: does `file` match one `accept` token (".png", "image/*", "image/png")? */
export function matchesAccept(
  file: Pick<File, "name" | "type">,
  accept: string | undefined,
): boolean {
  if (!accept) return true
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return tokens.some((token) => {
    if (token.startsWith(".")) return name.endsWith(token)
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1))
    return type === token
  })
}

/** Pure: split files into accepted and rejected according to constraints. */
export function partitionFiles(
  files: readonly File[],
  { accept, maxSize, maxFiles }: FileConstraints,
): PartitionedFiles {
  const accepted: File[] = []
  const rejected: FileRejection[] = []
  for (const file of files) {
    if (!matchesAccept(file, accept)) {
      rejected.push({ file, reason: "type" })
    } else if (maxSize !== undefined && file.size > maxSize) {
      rejected.push({ file, reason: "size" })
    } else if (maxFiles !== undefined && accepted.length >= maxFiles) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}
