export type FileLike = { name: string; size: number; type: string }

export type FileRejection<F extends FileLike = File> = {
  file: F
  reason: "type" | "size"
}

export type FileConstraints = {
  /** Comma-separated tokens as in the `accept` attribute: ".png", "image/*", "image/png". */
  accept?: string
  maxSize?: number
}

function matchesAccept(file: FileLike, accept: string): boolean {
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

export function partitionFiles<F extends FileLike>(
  files: readonly F[],
  { accept, maxSize }: FileConstraints,
): { accepted: F[]; rejected: FileRejection<F>[] } {
  const accepted: F[] = []
  const rejected: FileRejection<F>[] = []
  for (const file of files) {
    if (accept && !matchesAccept(file, accept)) {
      rejected.push({ file, reason: "type" })
    } else if (maxSize !== undefined && file.size > maxSize) {
      rejected.push({ file, reason: "size" })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}
