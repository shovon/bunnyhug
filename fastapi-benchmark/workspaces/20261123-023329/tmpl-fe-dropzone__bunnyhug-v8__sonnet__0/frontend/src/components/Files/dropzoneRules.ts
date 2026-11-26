export type DropzoneConstraints = {
  /** Comma-separated tokens like the `accept` attribute: ".pdf", "image/*", "text/csv". */
  accept?: string
  maxSizeBytes?: number
  multiple: boolean
}

export type RejectedFile = {
  file: File
  reason: "type" | "size"
}

export type FileSelection = {
  accepted: File[]
  rejected: RejectedFile[]
}

function matchesAccept(file: File, accept: string | undefined): boolean {
  const tokens = (accept ?? "")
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
export function selectFiles(
  files: readonly File[],
  { accept, maxSizeBytes, multiple }: DropzoneConstraints,
): FileSelection {
  const accepted: File[] = []
  const rejected: RejectedFile[] = []
  for (const file of files) {
    if (!matchesAccept(file, accept)) rejected.push({ file, reason: "type" })
    else if (maxSizeBytes !== undefined && file.size > maxSizeBytes)
      rejected.push({ file, reason: "size" })
    else accepted.push(file)
  }
  return multiple
    ? { accepted, rejected }
    : {
        accepted: accepted.slice(0, 1),
        rejected: [
          ...rejected,
          ...accepted.slice(1).map((file) => ({ file, reason: "type" as const })),
        ],
      }
}
