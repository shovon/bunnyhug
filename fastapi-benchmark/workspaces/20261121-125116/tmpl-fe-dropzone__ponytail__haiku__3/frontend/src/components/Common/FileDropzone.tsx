import { UploadCloud } from "lucide-react"
import { type KeyboardEvent, type DragEvent, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { validateFiles } from "@/lib/fileValidation"

interface FileDropzoneProps {
  onFiles: (files: File[]) => void
  accept?: string
  maxSize?: number
  multiple?: boolean
  disabled?: boolean
  className?: string
}

export function FileDropzone({
  onFiles,
  accept,
  maxSize,
  multiple = false,
  disabled = false,
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  const handleFiles = (list: FileList | null) => {
    if (disabled || !list || list.length === 0) return
    const result = validateFiles(Array.from(list), { accept, maxSize, multiple })
    setErrors(result.errors)
    if (result.valid.length) onFiles(result.valid)
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openPicker()
    }
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (!disabled) setIsDragging(true)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        data-dragging={isDragging}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm text-muted-foreground transition-colors outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragging ? "border-primary bg-accent" : "border-input hover:bg-accent/50",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <UploadCloud className="size-8" aria-hidden="true" />
        <p>
          <span className="font-medium text-foreground">Click to upload</span> or drag and drop
        </p>
        {accept && <p className="text-xs">Accepted: {accept}</p>}
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files)
            // Reset so picking the same file again still fires onChange.
            e.target.value = ""
          }}
        />
      </div>
      {errors.length > 0 && (
        <ul role="alert" className="text-sm text-destructive">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
