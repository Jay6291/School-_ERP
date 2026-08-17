import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from '@/store/useDB'
import { ToastProvider } from '@/components/Toast'

const Login = lazy(() => import('@/pages/Login'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Students = lazy(() => import('@/pages/Students'))
const StudentForm = lazy(() => import('@/pages/StudentForm'))
const StudentProfile = lazy(() => import('@/pages/StudentProfile'))
const Staff = lazy(() => import('@/pages/Staff'))
const StaffForm = lazy(() => import('@/pages/StaffForm'))
const StaffProfile = lazy(() => import('@/pages/StaffProfile'))
const Departments = lazy(() => import('@/pages/Departments'))
const Designations = lazy(() => import('@/pages/Designations'))
const Classes = lazy(() => import('@/pages/Classes'))
const Sessions = lazy(() => import('@/pages/Sessions'))
const Settings = lazy(() => import('@/pages/Settings'))
const Audit = lazy(() => import('@/pages/Audit'))
const FeeHeads = lazy(() => import('@/pages/FeeHeads'))
const FeeStructures = lazy(() => import('@/pages/FeeStructures'))
const FeeAssignments = lazy(() => import('@/pages/FeeAssignments'))
const GenerateLedger = lazy(() => import('@/pages/GenerateLedger'))
const CollectFee = lazy(() => import('@/pages/CollectFee'))
const FeeLedger = lazy(() => import('@/pages/FeeLedger'))
const FeeReports = lazy(() => import('@/pages/FeeReports'))
const Enquiries = lazy(() => import('@/pages/Enquiries'))
const OnlinePayment = lazy(() => import('@/pages/OnlinePayment'))
const Subjects = lazy(() => import('@/pages/Subjects'))
const Timetable = lazy(() => import('@/pages/Timetable'))
const Syllabus = lazy(() => import('@/pages/Syllabus'))
const Homework = lazy(() => import('@/pages/Homework'))
const Attendance = lazy(() => import('@/pages/Attendance'))
const Examinations = lazy(() => import('@/pages/Examinations'))
const Marks = lazy(() => import('@/pages/Marks'))
const ReportCards = lazy(() => import('@/pages/ReportCards'))
const Rooms = lazy(() => import('@/pages/Rooms'))
const Leaves = lazy(() => import('@/pages/Leaves'))
const Refunds = lazy(() => import('@/pages/Refunds'))
const StaffAttendance = lazy(() => import('@/pages/StaffAttendance'))

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const loc = useLocation()
  if (!user) return <Navigate to="/login" replace state={{ from: loc }} />
  return <>{children}</>
}

function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="text-5xl font-bold text-slate-300">404</div>
        <p className="mt-2 text-slate-600">Page not found.</p>
        <a className="btn-primary mt-4 inline-flex" href="/">Go home</a>
      </div>
    </div>
  )
}

function Loader() {
  return (
    <div className="min-h-screen flex items-center justify-center text-slate-500">
      Loading…
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Suspense fallback={<Loader />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<RequireAuth><Dashboard /></RequireAuth>} />
            <Route path="/students" element={<RequireAuth><Students /></RequireAuth>} />
            <Route path="/admission" element={<RequireAuth><StudentForm mode="create" /></RequireAuth>} />
            <Route path="/students/:id" element={<RequireAuth><StudentProfile /></RequireAuth>} />
            <Route path="/students/:id/edit" element={<RequireAuth><StudentForm mode="edit" /></RequireAuth>} />
            <Route path="/staff" element={<RequireAuth><Staff /></RequireAuth>} />
            <Route path="/staff/new" element={<RequireAuth><StaffForm mode="create" /></RequireAuth>} />
            <Route path="/staff/:id" element={<RequireAuth><StaffProfile /></RequireAuth>} />
            <Route path="/staff/:id/edit" element={<RequireAuth><StaffForm mode="edit" /></RequireAuth>} />
            <Route path="/departments" element={<RequireAuth><Departments /></RequireAuth>} />
            <Route path="/designations" element={<RequireAuth><Designations /></RequireAuth>} />
            <Route path="/classes" element={<RequireAuth><Classes /></RequireAuth>} />
            <Route path="/sessions" element={<RequireAuth><Sessions /></RequireAuth>} />
            <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
            <Route path="/audit" element={<RequireAuth><Audit /></RequireAuth>} />
            <Route path="/fees/heads" element={<RequireAuth><FeeHeads /></RequireAuth>} />
            <Route path="/fees/structures" element={<RequireAuth><FeeStructures /></RequireAuth>} />
            <Route path="/fees/assignments" element={<RequireAuth><FeeAssignments /></RequireAuth>} />
            <Route path="/fees/generate" element={<RequireAuth><GenerateLedger /></RequireAuth>} />
            <Route path="/fees/collect" element={<RequireAuth><CollectFee /></RequireAuth>} />
            <Route path="/fees/ledger" element={<RequireAuth><FeeLedger /></RequireAuth>} />
            <Route path="/fees/reports" element={<RequireAuth><FeeReports /></RequireAuth>} />
            <Route path="/fees/online" element={<RequireAuth><OnlinePayment /></RequireAuth>} />
            <Route path="/enquiries" element={<RequireAuth><Enquiries /></RequireAuth>} />
            <Route path="/academics/subjects" element={<RequireAuth><Subjects /></RequireAuth>} />
            <Route path="/academics/timetable" element={<RequireAuth><Timetable /></RequireAuth>} />
            <Route path="/academics/syllabus" element={<RequireAuth><Syllabus /></RequireAuth>} />
            <Route path="/academics/homework" element={<RequireAuth><Homework /></RequireAuth>} />
            <Route path="/academics/attendance" element={<RequireAuth><Attendance /></RequireAuth>} />
            <Route path="/academics/examinations" element={<RequireAuth><Examinations /></RequireAuth>} />
            <Route path="/academics/marks" element={<RequireAuth><Marks /></RequireAuth>} />
            <Route path="/academics/report-cards" element={<RequireAuth><ReportCards /></RequireAuth>} />
            <Route path="/academics/rooms" element={<RequireAuth><Rooms /></RequireAuth>} />
            <Route path="/academics/staff-attendance" element={<RequireAuth><StaffAttendance /></RequireAuth>} />
            <Route path="/leaves" element={<RequireAuth><Leaves /></RequireAuth>} />
            <Route path="/fees/refunds" element={<RequireAuth><Refunds /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ToastProvider>
  )
}
