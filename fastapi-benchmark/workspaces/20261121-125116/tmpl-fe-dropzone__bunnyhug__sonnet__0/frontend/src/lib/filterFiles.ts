export type FileRejectionReason = "type" | "size" | "count"

export type FileRejection = { file: File; reason: FileRejectionReason }

export type FileConstraints = {
  /** Same syntax as the HTML `accept` attribute, e.g. "image/*,.pdf" */
  accept?: string
  /** Maximum size per file, in bytes */
  maxSize?: number
  /** Maximum number of files accepted in one batch */
  maxFiles?: number
}

type Described = { name: string; type: string; size: number }

const matchesToken = (file: Described, rawToken: string): boolean => {
  const token = rawToken.trim().toLowerCase()
  if (token === "") return false
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  if (token.startsWith(".")) return name.endsWith(token)
  if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1))
  return type === token
}

export const matchesAccept = (file: Described, accept?: string): boolean => {
  if (!accept || accept.trim() === "") return true
  return accept.split(",").some((token) => matchesToken(file, token))
}

/** Pure: splits files into accepted and rejected according to constraints. */
export function filterFiles<F extends Described>(
  files: readonly F[],
  { accept, maxSize, maxFiles }: FileConstraints,
): { accepted: F[]; rejected: { file: F; reason: FileRejectionReason }[] } {
  const accepted: F[] = []
  const rejected: { file: F; reason: FileRejectionReason }[] = []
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
