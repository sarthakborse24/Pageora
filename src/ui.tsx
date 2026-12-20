import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { X, type LucideIcon } from 'lucide-react'
export function Icon({
  icon: Glyph,
  label,
  active,
  size = 19,
  ...props
}: {
  icon: LucideIcon
  label: string
  active?: boolean
  size?: number
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={'icon ' + (active ? 'active ' : '') + (props.className || '')}
    >
      <Glyph size={size} />
    </button>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
      aria-label={title}
    >
      <div className="dialog-body">
        <div className="row between">
          <h2>{title}</h2>
          <Icon label="Close" icon={X} onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Toggle({
  label,
  on,
  change,
}: {
  label: string
  on: boolean
  change: (value: boolean) => void
}) {
  return (
    <label className="row between toggle">
      {label}
      <input type="checkbox" role="switch" checked={on} onChange={() => change(!on)} />
    </label>
  )
}
export function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 44 40" width="39" fill="currentColor">
        <path d="M21 11Q14 4 5 4v25q9 0 16 6zM23 11Q30 4 39 4v25q-9 0-16 6z" />
        <path d="M1 10h2v21q10 0 16 5Q9 33 1 34zm42 0h-2v21q-10 0-16 5 10-3 18-2z" />
      </svg>
      Pageora
    </div>
  )
}
