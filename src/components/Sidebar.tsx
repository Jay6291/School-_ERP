import { NavLink } from 'react-router-dom'
import { Icon } from './Icons'
import { useDB } from '@/store/useDB'

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  end?: boolean
}

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: 'Main',
    items: [
      { to: '/', label: 'Dashboard', icon: <Icon.Dashboard />, end: true },
    ],
  },
  {
    label: 'People',
    items: [
      { to: '/students', label: 'Students', icon: <Icon.Students /> },
      { to: '/admission', label: 'New Admission', icon: <Icon.Plus /> },
      { to: '/staff', label: 'Staff', icon: <Icon.Staff /> },
      { to: '/staff/new', label: 'New Staff', icon: <Icon.Plus /> },
    ],
  },
  {
    label: 'Masters',
    items: [
      { to: '/classes', label: 'Classes & Sections', icon: <Icon.Class /> },
      { to: '/departments', label: 'Departments', icon: <Icon.Book /> },
      { to: '/designations', label: 'Designations', icon: <Icon.Book /> },
      { to: '/sessions', label: 'Academic Sessions', icon: <Icon.Session /> },
    ],
  },
  {
    label: 'Finance',
    items: [
      { to: '/fees/collect', label: 'Collect Fee', icon: <Icon.Plus /> },
      { to: '/fees/ledger', label: 'Fee Ledger', icon: <Icon.Book /> },
      { to: '/fees/reports', label: 'Fee Reports', icon: <Icon.Export /> },
      { to: '/fees/heads', label: 'Fee Heads', icon: <Icon.Book /> },
      { to: '/fees/structures', label: 'Fee Structures', icon: <Icon.Book /> },
      { to: '/fees/assignments', label: 'Assignments', icon: <Icon.Class /> },
      { to: '/fees/generate', label: 'Generate Ledger', icon: <Icon.Refresh /> },
      { to: '/fees/online', label: 'Online Payment', icon: <Icon.Session /> },
      { to: '/fees/refunds', label: 'Refunds', icon: <Icon.Export /> },
      { to: '/enquiries', label: 'Enquiry', icon: <Icon.User /> },
    ],
  },
  {
    label: 'Academics',
    items: [
      { to: '/academics/subjects', label: 'Subjects', icon: <Icon.Book /> },
      { to: '/academics/timetable', label: 'Timetable', icon: <Icon.Calendar /> },
      { to: '/academics/rooms', label: 'Rooms', icon: <Icon.Class /> },
      { to: '/academics/syllabus', label: 'Syllabus', icon: <Icon.Book /> },
      { to: '/academics/homework', label: 'Homework', icon: <Icon.Edit /> },
      { to: '/academics/attendance', label: 'Attendance', icon: <Icon.Check /> },
      { to: '/academics/examinations', label: 'Examinations', icon: <Icon.Audit /> },
      { to: '/academics/marks', label: 'Marks Entry', icon: <Icon.Edit /> },
      { to: '/academics/report-cards', label: 'Report Cards', icon: <Icon.Export /> },
    ],
  },
  {
    label: 'HR',
    items: [
      { to: '/leaves', label: 'Leaves', icon: <Icon.Session /> },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/settings', label: 'School Settings', icon: <Icon.Settings /> },
      { to: '/audit', label: 'Audit Log', icon: <Icon.Audit /> },
    ],
  },
]

export function Sidebar() {
  const db = useDB()
  return (
    <aside className="w-60 shrink-0 bg-slate-900 text-slate-100 flex flex-col h-screen sticky top-0">
      <div className="px-4 py-4 border-b border-slate-800">
        <div className="flex items-center gap-2">
          {db.settings.logoDataUrl ? (
            <img src={db.settings.logoDataUrl} alt="logo" className="h-8 w-8 rounded bg-white object-contain" />
          ) : (
            <div className="h-8 w-8 rounded bg-brand-600 flex items-center justify-center text-white">
              <Icon.School />
            </div>
          )}
          <div className="leading-tight">
            <div className="text-sm font-semibold">{db.settings.name}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">ERP Console</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-2">
        {groups.map((g) => (
          <div key={g.label} className="mb-2">
            <div className="px-4 pt-3 pb-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              {g.label}
            </div>
            {g.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  'flex items-center gap-2 px-4 py-1.5 text-sm border-l-2 transition ' +
                  (isActive
                    ? 'bg-slate-800 border-brand-500 text-white'
                    : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-white')
                }
              >
                <span className="opacity-90">{item.icon}</span>
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="px-4 py-3 border-t border-slate-800 text-[10px] text-slate-400">
        v0.4 · Module 1+2+3+4 · Core + Student + Staff + Finance + Academics + Leaves + Refunds
      </div>
    </aside>
  )
}
