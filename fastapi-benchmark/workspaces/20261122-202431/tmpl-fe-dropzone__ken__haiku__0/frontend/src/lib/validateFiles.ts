// Pure file checks for the dropzone. Same accept syntax as <input accept>.

export interface ValidateOptions {
  accept?: string // ".pdf,image/*" — extensions or MIME types, comma separated
  multiple?: boolean // default false: one file at a time
  maxSize?: number // bytes
}

export interface ValidateResult {
  accepted: File[]
  errors: string[]
}

export function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0) return true

  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return tokens.some((t) => {
    if (t.startsWith(".")) return name.endsWith(t)
    if (t.endsWith("/*")) return type.startsWith(t.slice(0, -1))
    return type === t
  })
}

export function validateFiles(
  files: File[],
  { accept, multiple = false, maxSize }: ValidateOptions = {},
): ValidateResult {
  if (!multiple && files.length > 1) {
    return { accepted: [], errors: ["Only one file can be uploaded at a time."] }
  }

  const accepted: File[] = []
  const errors: string[] = []
  for (const file of files) {
    if (accept && !matchesAccept(file, accept)) {
      errors.push(`${file.name}: file type not allowed.`)
    } else if (maxSize !== undefined && file.size > maxSize) {
      errors.push(`${file.name}: larger than ${(maxSize / 1048576).toFixed(1)} MB.`)
    } else {
      accepted.push(file)
    }
  }
  return { accepted, errors }
}
