import * as React from "react"
import { Upload } from "lucide-react"

import { cn } from "@/lib/utils"
import {
  type FileConstraints,
  type Rejection,
  partitionFiles,
} from "@/lib/files"

interface DropzoneProps
  extends FileConstraints,
    Omit<
      React.ComponentProps<"div">,
      "onDrop" | "onChange" | "children" | "defaultValue"
    > {
  /** Called with files that passed the constraints. */
  onFiles: (files: File[]) => void
  /** Called with files that failed the constraints, if any. */
  onReject?: (rejections: Rejection<File>[]) => void
  disabled?: boolean
  children?: React.ReactNode
}

function Dropzone({
  onFiles,
  onReject,
  accept,
  maxSize,
  maxFiles,
  disabled = false,
  className,
  children,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)

  const handle = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    if (files.length === 0) return
    const { accepted, rejected } = partitionFiles(files, {
      accept,
      maxSize,
      maxFiles,
    })
    if (accepted.length > 0) onFiles(accepted)
    if (rejected.length > 0) onReject?.(rejected)
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="dropzone"
      data-dragging={dragging}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-8 text-center text-sm transition-colors outline-none",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
        "aria-disabled:pointer-events-none aria-disabled:opacity-50",
        className
      )}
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
      {...props}
    >
      <input
        ref={inputRef}
        type="file"
        hidden
        disabled={disabled}
        accept={accept}
        multiple={maxFiles !== 1}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = ""
        }}
      />
      {children ?? (
        <>
          <Upload className="size-6" />
          <p>Drag and drop files here, or click to browse</p>
        </>
      )}
    </div>
  )
}

export { Dropzone }
export type { DropzoneProps }
