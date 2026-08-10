import { Link } from 'react-router-dom'
import { Icon } from './Icons'

export interface Crumb {
  label: string
  to?: string
}

export function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav className="flex items-center gap-1 text-xs text-slate-500">
      <Link to="/" className="hover:text-brand-600 flex items-center gap-1">
        <Icon.Dashboard /> Dashboard
      </Link>
      {items.map((c, i) => (
        <span key={i} className="flex items-center gap-1">
          <span className="text-slate-300">/</span>
          {c.to ? (
            <Link to={c.to} className="hover:text-brand-600">
              {c.label}
            </Link>
          ) : (
            <span className="text-slate-700 font-medium">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  )
}
