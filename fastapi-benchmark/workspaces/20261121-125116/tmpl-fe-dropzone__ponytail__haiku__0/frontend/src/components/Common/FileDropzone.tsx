import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface FileDropzoneProps
  extends Omit<React.ComponentProps<"div">, "onDrop"> {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  disabled?: boolean
}

// Same comma-separated syntax as the native <input accept>: "image/*", "application/pdf", ".csv"
function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean)
    .some((token) =>
      token.endsWith("/*")
        ? type.startsWith(token.slice(0, -1))
        : token.startsWith(".")
          ? name.endsWith(token)
          : type === token,
    )
}

function FileDropzone({
  onFiles,
  accept,
  multiple = false,
  disabled = false,
  className,
  children,
  ...props
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = React.useState(false)

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleFiles = (list: FileList | null) => {
    if (disabled || !list) return
    const files = Array.from(list).filter((file) => matchesAccept(file, accept))
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }

  return (
    <div
      {...props}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="file-dropzone"
      data-dragging={isDragging}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          openPicker()
        }
      }}
      // preventDefault is required for drop to fire; it also stops the browser opening the file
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
        "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground transition-colors outline-none",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        isDragging && "border-primary bg-accent/50",
        disabled && "pointer-events-none opacity-50",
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
        // stop the click bubbling back to the wrapper, which would reopen the picker
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = "" // lets the same file be picked again
        }}
      />
      {children ?? (
        <>
          <Upload className="size-6" aria-hidden />
          <p>
            Drag files here or <span className="font-medium text-foreground underline">browse</span>
          </p>
        </>
      )}
    </div>
  )
}

export { FileDropzone }
