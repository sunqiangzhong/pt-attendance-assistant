import React from 'react'
import * as SwitchCore from '@radix-ui/react-switch'
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'

export function Button({ kind = 'default', className = '', ...props }) {
  return <button className={`btn btn-${kind} ${className}`} {...props} />
}

export function Card({ className = '', ...props }) {
  return <section className={`card ${className}`} {...props} />
}

export function Switch({ checked, onCheckedChange, label }) {
  return (
    <SwitchCore.Root className="switch" checked={checked} onCheckedChange={onCheckedChange} aria-label={label}>
      <SwitchCore.Thumb className="switch-thumb" />
    </SwitchCore.Root>
  )
}

export function Field({ label, icon: Icon, children }) {
  return (
    <label className="field">
      <span>{Icon && <Icon size={16} />}{label}</span>
      {children}
    </label>
  )
}

const msgIcons = { success: CheckCircle2, error: CircleAlert, info: Info }

export function Message({ msg, onClose }) {
  if (!msg) return null
  const Icon = msgIcons[msg.kind] || Info
  return (
    <div className={`message message-${msg.kind || 'info'}`} role="status" aria-live="polite">
      <Icon />
      <div><strong>{msg.title}</strong>{msg.text ? <span>{msg.text}</span> : null}</div>
      <button onClick={onClose} aria-label="关闭提示"><X /></button>
    </div>
  )
}
