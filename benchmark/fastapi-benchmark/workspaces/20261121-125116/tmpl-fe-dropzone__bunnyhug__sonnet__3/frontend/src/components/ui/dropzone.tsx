import { Upload } from "lucide-react"
import * as React from "react"

import {
  type FileConstraints,
  type FileRejection,
  partitionFiles,
} from "@/lib/files"
import { cn } from "@/lib/utils"

type DropzoneProps = FileConstraints & {
  /** Called with the files that satisfy the constraints. */
  onFiles: (files: File[]) => void
  /** Called with files that were refused, if any. */
  onReject?: (rejections: FileRejection[]) => void
  multiple?: boolean
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

function Dropzone({
  onFiles,
  onReject,
  accept,
  maxSize,
  maxFiles,
  multiple = false,
  disabled = false,
  className,
  children,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)

  const handle = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const { accepted, rejected } = partitionFiles(Array.from(list), {
      accept,
      maxSize,
      maxFiles: multiple ? maxFiles : 1,
    })
    if (accepted.length > 0) onFiles(accepted)
    if (rejected.length > 0) onReject?.(rejected)
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: drop target wrapping a hidden input
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="dropzone"
      data-dragging={dragging}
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
        if (!disabled) handle(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-8 text-center text-sm transition-colors outline-none",
        "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
        "aria-disabled:pointer-events-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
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
export type { DropzoneProps }
