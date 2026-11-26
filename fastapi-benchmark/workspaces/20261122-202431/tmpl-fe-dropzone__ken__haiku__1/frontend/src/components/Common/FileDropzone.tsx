import * as React from "react"
import { Upload } from "lucide-react"

import { cn } from "@/lib/utils"
import { type DropzoneOptions, type Rejection, selectFiles } from "@/lib/dropzone"

type FileDropzoneProps = DropzoneOptions & {
  onFiles: (files: File[]) => void
  disabled?: boolean
  className?: string
}

function FileDropzone({ onFiles, disabled = false, className, ...options }: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // Counts nested dragenter/dragleave pairs so child elements don't flicker the state.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)
  const [rejections, setRejections] = React.useState<Rejection[]>([])

  function handleFiles(files: File[]) {
    const { accepted, rejected } = selectFiles(files, options)
    setRejections(rejected)
    if (accepted.length > 0) onFiles(accepted)
  }

  function openPicker() {
    if (!disabled) inputRef.current?.click()
  }

  function onDragEnter(e: React.DragEvent) {
    e.preventDefault()
    dragDepth.current += 1
    if (!disabled) setIsDragging(true)
  }

  function onDragLeave(e: React.DragEvent) {
    e.preventDefault()
    dragDepth.current -= 1
    if (dragDepth.current === 0) setIsDragging(false)
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault()
    e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (!disabled) handleFiles(Array.from(e.dataTransfer.files))
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openPicker()
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-slot="file-dropzone"
        data-dragging={isDragging}
        onClick={openPicker}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-md border border-dashed px-6 py-8 text-center text-sm outline-none transition-colors",
          "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragging ? "border-primary bg-accent/50" : "border-input hover:bg-accent/30",
          disabled && "pointer-events-none cursor-not-allowed opacity-50",
          className
        )}
      >
        <Upload className="size-8 text-muted-foreground" aria-hidden="true" />
        <p>{isDragging ? "Drop files to upload" : "Drag files here or click to browse"}</p>
        {options.accept && options.accept.length > 0 && (
          <p className="text-xs text-muted-foreground">{options.accept.join(", ")}</p>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        accept={options.accept?.join(",")}
        multiple={options.multiple !== false}
        disabled={disabled}
        onChange={(e) => {
          handleFiles(Array.from(e.target.files ?? []))
          // Reset so picking the same file again still fires onChange.
          e.target.value = ""
        }}
      />
      {rejections.length > 0 && (
        <ul role="alert" className="text-sm text-destructive">
          {rejections.map((r, i) => (
            <li key={`${r.name}-${i}`}>
              {r.name}: {r.reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { FileDropzone }
