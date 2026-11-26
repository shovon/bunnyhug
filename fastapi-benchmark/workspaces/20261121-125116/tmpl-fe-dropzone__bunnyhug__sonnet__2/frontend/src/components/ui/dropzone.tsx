import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"
import {
  type FileConstraints,
  type FileRejection,
  partitionFiles,
} from "@/lib/files"

type DropzoneProps = FileConstraints &
  Omit<React.ComponentProps<"div">, "onDrop" | "children"> & {
    onFilesAccepted: (files: File[]) => void
    onFilesRejected?: (rejections: FileRejection[]) => void
    multiple?: boolean
    disabled?: boolean
    children?: React.ReactNode
  }

function Dropzone({
  accept,
  maxSize,
  multiple = false,
  disabled = false,
  onFilesAccepted,
  onFilesRejected,
  className,
  children,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)

  const handle = (list: FileList | null) => {
    if (disabled || !list || list.length === 0) return
    const files = multiple ? Array.from(list) : Array.from(list).slice(0, 1)
    const { accepted, rejected } = partitionFiles(files, { accept, maxSize })
    if (accepted.length > 0) onFilesAccepted(accepted)
    if (rejected.length > 0) onFilesRejected?.(rejected)
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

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
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        handle(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-8 text-center text-sm transition-colors outline-none",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        dragging && "border-primary bg-accent",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className,
      )}
      {...props}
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
          handle(e.target.files)
          e.target.value = ""
        }}
      />
      {children ?? (
        <>
          <Upload className="size-6" />
          <p>Drag and drop {multiple ? "files" : "a file"} here, or click to browse</p>
        </>
      )}
    </div>
  )
}

export { Dropzone }
