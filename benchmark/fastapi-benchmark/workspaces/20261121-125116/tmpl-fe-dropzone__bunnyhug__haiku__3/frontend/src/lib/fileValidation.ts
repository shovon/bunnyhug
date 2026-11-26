// Pure file-validation domain logic. No DOM or React dependencies.

export type FileRejectionReason =
  | "file-invalid-type"
  | "file-too-large"
  | "too-many-files"

export interface FileRejection {
  file: File
  reason: FileRejectionReason
}

export interface FileValidationRules {
  /** Accepted MIME patterns ("image/*", "application/pdf") or extensions (".csv"). Omit to accept all. */
  accept?: string[]
  /** Maximum size of a single file, in bytes. */
  maxSize?: number
  /** Maximum number of files accepted from one batch. */
  maxFiles?: number
}

export interface FileValidationResult {
  accepted: File[]
  rejected: FileRejection[]
}

export function matchesAccept(file: File, accept: string[]): boolean {
  const name = file.name.toLowerCase()
  const mime = file.type.toLowerCase()

  return accept.some((token) => {
    const pattern = token.trim().toLowerCase()
    if (pattern.length === 0) return false
    if (pattern.startsWith(".")) return name.endsWith(pattern)
    if (pattern.endsWith("/*")) return mime.startsWith(pattern.slice(0, -1))
    return mime === pattern
  })
}

export function validateFile(
  file: File,
  rules: Pick<FileValidationRules, "accept" | "maxSize">
): FileRejectionReason | null {
  if (rules.accept && rules.accept.length > 0 && !matchesAccept(file, rules.accept)) {
    return "file-invalid-type"
  }
  if (rules.maxSize !== undefined && file.size > rules.maxSize) {
    return "file-too-large"
  }
  return null
}

export function validateFiles(
  files: readonly File[],
  rules: FileValidationRules
): FileValidationResult {
  const accepted: File[] = []
  const rejected: FileRejection[] = []

  files.forEach((file, index) => {
    if (rules.maxFiles !== undefined && index >= rules.maxFiles) {
      rejected.push({ file, reason: "too-many-files" })
      return
    }
    const reason = validateFile(file, rules)
    if (reason) {
      rejected.push({ file, reason })
    } else {
      accepted.push(file)
    }
  })

  return { accepted, rejected }
}

export function describeRejection(reason: FileRejectionReason, rules: FileValidationRules): string {
  switch (reason) {
    case "file-invalid-type":
      return rules.accept?.length
        ? `Allowed file types: ${rules.accept.join(", ")}`
        : "This file type is not allowed."
    case "file-too-large":
      return rules.maxSize !== undefined
        ? `Files must be ${formatBytes(rules.maxSize)} or smaller.`
        : "This file is too large."
    case "too-many-files":
      return rules.maxFiles !== undefined
        ? `You can upload at most ${rules.maxFiles} file${rules.maxFiles === 1 ? "" : "s"} at once.`
        : "Too many files."
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${Number.isInteger(value) ? value : value.toFixed(1)} ${units[unit]}`
}
