import * as React from "react"
import { UploadCloud, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "onDrop"> {
  /** Called with the accepted files whenever the selection changes. */
  onFilesChange?: (files: File[]) => void
  /** Called with a message for each rejected file. */
  onReject?: (errors: string[]) => void
  /** Accepted types, same syntax as the input `accept` attribute. */
  accept?: string
  multiple?: boolean
  /** Max size per file, in bytes. */
  maxSize?: number
  disabled?: boolean
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith(".")) return name.endsWith(rule)
      if (rule.endsWith("/*")) return file.type.startsWith(rule.slice(0, -1))
      return file.type === rule
    })
}

function Dropzone({
  onFilesChange,
  onReject,
  accept,
  multiple = false,
  maxSize,
  disabled = false,
  className,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [files, setFiles] = React.useState<File[]>([])
  const [isDragging, setIsDragging] = React.useState(false)
  const [errors, setErrors] = React.useState<string[]>([])

  const update = (next: File[]) => {
    setFiles(next)
    onFilesChange?.(next)
  }

  const addFiles = (incoming: File[]) => {
    const accepted: File[] = []
    const rejected: string[] = []
    for (const file of incoming) {
      if (!matchesAccept(file, accept)) {
        rejected.push(`${file.name}: file type not allowed`)
      } else if (maxSize !== undefined && file.size > maxSize) {
        rejected.push(`${file.name}: exceeds ${formatSize(maxSize)}`)
      } else {
        accepted.push(file)
      }
    }
    setErrors(rejected)
    if (rejected.length) onReject?.(rejected)
    if (!accepted.length) return
    update(multiple ? [...files, ...accepted] : accepted.slice(0, 1))
  }

  const removeFile = (index: number) => {
    update(files.filter((_, i) => i !== index))
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div className={cn("flex flex-col gap-3", className)} {...props}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-slot="dropzone"
        data-dragging={isDragging}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            open()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setIsDragging(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsDragging(false)
          }
        }}
        onDrop={(e) => {
          e.preventDefault()
          setIsDragging(false)
          if (disabled) return
          addFiles(Array.from(e.dataTransfer.files))
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input px-6 py-10 text-center transition-colors outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
          disabled && "pointer-events-none cursor-not-allowed opacity-50"
        )}
      >
        <UploadCloud className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium">
          Drag and drop {multiple ? "files" : "a file"} here, or click to browse
        </p>
        {(accept || maxSize !== undefined) && (
          <p className="text-xs text-muted-foreground">
            {accept}
            {accept && maxSize !== undefined && " · "}
            {maxSize !== undefined && `up to ${formatSize(maxSize)}`}
          </p>
        )}
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          data-testid="dropzone-input"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []))
            e.target.value = ""
          }}
        />
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="text-sm text-destructive">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <ul className="flex flex-col gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.lastModified}-${index}`}
              className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
            >
              <span className="truncate">{file.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatSize(file.size)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${file.name}`}
                onClick={() => removeFile(index)}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { Dropzone }
export type { DropzoneProps }
