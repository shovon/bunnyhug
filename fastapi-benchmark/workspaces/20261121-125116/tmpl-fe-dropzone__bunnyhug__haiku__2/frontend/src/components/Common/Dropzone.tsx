import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"
import { type ValidationOptions, type ValidationResult, validateFiles } from "@/lib/dropzone"

export interface DropzoneProps
  extends ValidationOptions,
    Omit<React.ComponentProps<"div">, "onDrop" | "children"> {
  /** Called once per user action (drop or picker selection) with the validated files. */
  onFiles: (result: ValidationResult) => void
  disabled?: boolean
  /** Optional custom content; replaces the default prompt. */
  children?: React.ReactNode
  /** Forwarded to the hidden file input (useful for form labels/tests). */
  inputId?: string
  inputName?: string
}

function Dropzone({
  accept,
  multiple = true,
  maxSize,
  maxFiles,
  disabled = false,
  onFiles,
  children,
  inputId,
  inputName,
  className,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; a depth counter avoids flicker.
  const dragDepth = React.useRef(0)
  const [isDragActive, setIsDragActive] = React.useState(false)

  const handleFiles = (files: FileList | null | undefined) => {
    if (!files || files.length === 0) return
    onFiles(validateFiles(Array.from(files), { accept, maxSize, maxFiles, multiple }))
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    dragDepth.current += 1
    setIsDragActive(true)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return
    // Required so the browser allows the drop.
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragActive(false)
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    dragDepth.current = 0
    setIsDragActive(false)
    handleFiles(event.dataTransfer.files)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openPicker()
    }
  }

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(event.target.files)
    // Reset so selecting the same file again still fires onChange.
    event.target.value = ""
  }

  return (
    <div
      {...props}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      data-slot="dropzone"
      data-active={isDragActive || undefined}
      data-disabled={disabled || undefined}
      onClick={openPicker}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center text-sm transition-colors outline-none",
        "border-input hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[active]:border-primary data-[active]:bg-accent/50",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        className
      )}
    >
      <input
        ref={inputRef}
        id={inputId}
        name={inputName}
        type="file"
        className="sr-only"
        tabIndex={-1}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        // Stop clicks on the input bubbling to the wrapper and re-opening the picker.
        onClick={(event) => event.stopPropagation()}
      />
      {children ?? (
        <>
          <Upload className="text-muted-foreground size-6" aria-hidden="true" />
          <p className="font-medium">
            {isDragActive ? "Drop files here" : "Drag files here, or click to browse"}
          </p>
        </>
      )}
    </div>
  )
}

export { Dropzone }
