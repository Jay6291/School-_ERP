import { useMemo, useState } from 'react'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useActiveSession } from '@/store/useDB'
import { fullName, formatDate } from '@/utils/format'
import { printElement, downloadElementAsPdf, downloadElementAsHtml } from '@/utils/print'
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

    // Highest / lowest / rank
    const classStudents = db.students
      .filter((s) => s.sessionId === student.sessionId && s.classId === student.classId)
    const allPcts = classStudents
      .map((s) => {
        const sm = db.marks.filter((m) => m.examId === ex.id && m.studentId === s.id && !m.absent)
        const st = sm.reduce((a, c) => a + c.marksObtained, 0)
        const mx = sm.reduce((a, c) => {
          const cfg = db.examSubjectConfigs.find((cc) => cc.id === c.examSubjectConfigId)
          return a + (cfg?.maxMarks ?? 0)
        }, 0)
        return { id: s.id, pct: mx === 0 ? 0 : Math.round((st / mx) * 100) }
      })
      .sort((a, b) => b.pct - a.pct)
    const myRank = allPcts.findIndex((p) => p.id === student.id) + 1
    const totalClassmates = allPcts.length
    const highest = allPcts[0]?.pct ?? 0
    const lowest = allPcts[allPcts.length - 1]?.pct ?? 0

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
      rank: myRank,
      totalClassmates,
      highest,
      lowest,
    }
  }

  return (
    <Layout
      title="Report Cards"
      subtitle="Generate per-student report cards from marks and attendance. Print or download as PDF."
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
            const filenameBase = `ReportCard_${student.admissionNo}_${exam.name.replace(/[^a-z0-9]+/gi, '_')}`
            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="text-sm text-slate-600">
                    <b>Report card preview</b> — Print-ready A4 layout.
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-primary btn-sm" onClick={() => printElement('report-card-print', `Report — ${fullName(student)}`)}>
                      <Icon.Print /> Print
                    </button>
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => downloadElementAsPdf('report-card-print', `${filenameBase}.pdf`)}
                      title="Save as PDF (uses browser print-to-PDF — pick 'Save as PDF' as the printer)"
                    >
                      <Icon.Export /> Save PDF
                    </button>
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => downloadElementAsHtml('report-card-print', `${filenameBase}.html`, `Report — ${fullName(student)}`)}
                    >
                      <Icon.Import /> HTML
                    </button>
                  </div>
                </div>

                <div id="report-card-print" className="bg-white">
                  <ReportCardView student={student} exam={exam} report={r} db={db} />
                </div>
              </div>
            )
          })()
        )
      ) : (
        <ClassReportGrid
          exam={exam}
          students={students}
          buildReport={buildReport}
          db={db}
          onDownload={(s) => {
            setStudentId(s.id)
            setView('student')
          }}
        />
      )}
    </Layout>
  )
}

