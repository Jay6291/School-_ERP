import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Icon } from '@/components/Icons'
import { useDB, useActiveSession, useAuth, useAudit } from '@/store/useDB'
import { useToast } from '@/components/Toast'
import { fullName, formatDate } from '@/utils/format'
import { uid, nowISO } from '@/utils/id'
import { store } from '@/store/db'
import type { Mark, ExamSubjectConfig, DB } from '@/types'

export default function MarksPage() {
  const db = useDB()
  const active = useActiveSession()
  const audit = useAudit()
  const toast = useToast()
  const { user } = useAuth()
  const [params] = useSearchParams()
  const [examId, setExamId] = useState(params.get('exam') ?? '')
  const [classId, setClassId] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [editing, setEditing] = useState<Record<string, { marksObtained: number; absent: boolean }>>({})

  const sessionExams = useMemo(
    () => (active ? db.examinations.filter((e) => e.sessionId === active.id).sort((a, b) => b.startDate.localeCompare(a.startDate)) : []),
    [db.examinations, active],
  )

  useEffect(() => {
    if (!examId && sessionExams[0]) setExamId(sessionExams[0].id)
  }, [examId, sessionExams])

  const exam = examId ? sessionExams.find((e) => e.id === examId) : null

  const applicableClasses = useMemo(() => {
    if (!active) return []
    let list = db.classes
      .filter((c) => c.sessionId === active.id)
      .filter((c) => (exam?.classIds.length === 0 ? true : exam?.classIds.includes(c.id)))
    // Teacher scope: limit to classes where they teach (via classSubjects or class-teacher / section-teacher)
    if (user?.role === 'teacher' && user.id) {
      const teacherId = user.id
      const teacherClassIds = new Set<string>()
      db.classSubjects.filter((cs) => cs.teacherId === teacherId).forEach((cs) => teacherClassIds.add(cs.classId))
      db.classes.filter((c) => c.classTeacherId === teacherId).forEach((c) => teacherClassIds.add(c.id))
      db.sections.filter((s) => s.classTeacherId === teacherId).forEach((s) => teacherClassIds.add(s.classId))
      list = list.filter((c) => teacherClassIds.has(c.id))
    }
    return list.sort((a, b) => a.order - b.order)
  }, [db.classes, db.classSubjects, db.sections, active, exam, user])

  useEffect(() => {
    if (!classId && applicableClasses[0]) setClassId(applicableClasses[0].id)
  }, [classId, applicableClasses])

  const applicableSubjects = useMemo(() => {
    if (!classId || !examId) return []
    let list = db.examSubjectConfigs
      .filter((c) => c.examId === examId && c.classId === classId)
      .map((c) => {
        const subject = db.subjects.find((s) => s.id === c.subjectId)
        return subject ? { config: c, subject } : null
      })
      .filter((x): x is { config: ExamSubjectConfig; subject: NonNullable<typeof x>['subject'] } => x !== null)
    // Fallback: if no exam subject configs exist, use classSubjects for this
    // class (with a default config) so the dropdown is never empty.
    if (list.length === 0) {
      const csList = db.classSubjects.filter((cs) => cs.classId === classId)
      list = csList
        .map((cs) => {
          const subject = db.subjects.find((s) => s.id === cs.subjectId)
          if (!subject) return null
          return {
            config: {
              id: `tmp-${cs.id}`,
              examId,
              subjectId: subject.id,
              classId,
              maxMarks: subject.maxMarks,
              passMarks: subject.passMarks,
              examDate: new Date().toISOString().slice(0, 10),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            } as ExamSubjectConfig,
            subject,
          }
        })
        .filter((x): x is { config: ExamSubjectConfig; subject: NonNullable<typeof x>['subject'] } => x !== null)
    }
    // Teacher scope: limit to subjects they teach in this class
    if (user?.role === 'teacher' && user.id) {
      const teacherId = user.id
      const taughtSubjectIds = new Set(
        db.classSubjects.filter((cs) => cs.classId === classId && cs.teacherId === teacherId).map((cs) => cs.subjectId),
      )
      list = list.filter((s) => taughtSubjectIds.has(s.subject.id))
    }
    return list
  }, [db.examSubjectConfigs, db.subjects, db.classSubjects, examId, classId, user])

  useEffect(() => {
    if (!subjectId && applicableSubjects[0]) setSubjectId(applicableSubjects[0].subject.id)
  }, [subjectId, applicableSubjects])

  const config = applicableSubjects.find((s) => s.subject.id === subjectId)?.config
  const subject = applicableSubjects.find((s) => s.subject.id === subjectId)?.subject

  const students = useMemo(
    () =>
      active && classId
        ? db.students.filter((s) => s.sessionId === active.id && s.classId === classId).sort((a, b) => (a.rollNo ?? 999) - (b.rollNo ?? 999))
        : [],
    [db.students, active, classId],
  )

  const existingMarks = useMemo(
    () => db.marks.filter((m) => m.examId === examId && m.classId === classId && m.subjectId === subjectId),
    [db.marks, examId, classId, subjectId],
  )

  // Build edit state from existing marks
  useEffect(() => {
    if (!config) return
    const init: Record<string, { marksObtained: number; absent: boolean }> = {}
    students.forEach((s) => {
      const m = existingMarks.find((x) => x.studentId === s.id)
      init[s.id] = {
        marksObtained: m?.marksObtained ?? 0,
        absent: m?.absent ?? false,
      }
    })
    setEditing(init)
  }, [students, existingMarks, config?.id])

  function setMarks(studentId: string, marksObtained: number) {
    setEditing((p) => ({ ...p, [studentId]: { ...(p[studentId] ?? { marksObtained: 0, absent: false }), marksObtained } }))
  }
  function setAbsent(studentId: string, absent: boolean) {
    setEditing((p) => ({ ...p, [studentId]: { ...(p[studentId] ?? { marksObtained: 0, absent: false }), absent, marksObtained: absent ? 0 : (p[studentId]?.marksObtained ?? 0) } }))
  }

  function saveAll() {
    if (!exam || !config || !subject) {
      toast.push('Pick exam, class and subject first', 'error')
      return
    }
    if (exam.published) {
      toast.push('Cannot edit marks for a published exam.', 'error')
      return
    }
    const newMarks: Mark[] = []
    students.forEach((s) => {
      const e = editing[s.id]
      if (!e) return
      const max = config.maxMarks
      const safeMarks = Math.max(0, Math.min(max, Math.round(e.marksObtained || 0)))
      newMarks.push({
        id: uid('mk'),
        examId: exam.id,
        examSubjectConfigId: config.id,
        studentId: s.id,
        subjectId: subject.id,
        classId: classId,
        marksObtained: safeMarks,
        absent: e.absent,
        enteredBy: user?.id,
        createdAt: nowISO(),
        updatedAt: nowISO(),
      })
    })

    // Remove existing marks for this exam+class+subject, then add new ones
    const otherMarks = db.marks.filter((m) => !(m.examId === exam.id && m.classId === classId && m.subjectId === subject.id))
    store.setState((s: DB) => ({ ...s, marks: [...otherMarks, ...newMarks] }))
    audit.log(
      { action: 'create', entity: 'mark', entityLabel: `${exam.name} - ${subject.name}`, description: `Saved marks for ${students.length} students in ${subject.name}` },
      user,
    )
    toast.push(`Saved ${newMarks.length} marks`, 'success')
  }

  // Stats
  const stats = useMemo(() => {
    if (!config) return { entered: 0, total: students.length, present: 0, absent: 0, pass: 0, avg: 0, highest: 0, lowest: 0 }
    let entered = 0
    let present = 0
    let absent = 0
    let pass = 0
    let sum = 0
    let highest = 0
    let lowest = config.maxMarks
    students.forEach((s) => {
      const e = editing[s.id]
      if (!e) return
      entered++
      if (e.absent) {
        absent++
        return
      }
      present++
      const m = e.marksObtained
      sum += m
      if (m > highest) highest = m
      if (m < lowest) lowest = m
      if (m >= config.passMarks) pass++
    })
    return {
      entered,
      total: students.length,
      present,
      absent,
      pass,
      avg: present === 0 ? 0 : Math.round(sum / present),
      highest: present === 0 ? 0 : highest,
      lowest: present === 0 ? 0 : lowest,
    }
  }, [students, editing, config?.id])

  return (
    <Layout
      title="Marks Entry"
      subtitle="Enter exam marks per subject. Save once to write all students to the ledger."
      actions={
        <button className="btn-primary" onClick={saveAll} disabled={!config || students.length === 0}>
          <Icon.Check /> Save Marks
        </button>
      }
    >
      <div className="card mb-4 card-pad">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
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
            <label className="label">Class</label>
            <select className="input" value={classId} onChange={(e) => setClassId(e.target.value)} disabled={!exam}>
              <option value="">Select class</option>
              {applicableClasses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Subject</label>
            <select className="input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} disabled={!classId}>
              <option value="">Select subject</option>
              {applicableSubjects.map((s) => (
                <option key={s.subject.id} value={s.subject.id}>{s.subject.name}</option>
              ))}
            </select>
          </div>
          <div className="self-end text-sm text-slate-600">
            {exam && config && subject ? (
              <>
                <div className="text-xs text-slate-500">Exam</div>
                <div className="font-medium">{exam.name}</div>
                <div className="text-xs text-slate-500 mt-1">
                  Max: {config.maxMarks} · Pass: {config.passMarks} · {formatDate(config.examDate, db.settings.dateFormat)}
                  {exam.published && <span className="ml-2 badge-green">Published</span>}
                </div>
              </>
            ) : '—'}
          </div>
        </div>
      </div>

      {!exam || !classId || !subjectId ? (
        <div className="card card-pad text-center text-slate-500">Pick exam, class and subject to enter marks.</div>
      ) : students.length === 0 ? (
        <div className="card card-pad text-center text-slate-500">No students in this class.</div>
      ) : applicableSubjects.length === 0 ? (
        <div className="card card-pad text-center text-slate-500">
          <p>No subject configs for this exam/class yet.</p>
          <p className="text-xs mt-1">Go to Examinations and click <strong>Generate</strong> to create them.</p>
        </div>
      ) : (
        <>
          <div className="card card-pad mb-4">
            <div className="grid grid-cols-2 md:grid-cols-7 gap-3 text-xs">
              <Tile label="Students" value={stats.total} />
              <Tile label="Entered" value={`${stats.entered}/${stats.total}`} />
              <Tile label="Present" value={stats.present} accent="text-emerald-700" />
              <Tile label="Absent" value={stats.absent} accent="text-rose-700" />
              <Tile label="Pass" value={stats.pass} accent="text-emerald-700" />
              <Tile label="Avg" value={stats.avg} accent="text-brand-700" />
              <Tile label="Max / Min" value={stats.present === 0 ? '—' : `${stats.highest} / ${stats.lowest}`} />
            </div>
          </div>

          <div className="card card-pad overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Roll</th>
                  <th>Student</th>
                  <th>Marks (out of {config?.maxMarks})</th>
                  <th>Grade</th>
                  <th>Absent</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const e = editing[s.id] ?? { marksObtained: 0, absent: false }
                  const pct = config ? (e.marksObtained / config.maxMarks) * 100 : 0
                  const grade = !e.absent && config ? (pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : pct >= config.passMarks ? 'D' : 'F') : '—'
                  const passed = !e.absent && config && e.marksObtained >= config.passMarks
                  return (
                    <tr key={s.id}>
                      <td className="font-mono text-xs">{s.rollNo ?? '—'}</td>
                      <td className="text-sm">
                        <div className="font-medium">{fullName(s)}</div>
                        <div className="text-xs text-slate-500 font-mono">{s.admissionNo}</div>
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={config?.maxMarks ?? 100}
                          value={e.marksObtained}
                          onChange={(ev) => setMarks(s.id, Number(ev.target.value))}
                          disabled={e.absent || exam?.published}
                          className={'input input-sm w-24 font-mono ' + (passed ? '' : !e.absent ? 'input-error' : '')}
                        />
                        <span className="ml-2 text-xs text-slate-500">/ {config?.maxMarks}</span>
                      </td>
                      <td>
                        <span className={
                          'badge ' +
                          (grade === 'A+' || grade === 'A' ? 'badge-green' :
                            grade === 'B+' || grade === 'B' ? 'badge-blue' :
                            grade === 'C' ? 'badge-amber' :
                            grade === 'D' ? 'badge-amber' :
                            grade === 'F' ? 'badge-red' : 'badge-slate')
                        }>{grade}</span>
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={e.absent}
                          onChange={(ev) => setAbsent(s.id, ev.target.checked)}
                          disabled={exam?.published}
                          className="h-4 w-4 rounded border-slate-300 text-rose-600"
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Layout>
  )
}

function Tile({ label, value, accent }: { label: string; value: any; accent?: string }) {
  return (
    <div className="rounded border border-slate-200 bg-white p-2 px-3">
      <div className="text-[10px] uppercase text-slate-500">{label}</div>
      <div className={'font-semibold ' + (accent ?? 'text-slate-800')}>{value}</div>
    </div>
  )
}
