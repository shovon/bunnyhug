// Pure file-acceptance rules for the Dropzone. No DOM or React here.

export type FileLike = { readonly name: string; readonly type: string; readonly size: number }

export type FileConstraints = {
  /** Same syntax as `<input accept>`: ".png, image/*, application/pdf" */
  readonly accept?: string
  /** Maximum size in bytes per file. */
  readonly maxSize?: number
  /** Maximum number of accepted files per drop/selection. */
  readonly maxFiles?: number
}

export type RejectionReason = "invalid-type" | "too-large" | "too-many"

export type Rejection<F> = { readonly file: F; readonly reason: RejectionReason }

export type Partition<F> = {
  readonly accepted: readonly F[]
  readonly rejected: readonly Rejection<F>[]
}

export function matchesAccept(file: FileLike, accept: string | undefined): boolean {
  const patterns = (accept ?? "")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length > 0)
  if (patterns.length === 0) return true

  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return patterns.some((p) => {
    if (p.startsWith(".")) return name.endsWith(p)
    if (p.endsWith("/*")) return type.startsWith(p.slice(0, -1))
    return type === p
  })
}

export function partitionFiles<F extends FileLike>(
  files: Iterable<F>,
  { accept, maxSize, maxFiles }: FileConstraints,
): Partition<F> {
  const accepted: F[] = []
  const rejected: Rejection<F>[] = []
  for (const file of files) {
    if (!matchesAccept(file, accept)) {
      rejected.push({ file, reason: "invalid-type" })
    } else if (maxSize !== undefined && file.size > maxSize) {
      rejected.push({ file, reason: "too-large" })
    } else if (maxFiles !== undefined && accepted.length >= maxFiles) {
      rejected.push({ file, reason: "too-many" })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}

export function describeRejection(reason: RejectionReason, c: FileConstraints): string {
  switch (reason) {
    case "invalid-type":
      return `File type not allowed${c.accept ? ` (allowed: ${c.accept})` : ""}`
    case "too-large":
      return `File exceeds ${formatBytes(c.maxSize ?? 0)}`
    case "too-many":
      return `At most ${c.maxFiles} file(s) allowed`
  }
}

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"] as const
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${i === 0 ? value : value.toFixed(1)} ${units[i]}`
}
