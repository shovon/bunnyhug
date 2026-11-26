import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"
import {
  type FileConstraints,
  type FileRejection,
  filterFiles,
} from "@/lib/filterFiles"

type DropzoneProps = FileConstraints & {
  /** Called with files that passed the constraints. */
  onFilesAccepted: (files: File[]) => void
  /** Called with files that failed the constraints. */
  onFilesRejected?: (rejections: FileRejection[]) => void
  multiple?: boolean
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

function Dropzone({
  onFilesAccepted,
  onFilesRejected,
  accept,
  maxSize,
  maxFiles,
  multiple = true,
  disabled = false,
  className,
  children,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = React.useState(false)

  const handleFiles = (list: FileList | null) => {
    if (disabled || !list || list.length === 0) return
    const files = Array.from(list)
    const { accepted, rejected } = filterFiles(files, {
      accept,
      maxSize,
      maxFiles: multiple ? maxFiles : 1,
    })
    if (accepted.length > 0) onFilesAccepted(accepted)
    if (rejected.length > 0) onFilesRejected?.(rejected)
  }

  const open = () => inputRef.current?.click()

  return (
    <div
      data-slot="dropzone"
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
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
        handleFiles(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-6 py-10 text-center text-sm transition-colors outline-none",
        "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        isDragging && "border-primary bg-accent/50",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = ""
        }}
      />
      {children ?? (
        <>
          <Upload className="size-6" />
          <p>
            <span className="text-foreground font-medium">
              Click to upload
            </span>{" "}
            or drag and drop
          </p>
        </>
      )}
    </div>
  )
}

export { Dropzone }
export type { DropzoneProps }
