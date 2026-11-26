import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onDrop" | "onError"> {
  /** Called with the files that passed `accept`, `multiple` and `maxSize`. */
  onFiles: (files: File[]) => void
  /** Called with a message for each rejected file. */
  onReject?: (message: string) => void
  /** Same syntax as <input accept>: ".png,image/*,application/pdf". */
  accept?: string
  multiple?: boolean
  /** Bytes. */
  maxSize?: number
  disabled?: boolean
}

// Drops bypass <input accept>, so check it ourselves.
function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .some((t) =>
      t.startsWith(".")
        ? name.endsWith(t)
        : t.endsWith("/*")
          ? file.type.startsWith(t.slice(0, -1))
          : file.type === t
    )
}

function Dropzone({
  onFiles,
  onReject,
  accept,
  multiple = false,
  maxSize,
  disabled,
  className,
  children,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)
  // dragenter/leave fire for every child crossed; count them.
  const depth = React.useRef(0)

  const handle = (list: FileList | null) => {
    let files = Array.from(list ?? [])
    const ok: File[] = []
    for (const f of files) {
      if (!matchesAccept(f, accept)) {
        onReject?.(`${f.name}: file type not accepted`)
      } else if (maxSize !== undefined && f.size > maxSize) {
        onReject?.(`${f.name}: larger than ${Math.round(maxSize / 1024)} KB`)
      } else {
        ok.push(f)
      }
    }
    files = ok
    if (!multiple && files.length > 1) {
      onReject?.("Only one file allowed")
      files = files.slice(0, 1)
    }
    if (files.length) onFiles(files)
  }

  const open = () => !disabled && inputRef.current?.click()

  return (
    <div
      data-slot="dropzone"
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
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
      onDragEnter={(e) => {
        e.preventDefault()
        depth.current++
        if (!disabled) setDragging(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        if (--depth.current <= 0) {
          depth.current = 0
          setDragging(false)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        depth.current = 0
        setDragging(false)
        if (!disabled) handle(e.dataTransfer.files)
      }}
      {...props}
    >
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = "" // allow re-selecting the same file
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
