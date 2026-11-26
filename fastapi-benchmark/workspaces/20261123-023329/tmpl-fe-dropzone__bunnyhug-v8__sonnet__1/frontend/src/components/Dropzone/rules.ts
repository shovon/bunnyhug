export interface FileConstraints {
  /** Comma-separated MIME types / extensions, like the `accept` attribute. Empty = any. */
  accept?: string
  maxBytes?: number
  multiple?: boolean
}

export interface RejectedFile {
  file: File
  reason: "type" | "size" | "extra"
}

export interface FileSelection {
  accepted: File[]
  rejected: RejectedFile[]
}

const matchesAccept = (file: File, accept: string): boolean => {
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return tokens.some((t) =>
    t.startsWith(".")
      ? name.endsWith(t)
      : t.endsWith("/*")
        ? type.startsWith(t.slice(0, -1))
        : type === t,
  )
}

/** The single rule for which dropped/picked files are allowed. */
export const selectFiles = (
  files: readonly File[],
  { accept = "", maxBytes = Number.POSITIVE_INFINITY, multiple = true }: FileConstraints,
): FileSelection => {
  const accepted: File[] = []
  const rejected: RejectedFile[] = []
  for (const file of files) {
    if (!matchesAccept(file, accept)) rejected.push({ file, reason: "type" })
    else if (file.size > maxBytes) rejected.push({ file, reason: "size" })
    else if (!multiple && accepted.length >= 1)
      rejected.push({ file, reason: "extra" })
    else accepted.push(file)
  }
  return { accepted, rejected }
}