function ClassReportGrid({
  exam,
  students,
  buildReport,
  db,
  onDownload,
}: {
  exam: Examination
  students: Student[]
  buildReport: (s: Student, e: Examination) => any
  db: DB
  onDownload: (s: Student) => void
}) {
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
                    <th>Rank</th>
                    <th>Roll</th>
                    <th>Student</th>
                    <th>Total Marks</th>
                    <th>Obtained</th>
                    <th>%</th>
                    <th>Grade</th>
                    <th>Pass/Fail</th>
                    <th>Attendance</th>
                    <th>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {list
                    .map((s) => ({ s, r: buildReport(s, exam) }))
                    .sort((a, b) => b.r.percentage - a.r.percentage)
                    .map(({ s, r }, i) => (
                      <tr key={s.id}>
                        <td className="font-mono">
                          {i + 1}
                          {i === 0 && <span className="ml-1 text-amber-500">★</span>}
                        </td>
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
                        <td>
                          <button className="btn-secondary btn-sm" onClick={() => onDownload(s)}>
                            <Icon.Export />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Premium, modern, print-friendly report card.
 *  - Print-only when window.print() is invoked (uses @media print)
 *  - Two-column marks + summary
 *  - Rank / Highest / Lowest / Avg
 *  - A4 page size, 10mm margins, A-grade typography
 */
function ReportCardView({ student, exam, report, db }: { student: Student; exam: Examination; report: any; db: DB }) {
  const cls = db.classes.find((c) => c.id === student.classId)
  const sec = db.sections.find((s) => s.id === student.sectionId)
  const session = db.sessions.find((s) => s.id === student.sessionId)
  const generated = new Date().toISOString().slice(0, 10)
  const fullAddr = [db.settings.address.line1, db.settings.address.line2, db.settings.address.city, db.settings.address.state, db.settings.address.pincode]
    .filter(Boolean)
    .join(', ')

  const resultLine =
    report.failedCount === 0 && report.absentCount === 0
      ? { text: 'PROMOTED', color: '#047857' }
      : report.absentCount > 0
      ? { text: 'PARTIAL · SOME ABSENT', color: '#b45309' }
      : { text: 'NEEDS IMPROVEMENT', color: '#b91c1c' }

  return (
    <div className="rc-card">
      {/* Decorative top band */}
      <div className="rc-topband">
        <div className="rc-topband-strip" />
        <div className="rc-topband-strip" />
        <div className="rc-topband-strip" />
      </div>

      {/* Header */}
      <div className="rc-header">
        {db.settings.logoDataUrl ? (
          <img src={db.settings.logoDataUrl} alt="logo" className="rc-logo" />
        ) : (
          <div className="rc-logo-fallback">{db.settings.name.slice(0, 1).toUpperCase()}</div>
        )}
        <div className="rc-school">
          <div className="rc-school-name">{db.settings.name}</div>
          {fullAddr && <div className="rc-school-addr">{fullAddr}</div>}
          <div className="rc-school-meta">
            {[db.settings.phone, db.settings.email, db.settings.website].filter(Boolean).join(' · ')}
          </div>
        </div>
        {student.photo ? (
          <img src={student.photo} alt="student" className="rc-photo" />
        ) : (
          <div className="rc-photo-fallback">
            {student.firstName[0]}
            {student.lastName[0]}
          </div>
        )}
      </div>

      {/* Title bar */}
      <div className="rc-titlebar">
        <div className="rc-title">REPORT CARD</div>
        <div className="rc-subtitle">
          {exam.name} · {formatDate(exam.startDate, db.settings.dateFormat)} → {formatDate(exam.endDate, db.settings.dateFormat)} · Academic Session {session?.name ?? '—'}
        </div>
      </div>

      {/* Student info + quick stats */}
      <div className="rc-info">
        <div className="rc-info-grid">
          <KV k="Student Name" v={fullName(student)} big />
          <KV k="Admission No." v={student.admissionNo} mono />
          <KV k="Roll No." v={student.rollNo?.toString() ?? '—'} mono />
          <KV k="Class / Section" v={`${cls?.name ?? '—'} / ${sec?.name ?? '—'}`} />
          <KV k="Date of Birth" v={formatDate(student.dob, db.settings.dateFormat)} />
          <KV k="Gender" v={student.gender ? student.gender.charAt(0).toUpperCase() + student.gender.slice(1) : '—'} />
          <KV k="Father / Guardian" v={student.primaryGuardian?.name ?? '—'} />
          <KV k="Guardian Phone" v={student.primaryGuardian?.phone ?? '—'} mono />
          <KV k="Generated On" v={formatDate(generated, db.settings.dateFormat)} />
        </div>
        <div className="rc-quickstats">
          <QuickStat label="Percentage" value={`${report.percentage}%`} accent="#2563eb" />
          <QuickStat label="Grade" value={report.overallGrade} accent="#0f766e" />
          <QuickStat label="Class Rank" value={`${report.rank} / ${report.totalClassmates}`} accent="#7c3aed" />
          <QuickStat label="Attendance" value={`${report.attendance.pct}%`} accent="#059669" />
        </div>
      </div>

      {/* Marks table */}
      <div className="rc-section-title">Scholastic Areas</div>
      <table className="rc-marks">
        <thead>
          <tr>
            <th className="text-left">Subject</th>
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
                <div className="rc-subj">{r.subject.name}</div>
                <div className="rc-subj-code">{r.subject.code}</div>
              </td>
              <td className="rc-num">{r.cfg.maxMarks}</td>
              <td className="rc-num">{r.cfg.passMarks}</td>
              <td className="rc-num rc-strong">{r.marks.absent ? 'AB' : r.marks.marksObtained}</td>
              <td className="rc-num">{r.marks.absent ? '—' : `${r.pct}%`}</td>
              <td><span className={'rc-pill rc-pill-' + (r.grade === 'A+' || r.grade === 'A' ? 'green' : r.grade === 'B+' || r.grade === 'B' ? 'blue' : r.grade === 'C' || r.grade === 'D' ? 'amber' : 'red')}>{r.grade}</span></td>
              <td>
                {r.marks.absent ? <span className="rc-pill rc-pill-slate">Absent</span> :
                  r.passed ? <span className="rc-pill rc-pill-green">Pass</span> :
                  <span className="rc-pill rc-pill-red">Fail</span>}
              </td>
            </tr>
          ))}
          <tr className="rc-totalrow">
            <td className="rc-strong">Total</td>
            <td className="rc-num rc-strong">{report.totalMarks}</td>
            <td className="rc-num">—</td>
            <td className="rc-num rc-strong">{report.obtainedMarks}</td>
            <td className="rc-num rc-strong">{report.percentage}%</td>
            <td><span className={'rc-pill rc-pill-' + (report.overallGrade === 'A+' || report.overallGrade === 'A' ? 'green' : report.overallGrade === 'B+' || report.overallGrade === 'B' ? 'blue' : report.overallGrade === 'C' || report.overallGrade === 'D' ? 'amber' : 'red')}>{report.overallGrade}</span></td>
            <td>
              {report.failedCount === 0 && report.absentCount === 0 ? <span className="rc-pill rc-pill-green">Pass</span> :
                report.absentCount > 0 ? <span className="rc-pill rc-pill-amber">Partial</span> :
                <span className="rc-pill rc-pill-red">Fail</span>}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Stats row: class comparison */}
      <div className="rc-compgrid">
        <MiniCard label="Class Highest" value={`${report.highest}%`} />
        <MiniCard label="Class Lowest" value={`${report.lowest}%`} />
        <MiniCard label="Subjects Passed" value={`${report.passedCount} / ${report.passedCount + report.failedCount}`} />
        <MiniCard label="Absent in" value={`${report.absentCount} subj.`} />
      </div>

      {/* Attendance + remarks */}
      <div className="rc-lowergrid">
        <div className="rc-cardbox">
          <div className="rc-cardbox-title">Attendance (last 30 days)</div>
          <div className="rc-attgrid">
            <span>Total: <b>{report.attendance.total}</b></span>
            <span className="text-emerald-700">Present: <b>{report.attendance.present}</b></span>
            <span className="text-rose-700">Absent: <b>{report.attendance.absent}</b></span>
            <span className="text-amber-700">Late: <b>{report.attendance.late}</b></span>
            <span className="text-violet-700">Leave: <b>{report.attendance.leave}</b></span>
            <span className="text-sky-700">Half-day: <b>{report.attendance.halfDay}</b></span>
            <span className="rc-attpct">%: <b>{report.attendance.pct}%</b></span>
          </div>
        </div>
        <div className="rc-cardbox">
          <div className="rc-cardbox-title">Class Teacher Remarks</div>
          <div className="rc-remarks">
            {report.percentage >= 75 && report.attendance.pct >= 90
              ? 'Outstanding performance. Keep up the excellent work!'
              : report.percentage >= 60
              ? 'Good performance. Aim higher next time.'
              : 'Needs improvement. Please focus on weak areas.'}
          </div>
        </div>
      </div>

      {/* Result line */}
      <div className="rc-resultbar">
        <span className="rc-resultbar-label">Result:</span>
        <b style={{ color: resultLine.color }}>{resultLine.text}</b>
        <span className="rc-resultbar-pct">· {report.percentage}% · {report.overallGrade}</span>
      </div>

      {/* Signatures */}
      <div className="rc-signatures">
        <div><div className="rc-sig-line">Class Teacher</div></div>
        <div><div className="rc-sig-line">Examination In-charge</div></div>
        <div><div className="rc-sig-line">Principal</div></div>
        <div><div className="rc-sig-line">Parent / Guardian</div></div>
      </div>

      <div className="rc-footer">Generated by Navy Children School ERP · {formatDate(generated, db.settings.dateFormat)}</div>
    </div>
  )
}

function KV({ k, v, big, mono }: { k: string; v: string; big?: boolean; mono?: boolean }) {
  return (
    <div>
      <div className="rc-kv-k">{k}</div>
      <div className={'rc-kv-v ' + (big ? 'rc-kv-v-lg ' : '') + (mono ? 'rc-kv-mono ' : '')}>{v}</div>
    </div>
  )
}

function QuickStat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="rc-qs">
      <div className="rc-qs-label">{label}</div>
      <div className="rc-qs-value" style={{ color: accent }}>{value}</div>
    </div>
  )
}

function MiniCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rc-mini">
      <div className="rc-mini-label">{label}</div>
      <div className="rc-mini-value">{value}</div>
    </div>
  )
}
