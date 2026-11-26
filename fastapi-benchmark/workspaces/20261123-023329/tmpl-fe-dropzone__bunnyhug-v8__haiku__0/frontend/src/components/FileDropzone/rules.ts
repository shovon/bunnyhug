// Pure rules for the FileDropzone slice. No React, no DOM I/O.
// This is the single place that decides whether a file is accepted.

export type DropzoneLimits = {
  /** Accept patterns: ".pdf", "image/*", or an exact MIME type like "text/csv". Empty/undefined = any. */
  accept?: readonly string[]
  /** Maximum number of files the zone holds, counting files already present. */
  maxFiles?: number
  /** Maximum size of a single file in bytes. */
  maxSizeBytes?: number
}

export type RejectionReason = "type" | "size" | "count"

export type Rejection = {
  file: File
  reason: RejectionReason
}

export type Partition = {
  accepted: File[]
  rejected: Rejection[]
}

/** Minimal file shape the rules need; a real `File` satisfies it. */
export type FileLike = Pick<File, "name" | "type" | "size">

export function matchesAccept(file: FileLike, accept: readonly string[] | undefined): boolean {
  if (!accept || accept.length === 0) return true
  const name = file.name.toLowerCase()
  const mime = file.type.toLowerCase()
  return accept.some((pattern) => {
    const p = pattern.trim().toLowerCase()
    if (p.startsWith(".")) return name.endsWith(p)
    if (p.endsWith("/*")) return mime.startsWith(p.slice(0, -1))
    return mime === p
  })
}

/**
 * Splits incoming files into accepted and rejected, given how many files
 * the zone already holds. Files are considered in order; a file is rejected
 * for type or size before the count limit is checked.
 */
export function partitionFiles(
  incoming: readonly File[],
  alreadyHeld: number,
  limits: DropzoneLimits
): Partition {
  const accepted: File[] = []
  const rejected: Rejection[] = []
  let held = alreadyHeld

  for (const file of incoming) {
    if (!matchesAccept(file, limits.accept)) {
      rejected.push({ file, reason: "type" })
    } else if (limits.maxSizeBytes !== undefined && file.size > limits.maxSizeBytes) {
      rejected.push({ file, reason: "size" })
    } else if (limits.maxFiles !== undefined && held >= limits.maxFiles) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
      held += 1
    }
  }

  return { accepted, rejected }
}
