// Pure, DOM-free file validation. Accepts anything with name/size/type so it
// can be exercised without a browser and reused for any File-like source.

export type FileLike = {
  readonly name: string
  readonly size: number
  readonly type: string
}

export type RejectionReason = "type" | "size" | "count"

export type Rejection<F extends FileLike = FileLike> = {
  readonly file: F
  readonly reason: RejectionReason
}

export type ValidationOptions = {
  /** MIME patterns ("image/*", "application/pdf") or extensions (".csv"). Empty/undefined = any. */
  readonly accept?: readonly string[]
  /** Maximum size per file, in bytes. */
  readonly maxSize?: number
  /** Maximum number of files that may be held in total. */
  readonly maxFiles?: number
  /** Files already held by the consumer; counted against maxFiles. */
  readonly currentCount?: number
}

export type ValidationResult<F extends FileLike = FileLike> = {
  readonly accepted: F[]
  readonly rejected: Rejection<F>[]
}

export function matchesAccept(file: FileLike, accept: readonly string[] = []): boolean {
  const rules = accept.map((rule) => rule.trim().toLowerCase()).filter(Boolean)
  if (rules.length === 0) return true

  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()

  return rules.some((rule) => {
    if (rule.startsWith(".")) return name.endsWith(rule)
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1))
    return type === rule
  })
}

export function validateFiles<F extends FileLike>(
  files: readonly F[],
  options: ValidationOptions = {}
): ValidationResult<F> {
  const { accept, maxSize, maxFiles, currentCount = 0 } = options
  const slots = maxFiles === undefined ? Number.POSITIVE_INFINITY : Math.max(0, maxFiles - currentCount)

  const accepted: F[] = []
  const rejected: Rejection<F>[] = []

  for (const file of files) {
    if (!matchesAccept(file, accept)) {
      rejected.push({ file, reason: "type" })
    } else if (maxSize !== undefined && file.size > maxSize) {
      rejected.push({ file, reason: "size" })
    } else if (accepted.length >= slots) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }

  return { accepted, rejected }
}
