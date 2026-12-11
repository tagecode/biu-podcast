import { Check } from 'lucide-react'
import * as React from 'react'

import { cn } from '@/lib/utils'

interface CheckboxProps extends Omit<React.ComponentProps<'input'>, 'type' | 'onChange' | 'size'> {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

/**
 * Native checkbox semantics (keyboard + accessible name preserved) with an
 * app-styled visual box. The real input stays in the DOM but is transparent,
 * so labels and `getByRole('checkbox')` keep working.
 */
function Checkbox({
  checked,
  onCheckedChange,
  className,
  ...props
}: CheckboxProps): React.JSX.Element {
  return (
    <span
      className={cn('relative inline-flex size-4 shrink-0 items-center justify-center', className)}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onCheckedChange(event.target.checked)}
        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        {...props}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none flex size-4 items-center justify-center rounded-[4px] border border-line bg-surface text-transparent transition-colors peer-checked:border-amber-600 peer-checked:bg-amber-600 peer-checked:text-white peer-focus-visible:ring-[3px] peer-focus-visible:ring-amber-600/15 peer-disabled:opacity-50"
      >
        <Check className="size-3" strokeWidth={3} />
      </span>
    </span>
  )
}

export { Checkbox }
