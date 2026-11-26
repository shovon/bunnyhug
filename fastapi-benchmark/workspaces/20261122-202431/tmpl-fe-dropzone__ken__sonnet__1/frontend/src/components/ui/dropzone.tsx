import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type DropzoneProps = {
  onFiles: (files: File[]) => void
  /** Same syntax as <input accept>: ".png,image/*" */
  accept?: string
  multiple?: boolean
  /** Bytes. Files over this are rejected. */
  maxSize?: number
  onReject?: (rejected: { file: File; reason: "type" | "size" }[]) => void
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

function matchesAccept(file: File, accept?: string): boolean {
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
          : file.type === t,
    )
}

// Pure so it can be checked without a DOM.
function partitionFiles(
  files: File[],
  { accept, maxSize }: Pick<DropzoneProps, "accept" | "maxSize">,
) {
  const accepted: File[] = []
  const rejected: { file: File; reason: "type" | "size" }[] = []
  for (const file of files) {
    if (!matchesAccept(file, accept)) rejected.push({ file, reason: "type" })
    else if (maxSize !== undefined && file.size > maxSize)
      rejected.push({ file, reason: "size" })
    else accepted.push(file)
  }
  return { accepted, rejected }
}

function Dropzone({
  onFiles,
  accept,
  multiple = false,
  maxSize,
  onReject,
  disabled,
  className,
  children,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)
  // dragenter/leave fire for every child crossed; count them.
  const depth = React.useRef(0)

  const handle = (list: FileList | null) => {
    if (disabled || !list) return
    let files = Array.from(list)
    if (!multiple) files = files.slice(0, 1)
    const { accepted, rejected } = partitionFiles(files, { accept, maxSize })
    if (rejected.length) onReject?.(rejected)
    if (accepted.length) onFiles(accepted)
  }

  const open = () => !disabled && inputRef.current?.click()

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="dropzone"
      data-dragging={dragging || undefined}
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
        handle(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-6 py-10 text-center text-sm transition-colors outline-none",
        "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[dragging]:border-primary data-[dragging]:bg-accent",
        "aria-disabled:pointer-events-none aria-disabled:opacity-50",
        className,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        hidden
        // Clicks on the input must not re-trigger the wrapper's onClick.
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handle(e.target.files)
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

export { Dropzone, partitionFiles }
export type { DropzoneProps }
