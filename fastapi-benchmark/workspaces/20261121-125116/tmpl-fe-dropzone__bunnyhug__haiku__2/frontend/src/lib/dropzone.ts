// Pure file-validation rules for the Dropzone component. No DOM or React here.

export type RejectionReason = "type" | "size" | "count"

export interface FileRejection {
  file: File
  reason: RejectionReason
}

export interface ValidationOptions {
  /** Comma-separated list of extensions (".pdf"), MIME types ("application/pdf"), or wildcards ("image/*"). */
  accept?: string
  /** Maximum size per file, in bytes. */
  maxSize?: number
  /** Maximum number of accepted files per call. Ignored (treated as 1) when `multiple` is false. */
  maxFiles?: number
  /** Defaults to true. */
  multiple?: boolean
}

export interface ValidationResult {
  accepted: File[]
  rejected: FileRejection[]
}

type AcceptRule = (file: File) => boolean

export function parseAccept(accept: string | undefined): AcceptRule[] {
  const tokens = (accept ?? "")
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token.length > 0)

  return tokens.map((token): AcceptRule => {
    if (token.startsWith(".")) {
      return (file) => file.name.toLowerCase().endsWith(token)
    }
    if (token.endsWith("/*")) {
      const prefix = token.slice(0, -1) // keep the "/"
      return (file) => file.type.toLowerCase().startsWith(prefix)
    }
    return (file) => file.type.toLowerCase() === token
  })
}

export function matchesAccept(file: File, accept: string | undefined): boolean {
  const rules = parseAccept(accept)
  if (rules.length === 0) return true
  return rules.some((rule) => rule(file))
}

export function exceedsMaxSize(file: File, maxSize: number | undefined): boolean {
  return maxSize !== undefined && file.size > maxSize
}

/**
 * Splits files into accepted and rejected, preserving input order.
 * Checks run in this order per file: type, size, count.
 */
export function validateFiles(files: readonly File[], options: ValidationOptions = {}): ValidationResult {
  const multiple = options.multiple ?? true
  const limit = multiple ? (options.maxFiles ?? Number.POSITIVE_INFINITY) : 1

  const accepted: File[] = []
  const rejected: FileRejection[] = []

  for (const file of files) {
    if (!matchesAccept(file, options.accept)) {
      rejected.push({ file, reason: "type" })
    } else if (exceedsMaxSize(file, options.maxSize)) {
      rejected.push({ file, reason: "size" })
    } else if (accepted.length >= limit) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }

  return { accepted, rejected }
}
