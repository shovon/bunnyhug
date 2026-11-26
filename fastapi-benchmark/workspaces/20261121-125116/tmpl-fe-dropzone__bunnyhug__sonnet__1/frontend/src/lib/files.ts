export interface FileConstraints {
  /** Comma-separated tokens as in the HTML `accept` attribute (".png", "image/*", "image/png"). */
  accept?: string
  /** Maximum size in bytes, per file. */
  maxSize?: number
  /** Maximum number of files. */
  maxFiles?: number
}

export type RejectionReason = "type" | "size" | "count"

export interface Rejection<F> {
  file: F
  reason: RejectionReason
}

/** The minimal shape needed to judge a file; `File` satisfies it. */
export interface FileLike {
  name: string
  type: string
  size: number
}

export function matchesAccept(file: FileLike, accept?: string): boolean {
  const tokens = (accept ?? "")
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

/** Partition candidate files into accepted and rejected, in input order. */
export function partitionFiles<F extends FileLike>(
  files: readonly F[],
  constraints: FileConstraints,
): { accepted: F[]; rejected: Rejection<F>[] } {
  const accepted: F[] = []
  const rejected: Rejection<F>[] = []
  for (const file of files) {
    if (!matchesAccept(file, constraints.accept)) {
      rejected.push({ file, reason: "type" })
    } else if (
      constraints.maxSize !== undefined &&
      file.size > constraints.maxSize
    ) {
      rejected.push({ file, reason: "size" })
    } else if (
      constraints.maxFiles !== undefined &&
      accepted.length >= constraints.maxFiles
    ) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}
