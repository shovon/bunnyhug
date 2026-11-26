export interface FileValidationOptions {
  // Same syntax as the <input accept> attribute: ".pdf", "image/*", "text/plain".
  accept?: string
  maxSize?: number // bytes
  multiple?: boolean
}

export interface FileValidationResult {
  valid: File[]
  errors: string[]
}

function matchesAccept(file: File, token: string): boolean {
  const t = token.trim().toLowerCase()
  if (!t) return true
  if (t.startsWith(".")) return file.name.toLowerCase().endsWith(t)
  if (t.endsWith("/*")) return file.type.toLowerCase().startsWith(t.slice(0, -1))
  return file.type.toLowerCase() === t
}

export function validateFiles(
  files: File[],
  { accept, maxSize, multiple = false }: FileValidationOptions = {},
): FileValidationResult {
  const errors: string[] = []
  const tokens = accept ? accept.split(",") : []
  let candidates = files

  if (!multiple && candidates.length > 1) {
    errors.push("Only one file can be uploaded at a time.")
    candidates = candidates.slice(0, 1)
  }

  const valid = candidates.filter((file) => {
    if (tokens.length && !tokens.some((t) => matchesAccept(file, t))) {
      errors.push(`${file.name}: file type not allowed.`)
      return false
    }
    if (maxSize !== undefined && file.size > maxSize) {
      errors.push(`${file.name}: file is larger than ${Math.round(maxSize / 1024 / 1024)} MB.`)
      return false
    }
    return true
  })

  return { valid, errors }
}
