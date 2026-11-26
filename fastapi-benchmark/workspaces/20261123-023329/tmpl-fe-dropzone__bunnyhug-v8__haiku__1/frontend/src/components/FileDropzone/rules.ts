// Domain rules for the file dropzone. Pure: no DOM events, no React.

export type DropzoneOptions = {
  /** Accepted types: "image/*", "application/pdf", or extensions like ".csv". Omit to accept all. */
  accept?: readonly string[]
  /** Maximum size of a single file, in bytes. Omit for no limit. */
  maxSizeBytes?: number
  /** Maximum number of files accepted from one selection. Omit for no limit. */
  maxFiles?: number
}

export type RejectReason = "type" | "size" | "count"

export type Rejection = {
  file: File
  reason: RejectReason
}

export type ValidationResult = {
  accepted: File[]
  rejected: Rejection[]
}

export function matchesAccept(file: Pick<File, "name" | "type">, accept: readonly string[]): boolean {
  if (accept.length === 0) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.some((rule) => {
    const pattern = rule.toLowerCase()
    if (pattern.startsWith(".")) return name.endsWith(pattern)
    if (pattern.endsWith("/*")) return type.startsWith(pattern.slice(0, -1))
    return type === pattern
  })
}

/**
 * Splits a selection into accepted and rejected files.
 * Order: type, then size, then count. A file rejected for type or size does not
 * use up a count slot.
 */
export function validateFiles(files: readonly File[], options: DropzoneOptions): ValidationResult {
  const accept = options.accept ?? []
  const accepted: File[] = []
  const rejected: Rejection[] = []

  for (const file of files) {
    if (!matchesAccept(file, accept)) {
      rejected.push({ file, reason: "type" })
    } else if (options.maxSizeBytes !== undefined && file.size > options.maxSizeBytes) {
      rejected.push({ file, reason: "size" })
    } else if (options.maxFiles !== undefined && accepted.length >= options.maxFiles) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }

  return { accepted, rejected }
}
