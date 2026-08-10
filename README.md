# Navy Children School — ERP (Module 1: Core + Student)

> Integrated school management. This release ships **Module 1** of the full plan in the functional document — Core masters and the Student module. Built for fast local testing with browser-local persistence so the admin can change everything end-to-end.

## What's in Module 1

| Area | Capabilities |
|------|--------------|
| **Auth** | Login / Logout. Roles seed: `admin` and `reception`. Session is per-tab. |
| **Dashboard** | Live counts, class distribution, gender split, recent admissions, recent activity, quick actions. |
| **Academic Sessions** | Create / Edit / Activate / Archive / Delete sessions. April–March by default but admin can set any range. |
| **Classes & Sections** | Fully dynamic — add/remove/rename/activate any class and any number of sections, with capacity, level, and active/inactive state. Live capacity bars. |
| **School Settings** | School name, code, address, phone, email, website, logo, admission number prefix / padding / counter, currency, date format, session start month. |
| **Student Admission** | Full admission form with personal info, family (primary + optional secondary + emergency), address, photo, multi-document upload, auto-generated admission number. |
| **Student List** | Search (name/admission/parent/phone), filter (class, section, status, gender, active-only), sort, paginate, export CSV, print. |
| **Student Profile** | Central hub. Tabs: Overview, Family & Contact, Documents, Profile History, Audit. Edit, archive, transfer (move to any class/section/session), delete. |
| **Audit Log** | Every create / update / delete / archive / restore / transfer recorded with user, time, before/after. Filter & export. |
| **Data Tools** | Export full database to JSON, import a JSON backup, wipe-and-reseed for demo. |

## Quick start

```bash
# 1. install
npm install

# 2. dev server
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

### Demo accounts

| Username | Password | Role |
|----------|----------|------|
| `admin` | `admin123` | Super Admin |
| `reception` | `reception123` | Reception |

> Data is stored in your browser's `localStorage`. Use **Data → Export** in the header to take a backup, and **Data → Import** to restore it on another machine.

## Build for production

```bash
npm run build
npm run preview
```

## Test checklist — please run through these

- [ ] Log in as `admin / admin123`
- [ ] Open **Academic Sessions** — add a brand-new session; toggle Active/Archived; switch the active session from the header
- [ ] Open **Classes & Sections** — add a new class (e.g. `11-Science`) with level `Higher Secondary`; deactivate then reactivate it
- [ ] In the same page, switch to the Sections tab and add new sections (e.g. `PCMB`, `PCMC`) to that class
- [ ] Open **School Settings** — change the school name, set your logo, and adjust the admission counter
- [ ] Open **New Admission** — admit a new student; verify the auto-generated admission number
- [ ] Open the new student's profile — print it, edit it, attach a document, transfer to a different class/section, then archive
- [ ] Open **Students** — filter by class, search, export CSV, print the list
- [ ] Open **Audit Log** — verify every action above was recorded
- [ ] Use **Data → Export** to back up; then **Data → Wipe and reseed** and use **Import** to restore

## Module roadmap

| # | Module | Status |
|---|--------|--------|
| 1 | Core + Student | ✅ this release |
| 2 | Staff / Teachers + Departments | next |
| 3 | Subjects + Timetable (fully dynamic periods) | next |
| 4 | Homework, Classwork, Lesson Plan, Syllabus | planned |
| 5 | Fee Heads, Structures, Assignment, Ledger, Collection, Receipts | planned |
| 6 | Online Payment, Discounts, Concessions, Refunds, Reports | planned |
| 7 | Attendance (Student + Staff), Leave Management | planned |
| 8 | Examination, Marks, Report Cards, Performance | planned |
| 9 | Certificates, Library, HR, Helpdesk, Enquiry, Alumni | planned |
| 10 | Roles & Permissions, Multi-branch, Backend (Node/Postgres) migration | planned |

## Architecture

- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + React Router.
- **State:** `useSyncExternalStore` against a tiny custom store on `localStorage` — same shape as the planned Postgres schema, so the data layer can move to Node/Prisma without UI changes.
- **Audit:** every mutation records `{action, entity, entityId, label, before?, after?, user, at}`.
- **No hard-coded master data:** all dropdowns (class, section, session, etc.) are derived from the live database.

## Folder layout

```
src/
├── App.tsx
├── main.tsx
├── index.css
├── types/index.ts          # data model
├── store/
│   ├── db.ts               # localStorage-backed store
│   ├── seed.ts             # initial demo data
│   └── useDB.ts            # React hooks (useDB, useAuth, useActiveSession, useAudit)
├── components/             # Layout, Sidebar, Header, Modal, DataTable, Field, Icons, Toast
├── pages/
│   ├── Login.tsx
│   ├── Dashboard.tsx
│   ├── Sessions.tsx
│   ├── Classes.tsx
│   ├── Settings.tsx
│   ├── Students.tsx
│   ├── StudentForm.tsx
│   ├── StudentProfile.tsx
│   └── Audit.tsx
└── utils/                  # id, format, validation, print
```

## License

Internal — Navy Children School.
