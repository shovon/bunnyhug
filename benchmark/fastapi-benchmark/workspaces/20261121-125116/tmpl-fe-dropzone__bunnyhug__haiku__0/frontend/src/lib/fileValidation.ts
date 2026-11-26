// Pure file-selection rules. No DOM or I/O here so it can be tested directly.

export interface FileRules {
  /** MIME patterns ("image/png", "image/*") or extensions (".pdf"). Empty/undefined = anything. */
  accept?: readonly string[]
  /** Maximum size per file, in bytes. */
  maxSize?: number
  /** Maximum number of files that may be accepted in total. */
  maxFiles?: number
}

export type RejectReason = "type" | "size" | "count"

export interface Rejection {
  file: File
  reason: RejectReason
}

export interface ValidationResult {
  accepted: File[]
  rejected: Rejection[]
}

export function matchesAccept(file: File, accept: readonly string[] = []): boolean {
  if (accept.length === 0) return true

  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()

  return accept.some((rule) => {
    const pattern = rule.trim().toLowerCase()
    if (pattern.startsWith(".")) return name.endsWith(pattern)
    if (pattern.endsWith("/*")) return type.startsWith(pattern.slice(0, -1))
    return type === pattern
  })
}

/**
 * Splits files into accepted and rejected groups. Checks run in order:
 * type, then size, then count. `existingCount` is how many files the caller
 * already holds, so `maxFiles` applies to the running total.
 */
export function validateFiles(
  files: readonly File[],
  rules: FileRules,
  existingCount = 0,
): ValidationResult {
  const remaining =
    rules.maxFiles === undefined ? Number.POSITIVE_INFINITY : Math.max(0, rules.maxFiles - existingCount)

  const accepted: File[] = []
  const rejected: Rejection[] = []

  for (const file of files) {
    if (!matchesAccept(file, rules.accept)) {
      rejected.push({ file, reason: "type" })
    } else if (rules.maxSize !== undefined && file.size > rules.maxSize) {
      rejected.push({ file, reason: "size" })
    } else if (accepted.length >= remaining) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }

  return { accepted, rejected }
}

/** Value for an <input accept="..."> attribute. */
export function toAcceptAttribute(accept: readonly string[] = []): string | undefined {
  return accept.length > 0 ? accept.join(",") : undefined
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}
