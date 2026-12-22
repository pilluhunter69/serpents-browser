import type { ComponentChildren } from 'preact'
import { useId } from 'preact/hooks'

/** One line on a settings page: a name, an optional explanation and a control. */
export function Row({ label, hint, children, for: id }: { label: string; hint?: ComponentChildren; children?: ComponentChildren; for?: string }) {
  return (
    <div class="row">
      <div class="row-text">
        <label for={id}>{label}</label>
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </div>
  )
}

interface ToggleProps {
  label: string
  hint?: ComponentChildren
  value: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}

export function Toggle({ label, hint, value, onChange, disabled }: ToggleProps) {
  const id = useId()
  return (
    <Row label={label} hint={hint} for={id}>
      <input id={id} class="toggle" type="checkbox" role="switch" checked={value} disabled={disabled} onChange={(event) => onChange(event.currentTarget.checked)} />
    </Row>
  )
}

interface SliderProps {
  label: string
  hint?: string
  value: number
  min: number
  max: number
  unit: string
  onChange: (value: number) => void
}

export function Slider({ label, hint, value, min, max, unit, onChange }: SliderProps) {
  const id = useId()
  return (
    <Row label={label} hint={hint} for={id}>
      <span class="slider">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          value={value}
          style={{ '--fill': `${((value - min) / (max - min)) * 100}%` }}
          onInput={(event) => onChange(Number(event.currentTarget.value))}
        />
        <output for={id}>
          {value}
          {unit}
        </output>
      </span>
    </Row>
  )
}

interface SelectProps<T extends string | number> {
  label: string
  hint?: ComponentChildren
  value: T
  options: { value: T; name: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}

export function Select<T extends string | number>({ label, hint, value, options, onChange, disabled }: SelectProps<T>) {
  const id = useId()
  return (
    <Row label={label} hint={hint} for={id}>
      <select
        id={id}
        class="select"
        disabled={disabled}
        value={String(value)}
        onChange={(event) => {
          const choice = options.find((option) => String(option.value) === event.currentTarget.value)
          if (choice) onChange(choice.value)
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={String(option.value)}>
            {option.name}
          </option>
        ))}
      </select>
    </Row>
  )
}
