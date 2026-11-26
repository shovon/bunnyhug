import { UploadCloud, X } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "onDrop"> {
  /** Called with the accepted files whenever the selection changes. */
  onFilesChange?: (files: File[]) => void
  /** Called with a message for each rejected file. */
  onReject?: (errors: string[]) => void
  /** Accepted types, same format as the input `accept` attribute. */
  accept?: string
  multiple?: boolean
  /** Max size per file in bytes. */
  maxSize?: number
  disabled?: boolean
}

function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  return accept
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith(".")) return file.name.toLowerCase().endsWith(rule)
      if (rule.endsWith("/*")) return file.type.startsWith(rule.slice(0, -1))
      return file.type.toLowerCase() === rule
    })
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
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
  const [isDragging, setIsDragging] = React.useState(false)
  const [files, setFiles] = React.useState<File[]>([])
  const dragDepth = React.useRef(0)

  const update = (next: File[]) => {
    setFiles(next)
    onFilesChange?.(next)
  }

  const addFiles = (incoming: File[]) => {
    const errors: string[] = []
    const accepted: File[] = []
    for (const file of incoming) {
      if (!matchesAccept(file, accept)) {
        errors.push(`${file.name}: file type not allowed`)
      } else if (maxSize !== undefined && file.size > maxSize) {
        errors.push(`${file.name}: exceeds ${formatSize(maxSize)}`)
      } else {
        accepted.push(file)
      }
    }
    if (errors.length) onReject?.(errors)
    if (!accepted.length) return
    update(multiple ? [...files, ...accepted] : [accepted[0]])
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    addFiles(Array.from(e.dataTransfer.files))
  }

  return (
    <div className="space-y-2">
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
        onDragEnter={(e) => {
          e.preventDefault()
          dragDepth.current += 1
          if (!disabled) setIsDragging(true)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          e.preventDefault()
          dragDepth.current -= 1
          if (dragDepth.current <= 0) setIsDragging(false)
        }}
        onDrop={handleDrop}
        className={cn(
          "border-input text-muted-foreground flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center text-sm transition-colors outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
          "aria-disabled:pointer-events-none aria-disabled:opacity-50",
          className
        )}
        {...props}
      >
        <UploadCloud className="size-8" />
        <p>
          <span className="text-foreground font-medium">Click to upload</span>{" "}
          or drag and drop
        </p>
        {maxSize !== undefined && (
          <p className="text-xs">Max size {formatSize(maxSize)}</p>
        )}
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []))
            e.target.value = ""
          }}
        />
      </div>

      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((file, i) => (
            <li
              key={`${file.name}-${file.size}-${i}`}
              className="flex items-center justify-between rounded-md border px-3 py-1.5 text-sm"
            >
              <span className="truncate">
                {file.name}{" "}
                <span className="text-muted-foreground text-xs">
                  {formatSize(file.size)}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                className="text-muted-foreground hover:text-foreground ml-2"
                onClick={() => update(files.filter((_, j) => j !== i))}
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { Dropzone }
export type { DropzoneProps }
