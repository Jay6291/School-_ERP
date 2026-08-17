import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useActiveSession } from '@/store/useDB'
import { fullName, formatDate } from '@/utils/format'
import { printElement, downloadElementAsHtml } from '@/utils/print'
import type { DB, Examination, Student } from '@/types'

export default function ReportCardsPage() {
  const db = useDB()
  const active = useActiveSession()
  const [examId, setExamId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [view, setView] = useState<'student' | 'class'>('student')

  const sessionExams = useMemo(
    () => (active ? db.examinations.filter((e) => e.sessionId === active.id).sort((a, b) => b.startDate.localeCompare(a.startDate)) : []),
    [db.examinations, active],
  )

  const exam = examId ? sessionExams.find((e) => e.id === examId) : null

  const students = useMemo(
    () =>
      active
        ? db.students
            .filter((s) => s.sessionId === active.id)
            .filter((s) => (exam?.classIds.length === 0 ? true : exam?.classIds.includes(s.classId)))
            .sort((a, b) => a.firstName.localeCompare(b.firstName))
        : [],
    [db.students, active, exam],
  )

  // Report data for a single student
  function buildReport(student: Student, ex: Examination) {
    const myMarks = db.marks.filter((m) => m.examId === ex.id && m.studentId === student.id)
    const subjectResults = myMarks.map((m) => {
      const cfg = db.examSubjectConfigs.find((c) => c.id === m.examSubjectConfigId)
      const subject = db.subjects.find((s) => s.id === m.subjectId)
      const pct = cfg && !m.absent ? Math.round((m.marksObtained / cfg.maxMarks) * 100) : 0
      const grade = m.absent
        ? 'AB'
        : pct >= 90 ? 'A+'
        : pct >= 80 ? 'A'
        : pct >= 70 ? 'B+'
        : pct >= 60 ? 'B'
        : pct >= 50 ? 'C'
        : pct >= (cfg?.passMarks ?? 35) ? 'D'
        : 'F'
      return {
        cfg: cfg!,
        subject: subject!,
        marks: m,
        pct,
        grade,
        passed: !m.absent && cfg ? m.marksObtained >= cfg.passMarks : false,
      }
    })

    // Stats
    const countableMarks = subjectResults.filter((r) => r.subject.countable)
    const present = countableMarks.filter((r) => !r.marks.absent)
    const absent = countableMarks.filter((r) => r.marks.absent)
    const passed = countableMarks.filter((r) => r.passed)
    const totalMarks = countableMarks.reduce((s, r) => s + r.cfg.maxMarks, 0)
    const obtainedMarks = present.reduce((s, r) => s + r.marks.marksObtained, 0)
    const percentage = totalMarks === 0 ? 0 : Math.round((obtainedMarks / totalMarks) * 100)
    const overallGrade = percentage >= 90 ? 'A+' : percentage >= 80 ? 'A' : percentage >= 70 ? 'B+' : percentage >= 60 ? 'B' : percentage >= 50 ? 'C' : percentage >= 35 ? 'D' : 'F'

    // Attendance (last 30 days, all classes)
    const startDate = new Date()
    startDate.setDate(startDate.getDate() - 30)
    const startISO = startDate.toISOString().slice(0, 10)
    const att = db.attendance.filter((a) => a.studentId === student.id && a.date >= startISO)
    const presentCount = att.filter((a) => a.status === 'present').length
    const absentCount = att.filter((a) => a.status === 'absent').length
    const lateCount = att.filter((a) => a.status === 'late').length
    const leaveCount = att.filter((a) => a.status === 'leave').length
    const halfDayCount = att.filter((a) => a.status === 'half_day').length
    const attendancePct = att.length === 0 ? 0 : Math.round(((presentCount + halfDayCount * 0.5) / att.length) * 100)

    return {
      subjectResults,
      totalMarks,
      obtainedMarks,
      percentage,
      overallGrade,
      passedCount: passed.length,
      failedCount: countableMarks.length - passed.length,
      absentCount: absent.length,
      attendance: { total: att.length, present: presentCount, absent: absentCount, late: lateCount, leave: leaveCount, halfDay: halfDayCount, pct: attendancePct },
    }
  }

  return (
    <Layout
      title="Report Cards"
      subtitle="Generate per-student report cards from marks and attendance."
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="label">Exam</label>
            <select className="input" value={examId} onChange={(e) => setExamId(e.target.value)}>
              <option value="">Select exam</option>
              {sessionExams.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">View</label>
            <select className="input" value={view} onChange={(e) => setView(e.target.value as any)}>
              <option value="student">Single student</option>
              <option value="class">All students (class-wise)</option>
            </select>
          </div>
          {view === 'student' && (
            <div>
              <label className="label">Student</label>
              <select className="input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                <option value="">Select student</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.admissionNo} — {fullName(s)}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {!exam ? (
        <div className="card card-pad text-center text-slate-500">Select an exam to generate report cards.</div>
      ) : view === 'student' ? (
        !studentId ? (
          <div className="card card-pad text-center text-slate-500">Pick a student.</div>
        ) : (
          (() => {
            const student = students.find((s) => s.id === studentId)!
            const r = buildReport(student, exam)
            const filename = `ReportCard_${student.admissionNo}_${exam.name.replace(/[^a-z0-9]+/gi, '_')}.html`
            return (
              <div className="card card-pad">
                <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                  <h3 className="text-sm font-semibold text-slate-700">Report card preview</h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="btn-primary btn-sm"
                      onClick={() => printElement('report-card-print', `Report — ${fullName(student)}`)}
                    >
                      <Icon.Print /> Print
                    </button>
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() =>
                        downloadElementAsHtml('report-card-print', filename, `Report — ${fullName(student)}`)
                      }
                    >
                      <Icon.Export /> Download
                    </button>
                  </div>
                </div>
                <ReportCardView student={student} exam={exam} report={r} db={db} />
                <div className="hidden print:block" id="report-card-print">
                  <ReportCardView student={student} exam={exam} report={r} db={db} />
                </div>
              </div>
            )
          })()
        )
      ) : (
        // Class-wise grid
        <ClassReportGrid exam={exam} students={students} buildReport={buildReport} db={db} />
      )}
    </Layout>
  )
}

function ClassReportGrid({
  exam,
  students,
  buildReport,
  db,
}: {
  exam: Examination
  students: Student[]
  buildReport: (s: Student, e: Examination) => any
  db: DB
}) {
  // Group students by class
  const byClass = new Map<string, Student[]>()
  students.forEach((s) => {
    if (!byClass.has(s.classId)) byClass.set(s.classId, [])
    byClass.get(s.classId)!.push(s)
  })
  return (
    <div className="space-y-3">
      {Array.from(byClass.entries()).map(([cid, list]) => {
        const cls = db.classes.find((c) => c.id === cid)
        return (
          <div key={cid} className="card card-pad">
            <h3 className="text-sm font-semibold text-slate-700 mb-2">{cls?.name ?? '—'} — {list.length} students</h3>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Roll</th>
                    <th>Student</th>
                    <th>Total Marks</th>
                    <th>Obtained</th>
                    <th>%</th>
                    <th>Grade</th>
                    <th>Pass/Fail</th>
                    <th>Attendance</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((s) => {
                    const r = buildReport(s, exam)
                    return (
                      <tr key={s.id}>
                        <td className="font-mono text-xs">{s.rollNo ?? '—'}</td>
                        <td className="text-sm">{fullName(s)}</td>
                        <td className="font-mono">{r.totalMarks}</td>
                        <td className="font-mono">{r.obtainedMarks}</td>
                        <td className="font-mono">{r.percentage}%</td>
                        <td>
                          <span className={
                            'badge ' +
                            (r.overallGrade === 'A+' || r.overallGrade === 'A' ? 'badge-green' :
                              r.overallGrade === 'B+' || r.overallGrade === 'B' ? 'badge-blue' :
                              r.overallGrade === 'C' ? 'badge-amber' : 'badge-red')
                          }>{r.overallGrade}</span>
                        </td>
                        <td className="text-xs">
                          {r.failedCount === 0 && r.absentCount === 0 ? (
                            <span className="badge-green">Pass</span>
                          ) : r.absentCount > 0 ? (
                            <span className="badge-amber">Partial</span>
                          ) : (
                            <span className="badge-red">Fail ({r.failedCount})</span>
                          )}
                        </td>
                        <td className="font-mono text-xs">{r.attendance.pct}%</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function ReportCardView({ student, exam, report, db }: { student: Student; exam: Examination; report: any; db: DB }) {
  const cls = db.classes.find((c) => c.id === student.classId)
  const sec = db.sections.find((s) => s.id === student.sectionId)
  const session = db.sessions.find((s) => s.id === student.sessionId)
  const generated = new Date().toISOString().slice(0, 10)
  return (
    <div className="rc-card" style={{ maxWidth: 800, margin: '0 auto' }}>
      {/* School header */}
      <div className="flex items-center gap-3 pb-3 border-b-2 border-slate-300">
        {db.settings.logoDataUrl ? (
          <img src={db.settings.logoDataUrl} alt="logo" className="rc-photo" style={{ width: 60, height: 60, borderRadius: 6 }} />
        ) : (
          <div className="rc-photo flex items-center justify-center bg-brand-50 text-brand-700 text-xl font-bold" style={{ width: 60, height: 60, borderRadius: 6 }}>
            {db.settings.name.slice(0, 1)}
          </div>
        )}
        <div className="flex-1 text-center">
          <h2 className="text-xl font-bold uppercase tracking-wide text-slate-900">{db.settings.name}</h2>
          <p className="text-xs text-slate-500">
            {[db.settings.address.line1, db.settings.address.city, db.settings.address.state, db.settings.address.pincode]
              .filter(Boolean)
              .join(', ')}
          </p>
          <p className="text-xs text-slate-500">
            {[db.settings.phone, db.settings.email].filter(Boolean).join(' · ')}
          </p>
        </div>
        {student.photo ? (
          <img src={student.photo} alt="student" className="rc-photo" />
        ) : (
          <div className="rc-photo flex items-center justify-center bg-slate-100 text-slate-400 text-2xl font-semibold">
            {student.firstName[0]}
            {student.lastName[0]}
          </div>
        )}
      </div>
      <div className="text-center my-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider">Report Card · {exam.name}</h3>
        <p className="text-[10px] text-slate-500">
          {formatDate(exam.startDate, db.settings.dateFormat)} → {formatDate(exam.endDate, db.settings.dateFormat)} · Academic Session {session?.name ?? '—'}
        </p>
      </div>

      {/* Student details */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-1 text-sm mb-3 p-2 rounded border border-slate-200">
        <KV k="Student Name" v={fullName(student)} />
        <KV k="Admission No." v={student.admissionNo} />
        <KV k="Roll No." v={student.rollNo?.toString() ?? '—'} />
        <KV k="Class / Section" v={`${cls?.name ?? '—'} / ${sec?.name ?? '—'}`} />
        <KV k="Date of Birth" v={formatDate(student.dob, db.settings.dateFormat)} />
        <KV k="Gender" v={student.gender ? student.gender.charAt(0).toUpperCase() + student.gender.slice(1) : '—'} />
        <KV k="Father / Guardian" v={student.primaryGuardian?.name ?? '—'} />
        <KV k="Guardian Phone" v={student.primaryGuardian?.phone ?? '—'} />
        <KV k="Generated On" v={formatDate(generated, db.settings.dateFormat)} />
      </div>

      {/* Marks table */}
      <table className="table">
        <thead>
          <tr>
            <th style={{ width: '32%' }}>Subject</th>
            <th>Max</th>
            <th>Pass</th>
            <th>Obtained</th>
            <th>%</th>
            <th>Grade</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {report.subjectResults.map((r: any) => (
            <tr key={r.subject.id}>
              <td>
                <div className="font-medium">{r.subject.name}</div>
                <div className="text-[10px] text-slate-500 font-mono">{r.subject.code}</div>
              </td>
              <td className="font-mono">{r.cfg.maxMarks}</td>
              <td className="font-mono">{r.cfg.passMarks}</td>
              <td className="font-mono">{r.marks.absent ? 'AB' : r.marks.marksObtained}</td>
              <td className="font-mono">{r.marks.absent ? '—' : `${r.pct}%`}</td>
              <td>
                <span className={
                  'badge ' +
                  (r.grade === 'A+' || r.grade === 'A' ? 'badge-green' :
                    r.grade === 'B+' || r.grade === 'B' ? 'badge-blue' :
                    r.grade === 'C' || r.grade === 'D' ? 'badge-amber' :
                    r.grade === 'F' ? 'badge-red' : 'badge-slate')
                }>{r.grade}</span>
              </td>
              <td>
                {r.marks.absent ? <span className="badge-slate">Absent</span> :
                  r.passed ? <span className="badge-green">Pass</span> :
                  <span className="badge-red">Fail</span>}
              </td>
            </tr>
          ))}
          <tr className="bg-slate-50 font-semibold">
            <td>Total</td>
            <td className="font-mono">{report.totalMarks}</td>
            <td className="font-mono">—</td>
            <td className="font-mono">{report.obtainedMarks}</td>
            <td className="font-mono">{report.percentage}%</td>
            <td>
              <span className={
                'badge ' +
                (report.overallGrade === 'A+' || report.overallGrade === 'A' ? 'badge-green' :
                  report.overallGrade === 'B+' || report.overallGrade === 'B' ? 'badge-blue' :
                  report.overallGrade === 'C' || report.overallGrade === 'D' ? 'badge-amber' :
                  report.overallGrade === 'F' ? 'badge-red' : 'badge-slate')
              }>{report.overallGrade}</span>
            </td>
            <td>
              {report.failedCount === 0 && report.absentCount === 0 ? <span className="badge-green">Pass</span> :
                report.absentCount > 0 ? <span className="badge-amber">Partial</span> :
                <span className="badge-red">Fail</span>}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Attendance + Remarks */}
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
        <div className="rounded border border-slate-200 p-2">
          <div className="text-[10px] uppercase text-slate-500">Attendance (last 30 days)</div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs mt-1">
            <span>Total: <b>{report.attendance.total}</b></span>
            <span className="text-emerald-700">Present: <b>{report.attendance.present}</b></span>
            <span className="text-rose-700">Absent: <b>{report.attendance.absent}</b></span>
            <span className="text-amber-700">Late: <b>{report.attendance.late}</b></span>
            <span className="text-violet-700">Leave: <b>{report.attendance.leave}</b></span>
            <span className="text-sky-700">Half Day: <b>{report.attendance.halfDay}</b></span>
            <span className="text-slate-700">%: <b>{report.attendance.pct}%</b></span>
          </div>
        </div>
        <div className="rounded border border-slate-200 p-2">
          <div className="text-[10px] uppercase text-slate-500">Class Teacher Remarks</div>
          <div className="text-xs mt-1 text-slate-600">
            {report.percentage >= 75 && report.attendance.pct >= 90
              ? 'Outstanding performance. Keep up the excellent work!'
              : report.percentage >= 60
              ? 'Good performance. Aim higher next time.'
              : 'Needs improvement. Please focus on weak areas.'}
          </div>
        </div>
      </div>

      {/* Result line */}
      <div className="mt-3 rounded border-2 border-slate-300 p-2 text-center text-sm">
        <span className="text-[10px] uppercase text-slate-500 mr-2">Result:</span>
        {report.failedCount === 0 && report.absentCount === 0 ? (
          <b className="text-emerald-700">PROMOTED · {report.overallGrade} · {report.percentage}%</b>
        ) : report.absentCount > 0 ? (
          <b className="text-amber-700">PARTIAL · {report.absentCount} subject(s) absent</b>
        ) : (
          <b className="text-rose-700">NEEDS IMPROVEMENT · {report.failedCount} subject(s) failed</b>
        )}
      </div>

      {/* Signatures */}
      <div className="rc-signatures">
        <div>
          <div className="rc-sig-line">Class Teacher</div>
        </div>
        <div>
          <div className="rc-sig-line">Examination In-charge</div>
        </div>
        <div>
          <div className="rc-sig-line">Principal</div>
        </div>
        <div>
          <div className="rc-sig-line">Parent / Guardian</div>
        </div>
      </div>
    </div>
  )
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase text-slate-500">{k}</div>
      <div className="font-medium">{v}</div>
    </div>
  )
}
