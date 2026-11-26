import { Upload } from "lucide-react"
import { type ChangeEvent, type DragEvent, type KeyboardEvent, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { type ValidateOptions, validateFiles } from "@/lib/validateFiles"

export interface FileDropzoneProps extends ValidateOptions {
  onFiles: (files: File[]) => void
  disabled?: boolean
  label?: string
  className?: string
}

export function FileDropzone({
  onFiles,
  accept,
  multiple = false,
  maxSize,
  disabled = false,
  label = "Drop files here, or click to browse",
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; count them to know when the cursor really leaves.
  const dragDepth = useRef(0)
  const [isDragging, setIsDragging] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) return
    // Copy out of the FileList now: resetting the input later may empty it.
    const result = validateFiles(Array.from(list), { accept, multiple, maxSize })
    setErrors(result.errors)
    if (result.accepted.length > 0) onFiles(result.accepted)
  }

  // Always preventDefault, or the browser navigates to the dropped file.
  function onDragEnter(e: DragEvent) {
    e.preventDefault()
    if (disabled) return
    dragDepth.current += 1
    setIsDragging(true)
  }

  function onDragOver(e: DragEvent) {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  function onDragLeave(e: DragEvent) {
    e.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    handleFiles(e.dataTransfer.files)
  }

  function openPicker() {
    if (!disabled) inputRef.current?.click()
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openPicker()
    }
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    handleFiles(e.target.files)
    // Clear so picking the same file again still fires onChange.
    e.target.value = ""
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-dragging={isDragging}
        onClick={openPicker}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
          isDragging ? "border-primary bg-accent" : "border-input",
          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-accent/50",
        )}
      >
        <Upload className="size-8 text-muted-foreground" aria-hidden="true" />
        <p>{label}</p>
      </div>
      {/* Outside the role=button div so programmatic clicks don't bubble back into openPicker. */}
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={onInputChange}
        tabIndex={-1}
      />
      {errors.length > 0 && (
        <ul role="alert" className="text-destructive text-sm">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
