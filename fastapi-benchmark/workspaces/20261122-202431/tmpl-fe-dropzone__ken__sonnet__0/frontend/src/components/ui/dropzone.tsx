import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

// Same rules as <input accept>: ".ext", "type/*", or "type/sub", comma separated.
function matches(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((a) =>
      a.startsWith(".")
        ? name.endsWith(a)
        : a.endsWith("/*")
          ? file.type.toLowerCase().startsWith(a.slice(0, -1))
          : file.type.toLowerCase() === a,
    )
}

interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onDrop" | "onError"> {
  /** Called with the files that passed `accept` and `maxSize`. */
  onFiles: (files: File[]) => void
  /** Called with a message when files are rejected. */
  onError?: (message: string) => void
  accept?: string
  multiple?: boolean
  /** Bytes. Client-side check is for UX only; the server must enforce too. */
  maxSize?: number
  disabled?: boolean
}

function Dropzone({
  onFiles,
  onError,
  accept,
  multiple = false,
  maxSize,
  disabled,
  className,
  children,
  ...props
}: DropzoneProps) {
  const [dragging, setDragging] = React.useState(false)
  const input = React.useRef<HTMLInputElement>(null)

  function take(list: FileList | null) {
    if (!list || list.length === 0) return
    const all = Array.from(list)
    const bad = all.filter(
      (f) => !matches(f, accept) || (maxSize !== undefined && f.size > maxSize),
    )
    let ok = all.filter((f) => !bad.includes(f))
    if (!multiple) ok = ok.slice(0, 1)
    if (bad.length) {
      onError?.(
        `Rejected: ${bad.map((f) => f.name).join(", ")} (wrong type or too large)`,
      )
    }
    if (ok.length) onFiles(ok)
  }

  function open() {
    if (!disabled) input.current?.click()
  }

  return (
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
      onDragLeave={(e) => {
        // ignore leaves into children
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!disabled) take(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-6 py-10 text-center text-sm transition-colors outline-none",
        "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
        "aria-disabled:pointer-events-none aria-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = "" // allow re-selecting the same file
        }}
      />
      {children ?? (
        <>
          <Upload className="size-6" aria-hidden />
          <p>
            <span className="text-foreground font-medium">Click to upload</span>{" "}
            or drag and drop
          </p>
        </>
      )}
    </div>
  )
}

export { Dropzone }
