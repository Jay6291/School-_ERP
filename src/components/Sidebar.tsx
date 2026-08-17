import { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { Icon } from './Icons'
import { useDB, useAuth } from '@/store/useDB'
import { canAccess, PageKey } from '@/store/roles'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  pageKey: PageKey
  end?: boolean
}

export function Sidebar() {
  const db = useDB()
  const { user } = useAuth()
  const role = user?.role

  // Each entry references a PageKey so we can filter by role.
  const groups: { label: string; items: NavItem[] }[] = [
    {
      label: 'Main',
      items: [
        { to: '/', label: 'Dashboard', icon: <Icon.Dashboard />, pageKey: 'dashboard', end: true },
      ],
    },
    {
      label: 'People',
      items: [
        { to: '/students', label: 'Students', icon: <Icon.Students />, pageKey: 'students' },
        { to: '/admission', label: 'New Admission', icon: <Icon.Plus />, pageKey: 'student_form' },
        { to: '/staff', label: 'Staff', icon: <Icon.Staff />, pageKey: 'staff' },
        { to: '/staff/new', label: 'New Staff', icon: <Icon.Plus />, pageKey: 'staff_form' },
      ],
    },
    {
      label: 'Masters',
      items: [
        { to: '/classes', label: 'Classes & Sections', icon: <Icon.Class />, pageKey: 'classes' },
        { to: '/departments', label: 'Departments', icon: <Icon.Book />, pageKey: 'departments' },
        { to: '/designations', label: 'Designations', icon: <Icon.Book />, pageKey: 'designations' },
        { to: '/sessions', label: 'Academic Sessions', icon: <Icon.Session />, pageKey: 'sessions' },
        { to: '/academics/rooms', label: 'Rooms', icon: <Icon.Class />, pageKey: 'rooms' },
      ],
    },
    {
      label: 'Finance',
      items: [
        { to: '/fees/collect', label: 'Collect Fee', icon: <Icon.Plus />, pageKey: 'fees_collect' },
        { to: '/fees/ledger', label: 'Fee Ledger', icon: <Icon.Book />, pageKey: 'fees_ledger' },
        { to: '/fees/reports', label: 'Fee Reports', icon: <Icon.Export />, pageKey: 'fees_reports' },
        { to: '/fees/heads', label: 'Fee Heads', icon: <Icon.Book />, pageKey: 'fees_heads' },
        { to: '/fees/structures', label: 'Fee Structures', icon: <Icon.Book />, pageKey: 'fees_structures' },
        { to: '/fees/assignments', label: 'Assignments', icon: <Icon.Class />, pageKey: 'fees_assignments' },
        { to: '/fees/generate', label: 'Generate Ledger', icon: <Icon.Refresh />, pageKey: 'fees_generate' },
        { to: '/fees/online', label: 'Online Payment', icon: <Icon.Session />, pageKey: 'fees_online' },
        { to: '/fees/refunds', label: 'Refunds', icon: <Icon.Export />, pageKey: 'fees_refunds' },
        { to: '/enquiries', label: 'Enquiry', icon: <Icon.User />, pageKey: 'enquiries' },
      ],
    },
    {
      label: 'Academics',
      items: [
        { to: '/academics/subjects', label: 'Subjects', icon: <Icon.Book />, pageKey: 'subjects' },
        { to: '/academics/timetable', label: 'Timetable', icon: <Icon.Calendar />, pageKey: 'timetable' },
        { to: '/academics/rooms', label: 'Rooms', icon: <Icon.Class />, pageKey: 'rooms' },
        { to: '/academics/syllabus', label: 'Syllabus', icon: <Icon.Book />, pageKey: 'syllabus' },
        { to: '/academics/homework', label: 'Homework', icon: <Icon.Edit />, pageKey: 'homework' },
        { to: '/academics/attendance', label: 'Attendance', icon: <Icon.Check />, pageKey: 'attendance' },
        { to: '/academics/staff-attendance', label: 'Staff Attendance', icon: <Icon.Check />, pageKey: 'staff_attendance' },
        { to: '/academics/examinations', label: 'Examinations', icon: <Icon.Audit />, pageKey: 'examinations' },
        { to: '/academics/marks', label: 'Marks Entry', icon: <Icon.Edit />, pageKey: 'marks' },
        { to: '/academics/report-cards', label: 'Report Cards', icon: <Icon.Export />, pageKey: 'report_cards' },
      ],
    },
    {
      label: 'HR',
      items: [
        { to: '/leaves', label: 'Leaves', icon: <Icon.Session />, pageKey: 'leaves' },
      ],
    },
    {
      label: 'System',
      items: [
        { to: '/settings', label: 'School Settings', icon: <Icon.Settings />, pageKey: 'settings' },
        { to: '/audit', label: 'Audit Log', icon: <Icon.Audit />, pageKey: 'audit' },
      ],
    },
  ]

  // Filter items & groups based on role
  const visibleGroups = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => canAccess(role, i.pageKey)) }))
    .filter((g) => g.items.length > 0)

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
        {visibleGroups.map((g) => (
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
        v0.5 · Modules + RBAC + Refresh-safe
        {role && <div className="mt-1 capitalize">Signed in as <b className="text-slate-200">{role.replace('_', ' ')}</b></div>}
      </div>
    </aside>
  )
}
