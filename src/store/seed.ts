import type { DB, SchoolClass, Section, Staff, DayOfWeek } from '@/types'
import { uid } from '@/utils/id'

/**
 * Initial seed data — only used when localStorage is empty.
 * All values are editable by the admin through the UI.
 */
export function buildSeed(): DB {
  const now = new Date()
  const iso = (d: Date) => d.toISOString()

  // Sessions
  const sessionA = {
    id: uid('sess'),
    name: '2025-2026',
    startDate: '2025-04-01',
    endDate: '2026-03-31',
    active: false,
    archived: false,
    remarks: 'Last session',
    createdAt: iso(now),
    updatedAt: iso(now),
  }
  const sessionB = {
    id: uid('sess'),
    name: '2026-2027',
    startDate: '2026-04-01',
    endDate: '2027-03-31',
    active: true,
    archived: false,
    remarks: 'Current session',
    createdAt: iso(now),
    updatedAt: iso(now),
  }
  const sessionC = {
    id: uid('sess'),
    name: '2027-2028',
    startDate: '2027-04-01',
    endDate: '2028-03-31',
    active: false,
    archived: false,
    remarks: 'Upcoming session',
    createdAt: iso(now),
    updatedAt: iso(now),
  }

  // Classes for current session — admin can edit/add/remove
  const classNames: Array<{ name: string; level: string; capacity: number }> = [
    { name: 'Pre-Nursery', level: 'Pre-Primary', capacity: 25 },
    { name: 'Nursery', level: 'Pre-Primary', capacity: 25 },
    { name: 'LKG', level: 'Pre-Primary', capacity: 30 },
    { name: 'UKG', level: 'Pre-Primary', capacity: 30 },
    { name: '1', level: 'Primary', capacity: 30 },
    { name: '2', level: 'Primary', capacity: 30 },
    { name: '3', level: 'Primary', capacity: 30 },
    { name: '4', level: 'Middle', capacity: 32 },
    { name: '5', level: 'Middle', capacity: 32 },
    { name: '6', level: 'Middle', capacity: 32 },
    { name: '7', level: 'Middle', capacity: 32 },
    { name: '8', level: 'Senior', capacity: 35 },
    { name: '9', level: 'Senior', capacity: 35 },
    { name: '10', level: 'Senior', capacity: 35 },
    { name: '11', level: 'Higher Secondary', capacity: 30 },
    { name: '12', level: 'Higher Secondary', capacity: 30 },
  ]

  const classes: SchoolClass[] = classNames.map((c, i) => ({
    id: uid('cls'),
    sessionId: sessionB.id,
    order: i + 1,
    name: c.name,
    level: c.level,
    capacity: c.capacity,
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }))

  // Sections — A, B for each class (admin can add/remove/rename)
  const sections: Section[] = classes.flatMap((cls) =>
    ['A', 'B'].map((s) => ({
      id: uid('sec'),
      sessionId: sessionB.id,
      classId: cls.id,
      name: s,
      capacity: Math.floor(cls.capacity / 2),
      active: true,
      createdAt: iso(now),
      updatedAt: iso(now),
    })),
  )

  // Sample students
  const sampleNames: Array<[string, string, string, 'male' | 'female']> = [
    ['Aarav', 'Kumar', 'Sharma', 'male'],
    ['Anaya', '', 'Verma', 'female'],
    ['Vihaan', '', 'Patel', 'male'],
    ['Diya', '', 'Iyer', 'female'],
    ['Arjun', '', 'Reddy', 'male'],
    ['Saanvi', '', 'Nair', 'female'],
    ['Reyansh', '', 'Singh', 'male'],
    ['Aadhya', '', 'Kapoor', 'female'],
    ['Krishna', '', 'Mehta', 'male'],
    ['Ishita', '', 'Joshi', 'female'],
    ['Rohan', '', 'Das', 'male'],
    ['Priya', '', 'Bose', 'female'],
  ]

  const students = sampleNames.map(([first, middle, last, gender], idx) => {
    const cls = classes[idx % classes.length]
    const sec = sections.filter((s) => s.classId === cls.id)[idx % 2]
    const dobYear = 2020 - (idx % 4) - (cls.order <= 4 ? 4 : 0)
    return {
      id: uid('stu'),
      admissionNo: `NCS-${String(idx + 1).padStart(4, '0')}`,
      sessionId: sessionB.id,
      classId: cls.id,
      sectionId: sec.id,
      rollNo: (idx % 25) + 1,
      firstName: first,
      middleName: middle || undefined,
      lastName: last,
      gender,
      dob: `${dobYear}-${String(((idx * 3) % 12) + 1).padStart(2, '0')}-${String(
        ((idx * 5) % 27) + 1,
      ).padStart(2, '0')}`,
      bloodGroup: ['A+', 'B+', 'O+', 'AB+', 'A-', 'O-'][idx % 6],
      nationality: 'Indian',
      religion: ['Hindu', 'Muslim', 'Christian', 'Sikh'][idx % 4],
      category: 'General',
      email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
      phone: `98${String(10000000 + idx).slice(-8)}`,
      address: {
        line1: `${idx + 12}, Ward Street`,
        city: 'Visakhapatnam',
        state: 'Andhra Pradesh',
        pincode: '530001',
        country: 'India',
      },
      primaryGuardian: {
        relation: (idx % 2 === 0 ? 'father' : 'mother') as 'father' | 'mother' | 'guardian',
        name: `Parent of ${first}`,
        phone: `98${String(20000000 + idx).slice(-8)}`,
        email: `parent.${first.toLowerCase()}@example.com`,
        occupation: ['Service', 'Business', 'Defence', 'Doctor'][idx % 4],
      },
      admissionDate: sessionB.startDate,
      status: 'active' as const,
      documents: [],
      createdAt: iso(now),
      updatedAt: iso(now),
    }
  })

  // Departments
  const departmentDefs = [
    { name: 'Mathematics', code: 'MATH' },
    { name: 'Sciences', code: 'SCI' },
    { name: 'Languages', code: 'LANG' },
    { name: 'Social Studies', code: 'SST' },
    { name: 'Computer Science', code: 'CS' },
    { name: 'Physical Education', code: 'PE' },
    { name: 'Arts & Music', code: 'ART' },
    { name: 'Administration', code: 'ADMIN' },
    { name: 'Accounts', code: 'ACCT' },
    { name: 'Support', code: 'SUP' },
  ]
  const departments = departmentDefs.map((d) => ({
    id: uid('dept'),
    ...d,
    description: `${d.name} department`,
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }))
  const dept = (code: string) => departments.find((d) => d.code === code)!

  // Designations
  const designationDefs = [
    { title: 'Principal', level: 1, category: 'admin' as const },
    { title: 'Vice Principal', level: 2, category: 'admin' as const },
    { title: 'PGT (Post Graduate Teacher)', level: 3, category: 'teaching' as const },
    { title: 'TGT (Trained Graduate Teacher)', level: 4, category: 'teaching' as const },
    { title: 'PRT (Primary Teacher)', level: 5, category: 'teaching' as const },
    { title: 'NTT (Nursery Teacher Trainer)', level: 6, category: 'teaching' as const },
    { title: 'Computer Teacher', level: 7, category: 'teaching' as const },
    { title: 'PT Instructor', level: 8, category: 'teaching' as const },
    { title: 'Art Teacher', level: 9, category: 'teaching' as const },
    { title: 'Music Teacher', level: 10, category: 'teaching' as const },
    { title: 'Librarian', level: 11, category: 'support' as const },
    { title: 'Lab Assistant', level: 12, category: 'support' as const },
    { title: 'Accountant', level: 13, category: 'admin' as const },
    { title: 'Office Assistant', level: 14, category: 'admin' as const },
    { title: 'Receptionist', level: 15, category: 'admin' as const },
    { title: 'Driver', level: 16, category: 'driver' as const },
    { title: 'Aaya / Helper', level: 17, category: 'helper' as const },
    { title: 'Peon', level: 18, category: 'helper' as const },
  ]
  const designations = designationDefs.map((d) => ({
    id: uid('des'),
    ...d,
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }))
  const des = (title: string) => designations.find((d) => d.title === title)!

  // Sample staff
  const staffDefs = [
    { first: 'Rajesh', middle: 'Kumar', last: 'Sharma', gender: 'male' as const, dept: 'ADMIN', des: 'Principal', phone: '9876500001', salary: 95000 },
    { first: 'Sunita', middle: '', last: 'Verma', gender: 'female' as const, dept: 'ADMIN', des: 'Vice Principal', phone: '9876500002', salary: 80000 },
    { first: 'Anand', middle: '', last: 'Iyer', gender: 'male' as const, dept: 'MATH', des: 'PGT (Post Graduate Teacher)', phone: '9876500003', salary: 65000 },
    { first: 'Priya', middle: '', last: 'Nair', gender: 'female' as const, dept: 'SCI', des: 'PGT (Post Graduate Teacher)', phone: '9876500004', salary: 65000 },
    { first: 'Suresh', middle: '', last: 'Reddy', gender: 'male' as const, dept: 'MATH', des: 'TGT (Trained Graduate Teacher)', phone: '9876500005', salary: 48000 },
    { first: 'Lakshmi', middle: '', last: 'Bose', gender: 'female' as const, dept: 'LANG', des: 'TGT (Trained Graduate Teacher)', phone: '9876500006', salary: 48000 },
    { first: 'Mohan', middle: '', last: 'Patel', gender: 'male' as const, dept: 'SST', des: 'TGT (Trained Graduate Teacher)', phone: '9876500007', salary: 48000 },
    { first: 'Geeta', middle: '', last: 'Joshi', gender: 'female' as const, dept: 'SCI', des: 'TGT (Trained Graduate Teacher)', phone: '9876500008', salary: 48000 },
    { first: 'Ramesh', middle: '', last: 'Kapoor', gender: 'male' as const, dept: 'LANG', des: 'PRT (Primary Teacher)', phone: '9876500009', salary: 38000 },
    { first: 'Anita', middle: '', last: 'Mehta', gender: 'female' as const, dept: 'MATH', des: 'PRT (Primary Teacher)', phone: '9876500010', salary: 38000 },
    { first: 'Kavita', middle: '', last: 'Das', gender: 'female' as const, dept: 'ADMIN', des: 'NTT (Nursery Teacher Trainer)', phone: '9876500011', salary: 32000 },
    { first: 'Vinod', middle: '', last: 'Singh', gender: 'male' as const, dept: 'CS', des: 'Computer Teacher', phone: '9876500012', salary: 55000 },
    { first: 'Sandeep', middle: '', last: 'Khan', gender: 'male' as const, dept: 'PE', des: 'PT Instructor', phone: '9876500013', salary: 35000 },
    { first: 'Reena', middle: '', last: 'Roy', gender: 'female' as const, dept: 'ART', des: 'Art Teacher', phone: '9876500014', salary: 40000 },
    { first: 'Arjun', middle: '', last: 'Menon', gender: 'male' as const, dept: 'ART', des: 'Music Teacher', phone: '9876500015', salary: 40000 },
    { first: 'Savita', middle: '', last: 'Pillai', gender: 'female' as const, dept: 'SUP', des: 'Librarian', phone: '9876500016', salary: 30000 },
    { first: 'Mahesh', middle: '', last: 'Yadav', gender: 'male' as const, dept: 'ADMIN', des: 'Accountant', phone: '9876500017', salary: 42000 },
    { first: 'Pooja', middle: '', last: 'Rao', gender: 'female' as const, dept: 'ADMIN', des: 'Office Assistant', phone: '9876500018', salary: 22000 },
    { first: 'Kiran', middle: '', last: 'Devi', gender: 'female' as const, dept: 'ADMIN', des: 'Receptionist', phone: '9876500019', salary: 22000 },
    { first: 'Ravi', middle: '', last: 'Kumar', gender: 'male' as const, dept: 'SUP', des: 'Driver', phone: '9876500020', salary: 20000 },
  ]

  const staff: Staff[] = staffDefs.map((s, idx) => {
    const joinYear = 2018 + (idx % 7)
    return {
      id: uid('stf'),
      employeeId: `NCS-EMP-${String(idx + 1).padStart(4, '0')}`,
      firstName: s.first,
      middleName: s.middle || undefined,
      lastName: s.last,
      gender: s.gender,
      dob: `${1980 + (idx % 18)}-${String((idx % 12) + 1).padStart(2, '0')}-${String(((idx * 7) % 27) + 1).padStart(2, '0')}`,
      bloodGroup: ['A+', 'B+', 'O+', 'AB+', 'A-', 'O-'][idx % 6],
      nationality: 'Indian',
      religion: ['Hindu', 'Muslim', 'Christian', 'Sikh'][idx % 4],
      email: `${s.first.toLowerCase()}.${s.last.toLowerCase()}@navychildren.edu.in`,
      phone: s.phone,
      aadhaar: String(100000000000 + idx * 7919).slice(0, 12),
      address: {
        line1: `${idx + 5}, Service Colony`,
        city: 'Visakhapatnam',
        state: 'Andhra Pradesh',
        pincode: '530014',
        country: 'India',
      },
      departmentId: dept(s.dept).id,
      designationId: des(s.des).id,
      dateOfJoining: `${joinYear}-06-${String((idx % 28) + 1).padStart(2, '0')}`,
      employmentType: (idx % 5 === 0 ? 'contract' : 'permanent') as 'contract' | 'permanent',
      basicSalary: s.salary,
      hra: Math.round(s.salary * 0.2),
      otherAllowances: Math.round(s.salary * 0.05),
      qualifications: [
        {
          id: uid('qual'),
          degree: idx % 3 === 0 ? 'M.Sc.' : idx % 3 === 1 ? 'M.A.' : 'B.Ed.',
          institution: ['Andhra University', 'Osmania University', 'Delhi University', 'IIT Madras'][idx % 4],
          yearOfPassing: 2005 + (idx % 15),
          percentage: 60 + (idx % 30),
          specialization: idx % 2 === 0 ? 'Subject Specialist' : 'Education',
        },
      ],
      experience: idx > 5
        ? [
            {
              id: uid('exp'),
              organization: ['Delhi Public School', 'KV School', 'Army Public School', 'Sainik School'][idx % 4],
              role: ['TGT', 'PRT', 'PGT', 'Lecturer'][idx % 4],
              from: `${2005 + (idx % 10)}-07-01`,
              to: `${2010 + (idx % 8)}-05-31`,
              remarks: 'Teaching experience',
            },
          ]
        : [],
      bank:
        idx % 3 === 0
          ? {
              accountName: `${s.first} ${s.last}`,
              accountNumber: String(50000000000 + idx * 1234).slice(0, 12),
              ifsc: 'SBIN0001234',
              bankName: 'SBI',
              branch: 'Visakhapatnam',
            }
          : undefined,
      emergency:
        idx % 2 === 0
          ? {
              name: `Spouse of ${s.first}`,
              phone: `99${String(60000000 + idx).slice(-8)}`,
              relation: 'Spouse',
            }
          : undefined,
      status: 'active' as const,
      documents: [],
      createdAt: iso(now),
      updatedAt: iso(now),
    }
  })

  // Wire staff as class teacher of first few classes
  const teachingStaff = staff.filter((s) => {
    const d = designations.find((x) => x.id === s.designationId)
    return d?.category === 'teaching'
  })
  classes.forEach((c, i) => {
    c.classTeacherId = teachingStaff[i % teachingStaff.length]?.id
  })
  // Also assign to sections
  sections.forEach((sec, i) => {
    sec.classTeacherId = teachingStaff[i % teachingStaff.length]?.id
  })

  // User + credentials
  const adminUser = {
    id: uid('usr'),
    username: 'admin',
    name: 'School Admin',
    role: 'super_admin' as const,
    email: 'admin@navychildren.edu.in',
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }
  const receptionUser = {
    id: uid('usr'),
    username: 'reception',
    name: 'Reception Desk',
    role: 'reception' as const,
    email: 'reception@navychildren.edu.in',
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }

  // ============================================================
  // FINANCE SEED
  // ============================================================

  // Fee Heads
  const feeHeadDefs = [
    { name: 'Tuition Fee', code: 'TUI', category: 'tuition' as const, frequency: 'monthly' as const, defaultAmount: 2500, description: 'Monthly tuition' },
    { name: 'Admission Fee', code: 'ADM', category: 'admission' as const, frequency: 'one_time' as const, defaultAmount: 5000, description: 'One-time admission' },
    { name: 'Exam Fee', code: 'EXM', category: 'exam' as const, frequency: 'quarterly' as const, defaultAmount: 600, description: 'Quarterly exam' },
    { name: 'Computer Lab', code: 'LAB-CS', category: 'computer' as const, frequency: 'monthly' as const, defaultAmount: 300, description: 'Computer lab access' },
    { name: 'Science Lab', code: 'LAB-SC', category: 'lab' as const, frequency: 'monthly' as const, defaultAmount: 200, description: 'Science lab' },
    { name: 'Library', code: 'LIB', category: 'library' as const, frequency: 'annual' as const, defaultAmount: 800, description: 'Annual library' },
    { name: 'Sports & Activities', code: 'SPT', category: 'sports' as const, frequency: 'annual' as const, defaultAmount: 1200, description: 'Annual sports' },
    { name: 'Development Fund', code: 'DEV', category: 'development' as const, frequency: 'annual' as const, defaultAmount: 2500, description: 'Infrastructure development' },
    { name: 'Transport', code: 'TRN', category: 'transport' as const, frequency: 'monthly' as const, defaultAmount: 1500, description: 'School bus' },
    { name: 'Activity / Workshop', code: 'ACT', category: 'activity' as const, frequency: 'half_yearly' as const, defaultAmount: 500, description: 'Half-yearly activities' },
  ]
  const feeHeads: any[] = feeHeadDefs.map((h) => ({
    id: uid('fh'),
    ...h,
    taxType: 'none' as const,
    taxPercent: 0,
    refundable: h.category === 'admission' || h.category === 'development' ? false : true,
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }))
  const fh = (code: string) => feeHeads.find((h) => h.code === code)!

  // Fee Structures — 3 categories
  const structureDefs = [
    {
      name: 'Pre-Primary Monthly',
      desc: 'LKG, UKG, Nursery — Tuition + Activity',
      target: ['LKG', 'UKG', 'Nursery', 'Pre-Nursery'] as string[],
      items: [
        { feeHeadId: fh('TUI').id, amount: 2000, dueDay: 10 },
        { feeHeadId: fh('SPT').id, amount: 1000 },
        { feeHeadId: fh('LIB').id, amount: 500 },
      ],
      lateFinePerDay: 5,
      lateFineGraceDays: 10,
    },
    {
      name: 'Primary Monthly',
      desc: 'Class 1-5 — Tuition + Computer + Library',
      target: ['1', '2', '3', '4', '5'] as string[],
      items: [
        { feeHeadId: fh('TUI').id, amount: 2500, dueDay: 10 },
        { feeHeadId: fh('LAB-CS').id, amount: 300 },
        { feeHeadId: fh('LIB').id, amount: 800 },
        { feeHeadId: fh('SPT').id, amount: 1200 },
      ],
      lateFinePerDay: 5,
      lateFineGraceDays: 10,
    },
    {
      name: 'Secondary & Senior Secondary',
      desc: 'Class 6-12 — Tuition + Lab + Library + Exam',
      target: ['6', '7', '8', '9', '10', '11', '12'] as string[],
      items: [
        { feeHeadId: fh('TUI').id, amount: 3500, dueDay: 10 },
        { feeHeadId: fh('LAB-CS').id, amount: 400 },
        { feeHeadId: fh('LAB-SC').id, amount: 300 },
        { feeHeadId: fh('LIB').id, amount: 1000 },
        { feeHeadId: fh('EXM').id, amount: 800 },
      ],
      lateFinePerDay: 10,
      lateFineGraceDays: 7,
    },
  ]
  const feeStructures = structureDefs.map((s) => {
    const targetIds = classes
      .filter((c) => c.sessionId === sessionB.id && s.target.includes(c.name))
      .map((c) => c.id)
    return {
      id: uid('fs'),
      name: s.name,
      description: s.desc,
      sessionId: sessionB.id,
      targetClassIds: targetIds,
      items: s.items,
      lateFinePerDay: s.lateFinePerDay,
      lateFineGraceDays: s.lateFineGraceDays,
      active: true,
      createdAt: iso(now),
      updatedAt: iso(now),
    }
  })

  // Auto-create class-level assignments
  const feeAssignments = feeStructures.flatMap((s) =>
    s.targetClassIds.map((cid) => ({
      id: uid('fa'),
      sessionId: sessionB.id,
      scope: 'class' as const,
      classId: cid,
      structureId: s.id,
      effectiveFromMonth: 4,
      notes: 'Auto-assigned from seed',
      active: true,
      createdAt: iso(now),
      updatedAt: iso(now),
    })),
  )

  // Auto-generate ledger for current session (last 2 months + current)
  const monthLabels: string[] = []
  const today = new Date()
  for (let m = 2; m >= 0; m--) {
    const d = new Date(today.getFullYear(), today.getMonth() - m, 1)
    monthLabels.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }

  const feeLedger: any[] = []
  let receiptCounter = 0
  const feePayments: any[] = []
  const feeDiscounts: any[] = []

  students.forEach((stu) => {
    const cls = classes.find((c) => c.id === stu.classId)
    if (!cls) return
    const structure = feeStructures.find((s) => s.targetClassIds.includes(cls.id))
    if (!structure) return

    monthLabels.forEach((monthLabel) => {
      const [yr, mn] = monthLabel.split('-').map(Number)
      const dueDate = `${monthLabel}-${String(structure.items[0]?.dueDay ?? 10).padStart(2, '0')}`
      // For each item in structure, create a ledger entry
      structure.items.forEach((item) => {
        const head = feeHeads.find((h) => h.id === item.feeHeadId)
        if (!head) return
        // Skip non-monthly heads in monthly loop unless first month
        if (head.frequency === 'one_time' && monthLabel !== monthLabels[0]) return
        if (head.frequency === 'quarterly' && !['04', '07', '10', '01'].includes(monthLabel.slice(5))) return
        if (head.frequency === 'annual' && monthLabel !== monthLabels[0]) return
        if (head.frequency === 'half_yearly' && !['04', '10'].includes(monthLabel.slice(5))) return

        const ledgerId = uid('fl')
        feeLedger.push({
          id: ledgerId,
          sessionId: sessionB.id,
          studentId: stu.id,
          feeHeadId: head.id,
          structureId: structure.id,
          billingMonth: monthLabel,
          description: `${head.name} — ${new Date(yr, mn - 1, 1).toLocaleString('en', { month: 'long' })} ${yr}`,
          amount: item.amount,
          discount: 0,
          concession: 0,
          fine: 0,
          paid: 0,
          status: 'due' as const,
          dueDate,
          createdAt: iso(now),
          updatedAt: iso(now),
        })
      })
    })

    // Add a sample discount for some students (first 3)
    const stuIdx = students.indexOf(stu)
    if (stuIdx < 3) {
      feeDiscounts.push({
        id: uid('fd'),
        studentId: stu.id,
        sessionId: sessionB.id,
        reason: 'Sibling discount',
        percent: 10,
        amount: undefined,
        feeHeadId: undefined,
        active: true,
        createdAt: iso(now),
        updatedAt: iso(now),
      })
    }
  })

  // Apply discounts to ledger (10% on Tuition).
  // Convention (v4+): `entry.amount` is the GROSS assigned fee, and
  // `entry.discount` is the discount applied. We only set `discount`,
  // we do NOT mutate `amount` — that would make `amount` the net
  // and double-count the discount later.
  feeLedger.forEach((entry) => {
    const discount = feeDiscounts.find(
      (d) => d.studentId === entry.studentId && (d.feeHeadId == null || d.feeHeadId === entry.feeHeadId),
    )
    if (discount && discount.percent) {
      const head = feeHeads.find((h) => h.id === entry.feeHeadId)
      if (head?.code === 'TUI') {
        entry.discount = Math.round((entry.amount * discount.percent) / 100)
      }
    }
  })

  // Create sample payments for some students (current month paid, last month partial)
  students.forEach((stu, idx) => {
    // Every 3rd student has paid current month fully
    if (idx % 3 === 0) {
      const currentMonth = monthLabels[2]
      const due = feeLedger.filter((l) => l.studentId === stu.id && l.billingMonth === currentMonth)
      if (due.length > 0) {
        const total = due.reduce((s, l) => s + (l.amount - l.discount - l.concession + l.fine), 0)
        receiptCounter++
        const paymentId = uid('fp')
        const receiptNo = `NCS-REC-${String(receiptCounter).padStart(5, '0')}`
        feePayments.push({
          id: paymentId,
          receiptNo,
          sessionId: sessionB.id,
          studentId: stu.id,
          amount: total,
          mode: idx % 5 === 0 ? 'upi' : 'cash',
          status: 'success',
          transactionId: idx % 5 === 0 ? `UPI${Date.now()}${idx}` : undefined,
          paidOn: new Date().toISOString().slice(0, 10),
          collectorId: adminUser.id,
          collectorName: 'School Admin',
          remark: 'Auto-seeded full payment',
          allocations: due.map((d) => ({ ledgerEntryId: d.id, amount: d.amount - d.discount - d.concession + d.fine })),
          gateway: idx % 5 === 0 ? 'simulated' : undefined,
          createdAt: iso(now),
          updatedAt: iso(now),
        })
        due.forEach((d) => {
          d.paid = d.amount - d.discount - d.concession + d.fine
          d.status = 'paid'
          d.paidOn = new Date().toISOString().slice(0, 10)
        })
      }
    } else if (idx % 3 === 1) {
      // Partial payment for last month
      const lastMonth = monthLabels[1]
      const due = feeLedger.filter((l) => l.studentId === stu.id && l.billingMonth === lastMonth)
      if (due.length > 0) {
        const total = due.reduce((s, l) => s + (l.amount - l.discount - l.concession + l.fine), 0)
        const halfPay = Math.floor(total / 2)
        receiptCounter++
        const paymentId = uid('fp')
        const receiptNo = `NCS-REC-${String(receiptCounter).padStart(5, '0')}`
        feePayments.push({
          id: paymentId,
          receiptNo,
          sessionId: sessionB.id,
          studentId: stu.id,
          amount: halfPay,
          mode: 'cash',
          status: 'success',
          paidOn: new Date().toISOString().slice(0, 10),
          collectorId: adminUser.id,
          collectorName: 'School Admin',
          remark: 'Auto-seeded partial payment',
          allocations: [{ ledgerEntryId: due[0].id, amount: halfPay }],
          createdAt: iso(now),
          updatedAt: iso(now),
        })
        due[0].paid = halfPay
        due[0].status = 'partial'
      }
    }
  })

  // Sample enquiries
  const enquiryDefs = [
    { name: 'Ramesh Kumar', phone: '9876543210', cat: 'admission' as const, src: 'Website', int: 'LKG' },
    { name: 'Sneha Reddy', phone: '9876543211', cat: 'admission' as const, src: 'Walk-in', int: '1' },
    { name: 'Anil Sharma', phone: '9876543212', cat: 'general' as const, src: 'Phone', remarks: 'Asked about bus routes' },
    { name: 'Priya Singh', phone: '9876543213', cat: 'admission' as const, src: 'Newspaper', int: '11' },
  ]
  const enquiries = enquiryDefs.map((e, idx) => {
    const intClass = e.int ? classes.find((c) => c.name === e.int && c.sessionId === sessionB.id) : undefined
    return {
      id: uid('enq'),
      enquiryNo: `NCS-ENQ-${String(idx + 1).padStart(4, '0')}`,
      sessionId: sessionB.id,
      date: new Date(Date.now() - (idx * 86400000 * 2)).toISOString().slice(0, 10),
      category: e.cat,
      name: e.name,
      phone: e.phone,
      email: `${e.name.toLowerCase().replace(/ /g, '.')}@example.com`,
      interestedClassId: intClass?.id,
      source: e.src,
      remarks: e.remarks,
      status: (idx === 0 ? 'in_progress' : idx === 1 ? 'new' : idx === 2 ? 'closed' : 'follow_up') as 'in_progress' | 'new' | 'closed' | 'follow_up',
      assignedToId: adminUser.id,
      createdAt: iso(now),
      updatedAt: iso(now),
    }
  })

  // Sample leads
  const leadDefs = [
    { parent: 'Vikram Mehta', phone: '9876500001', child: 'Aarav Mehta', age: 4, src: 'website' as const, detail: 'Google Ad' },
    { parent: 'Kavita Pillai', phone: '9876500002', child: 'Diya Pillai', age: 6, src: 'facebook' as const, detail: 'FB Lead Ad' },
    { parent: 'Rohit Bose', phone: '9876500003', src: 'walk_in' as const, detail: 'Naval base event' },
    { parent: 'Sunil Iyer', phone: '9876500004', child: 'Aadhya Iyer', age: 5, src: 'reference' as const, detail: 'Referred by Lt. Col. Sharma' },
  ]
  const leads = leadDefs.map((l, idx) => {
    const intClass = l.child ? classes.find((c) => c.name === 'LKG' && c.sessionId === sessionB.id) : undefined
    return {
      id: uid('lead'),
      leadNo: `NCS-LEAD-${String(idx + 1).padStart(4, '0')}`,
      parentName: l.parent,
      parentEmail: `${l.parent.toLowerCase().replace(/ /g, '.')}@example.com`,
      parentPhone: l.phone,
      childName: l.child,
      childAgeYears: l.age,
      interestedClassId: intClass?.id,
      source: l.src,
      sourceDetail: l.detail,
      followUpCount: idx,
      nextFollowUpDate: new Date(Date.now() + 86400000 * (idx + 1)).toISOString().slice(0, 10),
      status: (idx === 0 ? 'qualified' : idx === 1 ? 'contacted' : idx === 2 ? 'new' : 'qualified') as 'qualified' | 'contacted' | 'new' | 'qualified',
      assignedToId: adminUser.id,
      notes: 'Auto-seeded lead',
      createdAt: iso(now),
      updatedAt: iso(now),
    }
  })

  // ============================================================
  // ACADEMICS SEED (v5)
  // ============================================================

  // Subjects (per session)
  const subjectDefs = [
    { code: 'ENG', name: 'English', type: 'core' as const, maxMarks: 100, passMarks: 35, periods: 6 },
    { code: 'MATH', name: 'Mathematics', type: 'core' as const, maxMarks: 100, passMarks: 35, periods: 6 },
    { code: 'HIN', name: 'Hindi', type: 'language' as const, maxMarks: 100, passMarks: 35, periods: 5 },
    { code: 'SCI', name: 'Science', type: 'core' as const, maxMarks: 100, passMarks: 35, periods: 5 },
    { code: 'SST', name: 'Social Studies', type: 'core' as const, maxMarks: 100, passMarks: 35, periods: 5 },
    { code: 'CS', name: 'Computer Science', type: 'elective' as const, maxMarks: 100, passMarks: 35, periods: 3 },
    { code: 'PE', name: 'Physical Education', type: 'co_curricular' as const, maxMarks: 50, passMarks: 18, periods: 2, countable: false },
    { code: 'ART', name: 'Art & Craft', type: 'co_curricular' as const, maxMarks: 50, passMarks: 18, periods: 2, countable: false },
    { code: 'MOR', name: 'Moral Science', type: 'value_ed' as const, maxMarks: 50, passMarks: 18, periods: 2, countable: false },
  ]
  const subjects = subjectDefs.map((s) => ({
    id: uid('sub'),
    sessionId: sessionB.id,
    code: s.code,
    name: s.name,
    type: s.type,
    description: `${s.name} for classes 1-12`,
    countable: s.countable ?? true,
    maxMarks: s.maxMarks,
    passMarks: s.passMarks,
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }))
  const sub = (code: string) => subjects.find((s) => s.code === code)!

  // Class-subject mapping: core + language for all classes; CS for 6-12; PE/ART/MOR for all
  const classSubjects: any[] = []
  classes.forEach((c) => {
    subjects.forEach((s) => {
      // skip CS for primary (<= class 5 by name)
      if (s.code === 'CS' && ['Pre-Nursery', 'Nursery', 'LKG', 'UKG', '1', '2', '3', '4', '5'].includes(c.name)) return
      classSubjects.push({
        id: uid('cs'),
        sessionId: sessionB.id,
        classId: c.id,
        subjectId: s.id,
        teacherId: teachingStaff[classes.indexOf(c) % teachingStaff.length]?.id,
        periodsPerWeek: subjectDefs.find((d) => d.code === s.code)!.periods,
        active: true,
        createdAt: iso(now),
        updatedAt: iso(now),
      })
    })
  })

  // Periods (school day: 8 teaching + 1 snack break + 1 lunch)
  const periodDefs = [
    { order: 1, name: 'Period 1', start: '08:00', end: '08:40', type: 'teaching' as const },
    { order: 2, name: 'Period 2', start: '08:40', end: '09:20', type: 'teaching' as const },
    { order: 3, name: 'Period 3', start: '09:20', end: '10:00', type: 'teaching' as const },
    { order: 4, name: 'Snack Break', start: '10:00', end: '10:15', type: 'break' as const, label: 'Snack Break' },
    { order: 5, name: 'Period 4', start: '10:15', end: '10:55', type: 'teaching' as const },
    { order: 6, name: 'Period 5', start: '10:55', end: '11:35', type: 'teaching' as const },
    { order: 7, name: 'Period 6', start: '11:35', end: '12:15', type: 'teaching' as const },
    { order: 8, name: 'Lunch', start: '12:15', end: '13:00', type: 'lunch' as const, label: 'Lunch' },
    { order: 9, name: 'Period 7', start: '13:00', end: '13:40', type: 'teaching' as const },
    { order: 10, name: 'Period 8', start: '13:40', end: '14:20', type: 'teaching' as const },
  ]
  const periods = periodDefs.map((p, idx) => ({
    id: uid('per'),
    sessionId: sessionB.id,
    name: p.name,
    order: p.order,
    startTime: p.start,
    endTime: p.end,
    type: p.type,
    displayOrder: idx + 1,
    isActive: true,
    label: p.label,
  }))

  // Working days (Mon–Sat working, Sun off)
  const workingDays = (['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((d) => ({
    id: uid('wd'),
    sessionId: sessionB.id,
    day: d,
    isWorking: d !== 'sun',
  }))

  // Rooms (classrooms + labs + library + sports)
  const roomDefs = [
    { code: 'R101', name: 'Room 101', type: 'classroom' as const, capacity: 40, building: 'Block A' },
    { code: 'R102', name: 'Room 102', type: 'classroom' as const, capacity: 40, building: 'Block A' },
    { code: 'R103', name: 'Room 103', type: 'classroom' as const, capacity: 40, building: 'Block A' },
    { code: 'R201', name: 'Room 201', type: 'classroom' as const, capacity: 40, building: 'Block A' },
    { code: 'R202', name: 'Room 202', type: 'classroom' as const, capacity: 40, building: 'Block A' },
    { code: 'R203', name: 'Room 203', type: 'classroom' as const, capacity: 40, building: 'Block A' },
    { code: 'LAB-SCI', name: 'Science Lab', type: 'lab' as const, capacity: 30, building: 'Block B' },
    { code: 'LAB-CS', name: 'Computer Lab', type: 'lab' as const, capacity: 30, building: 'Block B' },
    { code: 'LIB', name: 'Library', type: 'library' as const, capacity: 50, building: 'Block C' },
    { code: 'SPORT', name: 'Sports Ground', type: 'sports' as const, capacity: 200, building: 'Outdoor' },
    { code: 'AUD', name: 'Auditorium', type: 'auditorium' as const, capacity: 300, building: 'Block C' },
  ]
  const rooms = roomDefs.map((r) => ({
    id: uid('rm'),
    sessionId: sessionB.id,
    code: r.code,
    name: r.name,
    type: r.type,
    capacity: r.capacity,
    building: r.building,
    active: true,
    createdAt: iso(now),
    updatedAt: iso(now),
  }))
  const roomByCode = (code: string) => rooms.find((r) => r.code === code)!

  // Timetable: for each (class, section) generate Mon–Sat schedule using classSubjects
  const timetable: any[] = []
  const teachingDays: DayOfWeek[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
  const subjectCycle = ['MATH', 'ENG', 'HIN', 'SCI', 'SST', 'CS', 'MATH', 'ENG', 'PE', 'ART']
  sections.forEach((sec) => {
    const clsSubjects = classSubjects.filter((cs) => cs.classId === sec.classId)
    teachingDays.forEach((day, dayIdx) => {
      periods.filter((p) => p.type === 'teaching').forEach((p, pIdx) => {
        const code = subjectCycle[(dayIdx * 5 + pIdx) % subjectCycle.length]
        const subject = subjects.find((s) => s.code === code)
        if (!subject) return
        const cs = clsSubjects.find((x) => x.subjectId === subject.id)
        // Assign a room based on subject type (labs get the lab rooms, etc.)
        let roomId: string | undefined
        if (subject.code === 'CS') roomId = roomByCode('LAB-CS').id
        else if (subject.code === 'SCI') roomId = roomByCode('LAB-SCI').id
        else if (subject.code === 'PE') roomId = roomByCode('SPORT').id
        else if (subject.code === 'ART') roomId = roomByCode('AUD').id
        else {
          // Cycle through classrooms R101..R106
          const roomIdx = (sections.indexOf(sec) % 6) + 1
          const roomCode = `R10${roomIdx}`
          roomId = roomByCode(roomCode)?.id
        }
        timetable.push({
          id: uid('tt'),
          sessionId: sessionB.id,
          classId: sec.classId,
          sectionId: sec.id,
          day,
          periodId: p.id,
          subjectId: subject.id,
          teacherId: cs?.teacherId,
          roomId,
          createdAt: iso(now),
          updatedAt: iso(now),
        })
      })
    })
  })

  // Syllabus: 2 chapters per core subject
  const syllabus: any[] = []
  ;['MATH', 'ENG', 'SCI', 'SST'].forEach((code) => {
    const subject = sub(code)
    if (!subject) return
    classes.slice(0, 8).forEach((c) => {
      for (let i = 1; i <= 3; i++) {
        syllabus.push({
          id: uid('sy'),
          subjectId: subject.id,
          sessionId: sessionB.id,
          classId: c.id,
          order: i,
          title: `${subject.name} — Chapter ${i}`,
          description: `Key concepts and exercises for chapter ${i}`,
          topics: [
            { id: uid('to'), title: `Topic ${i}.1`, completed: i === 1 },
            { id: uid('to'), title: `Topic ${i}.2`, completed: false },
            { id: uid('to'), title: `Topic ${i}.3`, completed: false },
          ],
          progressPercent: i === 1 ? 100 : 0,
          createdAt: iso(now),
          updatedAt: iso(now),
        })
      }
    })
  })

  // Homework: a few recent assignments
  const homework: any[] = []
  students.slice(0, 6).forEach((stu, idx) => {
    const cs = classSubjects.find((x) => x.classId === stu.classId)
    if (!cs) return
    homework.push({
      id: uid('hw'),
      sessionId: sessionB.id,
      classId: stu.classId,
      sectionId: stu.sectionId,
      subjectId: cs.subjectId,
      teacherId: cs.teacherId,
      type: 'homework' as const,
      title: `Practice Set ${idx + 1}`,
      description: 'Complete exercises 1-10 from the textbook. Show all working.',
      assignedDate: iso(now).slice(0, 10),
      dueDate: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
      createdAt: iso(now),
      updatedAt: iso(now),
    })
  })

  // Attendance: last 5 school days, all students in classes 1-3
  const attendance: any[] = []
  const attendClasses = classes.slice(4, 7) // "1", "2", "3"
  for (let d = 0; d < 5; d++) {
    const date = new Date(Date.now() - d * 86400000)
    const day = date.getDay()
    if (day === 0) continue // skip Sunday
    const dateStr = date.toISOString().slice(0, 10)
    attendClasses.forEach((c) => {
      const sec = sections.find((s) => s.classId === c.id)!
      const classStu = students.filter((s) => s.classId === c.id && s.sectionId === sec.id)
      classStu.forEach((stu, idx) => {
        const r = (idx + d) % 11
        const status = r === 0 ? 'absent' : r === 1 ? 'late' : r === 2 ? 'leave' : 'present'
        attendance.push({
          id: uid('at'),
          sessionId: sessionB.id,
          classId: c.id,
          sectionId: sec.id,
          date: dateStr,
          studentId: stu.id,
          status,
          lateMinutes: status === 'late' ? 10 + d * 5 : undefined,
          createdAt: iso(date),
          updatedAt: iso(date),
        })
      })
    })
  }

  // Examinations: one mid-term + one final
  const examinations: any[] = [
    {
      id: uid('exm'),
      sessionId: sessionB.id,
      name: 'Mid Term Examination 2026-27',
      type: 'mid_term' as const,
      startDate: '2026-09-15',
      endDate: '2026-09-30',
      classIds: [],
      remarks: 'Syllabus: Chapters 1-3 of all subjects',
      published: false,
      createdAt: iso(now),
      updatedAt: iso(now),
    },
    {
      id: uid('exm'),
      sessionId: sessionB.id,
      name: 'Final Examination 2026-27',
      type: 'final' as const,
      startDate: '2027-03-01',
      endDate: '2027-03-20',
      classIds: [],
      remarks: 'Syllabus: Full year',
      published: false,
      createdAt: iso(now),
      updatedAt: iso(now),
    },
  ]
  const examSubjectConfigs: any[] = []
  examinations.forEach((ex) => {
    subjects.filter((s) => s.countable).forEach((subject) => {
      classes.slice(0, 6).forEach((c) => {
        examSubjectConfigs.push({
          id: uid('esc'),
          examId: ex.id,
          subjectId: subject.id,
          classId: c.id,
          maxMarks: subject.maxMarks,
          passMarks: subject.passMarks,
          examDate: ex.startDate,
          startTime: '09:00',
          createdAt: iso(now),
          updatedAt: iso(now),
        })
      })
    })
  })

  // Marks: for the mid-term exam, fill random marks for students in classes 1-3
  const marks: any[] = []
  const midTerm = examinations[0]
  const midTermConfigs = examSubjectConfigs.filter((c) => c.examId === midTerm.id)
  students.forEach((stu) => {
    midTermConfigs
      .filter((c) => c.classId === stu.classId)
      .forEach((cfg) => {
        const seed = (stu.id.charCodeAt(0) + cfg.subjectId.charCodeAt(0)) % 30
        const absent = seed === 0
        const marksObtained = absent ? 0 : Math.max(20, Math.min(cfg.maxMarks, 60 + seed))
        marks.push({
          id: uid('mk'),
          examId: midTerm.id,
          examSubjectConfigId: cfg.id,
          studentId: stu.id,
          subjectId: cfg.subjectId,
          classId: cfg.classId,
          marksObtained,
          absent,
          enteredBy: adminUser.id,
          createdAt: iso(now),
          updatedAt: iso(now),
        })
      })
  })

  return {
    meta: { version: 6, seededAt: iso(now) },
    settings: {
      id: 'school',
      name: 'Navy Children School',
      code: 'NCS',
      address: {
        line1: 'Naval Base',
        city: 'Visakhapatnam',
        state: 'Andhra Pradesh',
        pincode: '530014',
        country: 'India',
      },
      phone: '+91-891-0000000',
      email: 'office@navychildren.edu.in',
      website: 'https://navychildren.edu.in',
      admissionPrefix: 'NCS',
      admissionPadding: 4,
      admissionCounter: students.length,
      employeeIdPrefix: 'NCS-EMP',
      employeeIdPadding: 4,
      employeeIdCounter: staff.length,
      feeReceiptPrefix: 'NCS-REC',
      enquiryPrefix: 'NCS-ENQ',
      leadPrefix: 'NCS-LEAD',
      lateFinePerDay: 5,
      lateFineGraceDays: 7,
      currency: 'INR',
      dateFormat: 'DD/MM/YYYY',
      sessionStartMonth: 4,
      updatedAt: iso(now),
    },
    users: [adminUser, receptionUser],
    credentials: [
      { userId: adminUser.id, password: 'admin123' },
      { userId: receptionUser.id, password: 'reception123' },
    ],
    sessions: [sessionA, sessionB, sessionC],
    classes,
    sections,
    students,
    departments,
    designations,
    staff,
    feeHeads,
    feeStructures,
    feeAssignments,
    feeLedger,
    feePayments,
    feeDiscounts,
    feeReceiptCounter: receiptCounter,
    enquiryCounter: enquiries.length,
    leadCounter: leads.length,
    enquiries,
    leads,
    subjects,
    classSubjects,
    periods,
    timetable,
    syllabus,
    homework,
    attendance,
    examinations,
    examSubjectConfigs,
    marks,
    rooms,
    workingDays,
    audit: [
      {
        id: uid('aud'),
        userId: adminUser.id,
        userName: 'System',
        action: 'create',
        entity: 'system',
        description: 'Initial database seeded with sample data',
        at: iso(now),
      },
    ],
  }
}
