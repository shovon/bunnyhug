import { Upload } from "lucide-react"
import { type DragEvent, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { type FileConstraints, type FileSelection, selectFiles } from "./rules"

interface DropzoneProps extends FileConstraints {
  onSelect: (selection: FileSelection) => void
  disabled?: boolean
  className?: string
}

export const Dropzone = ({
  onSelect,
  disabled = false,
  className,
  ...constraints
}: DropzoneProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handle = (files: FileList | null) => {
    if (files && files.length > 0)
      onSelect(selectFiles(Array.from(files), constraints))
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    if (!disabled) handle(e.dataTransfer.files)
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-testid="dropzone"
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault()
          inputRef.current?.click()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground transition-colors",
        dragging && "border-primary bg-accent",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <Upload className="size-6" />
      <span>Drag and drop {constraints.multiple === false ? "a file" : "files"} here, or click to browse</span>
      <input
        ref={inputRef}
        type="file"
        hidden
        disabled={disabled}
        accept={constraints.accept}
        multiple={constraints.multiple ?? true}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = ""
        }}
      />
    </div>
  )
}
