import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

interface ColorPickerProps {
  id?: string
  label?: string
  value: string // "#rrggbb"; the native picker only ever emits this form
  onChange: (color: string) => void
  disabled?: boolean
}

export const ColorPicker = ({
  id = "color-picker",
  label = "Color",
  value,
  onChange,
  disabled,
}: ColorPickerProps) => (
  <div className="flex items-center gap-3">
    <Label htmlFor={id}>{label}</Label>
    <Input
      id={id}
      data-testid="color-picker"
      type="color"
      className="h-9 w-14 cursor-pointer p-1"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
    <span className="font-mono text-sm text-muted-foreground">{value}</span>
  </div>
)
