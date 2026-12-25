# KïTH Academic Management System (KIT AMS)

A unified, role-based **Academic Management System** built for **Kirirom Institute of Technology (KIT)** to manage the full student and institutional lifecycle—from admissions and course registration to examinations, attendance, tuition ledgers, graduation clearance, and predictive early-warning analytics.

---

## Key Features

### Academic Core & Registration
- **Role-Based Command Centers:** Tailored navigation and permissions for 6 institutional roles (`STUDENT`, `LECTURER`, `STAFF`, `ADMISSION_STAFF`, `HOD`, `ADMIN`).
- **Admissions & Student Directory:** Online application portal (`/admissions/apply`), admissions screening, student profiles, batch/major filtering, and bulk CSV student import.
- **Course Catalog & Smart Course Advisor:** Course registration with automatic **prerequisite validation**, **schedule clash detection**, **waitlist support**, and a **Smart Course Advisor** recommending clash-free next-semester courses.
- **Timetable & Scheduling:** Interactive weekly timetable view for students, lecturers, and staff.

### Examinations, Grades & Graduation
- **Examination Management (`/dashboard/exams`):** Schedule midterm/final/quiz/makeup exams with automatic **room & time conflict detection**, auto-assign sequential seat numbers from enrolled rosters, manage eligibility (`ELIGIBLE`, `HOLD`, `EXEMPT`), and record exam attendance.
- **Grades, Degree Progress & Appeals:** Grade entry, automatic GPA/CGPA calculation, degree progress audit with a **What-If CGPA Calculator**, and student grade appeal workflows.
- **QR-Verified Transcripts (`/verify/[code]`):** Issue official transcripts with scannable QR codes and a public verification endpoint.
- **Graduation Management (`/dashboard/graduation`):** Automated cohort evaluation for credit completion and fee clearance, 4-office clearance checklist (*Academic, Finance, Library, Registrar*), honors calculation, and printable **Certificates of Graduation**.

### Attendance, Finance & Operations
- **QR-Code & Offline-Tolerant Attendance:** Lecturers can mark attendance with one-tap **Mark All Present**, generate 10-minute **QR / 6-character check-in codes**, and queue submissions offline (`localStorage`) with automatic sync when back online. Students can check in directly via QR or code.
- **Fees, Printable Receipts & Scholarships (`/dashboard/fees`):** Invoice creation, payment recording, **official printable payment receipts**, and merit/need-based **scholarships & fee waivers**.
- **Leave Requests, Documents & Announcements:** End-to-end leave submission/review with private object-storage attachments, institutional announcements, and notification badges.

### Intelligence, Analytics & Compliance
- **Predictive Early Warning (`/dashboard/at-risk`):** Explainable 0–100 risk scoring combining attendance rate, absences/lates, and course grades, with CSV export.
- **Role-Aware Smart Assistant (`Ask KïTH`):** Floating assistant that answers questions about GPA, fee balances, attendance, upcoming exams, and graduation status using only the signed-in user's RLS-permitted data.
- **Audit Logging, Bilingual UI & PUB03 Integration:** Immutable audit triggers on sensitive tables, English/Khmer preference switching, dark mode support, PWA manifest (`/manifest.json`), OpenAPI 3.1 specification (`/api/openapi`), 6 DOC03 Provider API routes (`/api/v1/ams/*`), HRMS consumer sync adapter, `/dashboard/integrations` (`SCR-AMS-16`) with read-only INT07 receipts, configurable `POL-AMS-*` policies, and canonical `RPT-AMS-01–04` reports (`Asia/Phnom_Penh` timezone, `EXCUSED` excluded from denominator).

---

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, shadcn/ui (`base-nova`), Base UI, Lucide Icons, Recharts
- **Database & Auth:** Neon Postgres, Neon Data API (`@neon/neon-js`), Neon Managed Auth (`@neon/auth`)
- **Object Storage:** S3-compatible Neon Object Storage (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
- **Testing & Quality:** ESLint, TypeScript (`tsc --noEmit`), Playwright & `@axe-core/playwright`

---

## User Roles

| Role | Primary Responsibilities |
| :--- | :--- |
| `STUDENT` | Course registration, timetable, QR attendance check-in, grades, what-if CGPA, fees, leave requests, graduation tracker |
| `LECTURER` | Class attendance (manual, offline queue, QR generator), exam attendance, grade entry, leave reviews |
| `STAFF` | Admissions review, student records, courses, timetable, exams, fees & receipts, scholarships, transcripts, graduation clearance |
| `ADMISSION_STAFF` | Admissions screening, student records, and transcripts |
| `HOD` | Department oversight, analytics, predictive early-warning reports, exams, and graduation |
| `ADMIN` | Full system access, user & role management, academic setup, settings, and audit logs |

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Create `.env` and `.env.local` in the project root (both are gitignored):

```env
# .env
DATABASE_URL="postgresql://<user>:<password>@<neon-pooler-host>/<db>?sslmode=require"
DATABASE_URL_UNPOOLED="postgresql://<user>:<password>@<neon-direct-host>/<db>?sslmode=require"
NEON_AUTH_BASE_URL="https://<your-neon-auth-url>"
NEON_AUTH_JWKS_URL="https://<your-neon-auth-url>/.well-known/jwks.json"
NEON_DATA_API_URL="https://<your-neon-data-api-url>"
AWS_ACCESS_KEY_ID="<your-s3-access-key>"
AWS_SECRET_ACCESS_KEY="<your-s3-secret-key>"
AWS_ENDPOINT_URL_S3="<your-s3-endpoint>"
AWS_REGION="ap-southeast-1"
# Optional HRMS Consumer Integration (DOC03 / IR-AMS-14..20)
HRMS_API_ORIGIN="https://<your-hrms-origin>"
HRMS_SERVICE_TOKEN="<your-hrms-service-token>"
HRMS_CONTRACT_VERSION="1.0.0"
```

```env
# .env.local
NEXT_PUBLIC_NEON_AUTH_URL="https://<your-neon-auth-url>"
NEXT_PUBLIC_NEON_DATA_API_URL="https://<your-neon-data-api-url>"
NEON_AUTH_COOKIE_SECRET="<random-256-bit-base64-secret>"
```

### 3. Apply Database Migrations
Run the SQL migrations in `neon/migrations/` (`0001_student_management.sql` through `0031_pub03_integration_core.sql`) against your Neon Postgres database using `psql`:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f neon/migrations/0001_student_management.sql
# ...repeat in order through 0031_pub03_integration_core.sql
```

### 4. Start the Development Server
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Demo Accounts
If seeded via `neon/migrations/0011_seed_demo_accounts.sql`, demo accounts use password `Demo123!`:
- `student.demo@kit.edu` (`STUDENT`, Software Engineering)
- `student2.demo@kit.edu` (`STUDENT`, AI & Machine Learning)
- `lecturer.demo@kit.edu` (`LECTURER`)
- `staff.demo@kit.edu` (`STAFF`)
- `admin.demo@kit.edu` (`ADMIN`)

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run test:e2e` | Run Playwright end-to-end and accessibility tests |

---

## API Endpoints

### App Endpoints
- `GET /api/health` — Service health check
- `GET /api/openapi` — OpenAPI 3.1 JSON specification
- `GET /api/documents/[id]` — Authorized document retrieval
- `POST /api/leave-attachments` — Upload supporting leave attachments
- `GET /api/profile-photo` — Retrieve user profile photo

### DOC03 / PUB03 Provider Endpoints (`/api/v1/ams/*`)
Require a valid LMS `service_principals` Bearer token and `X-KIT-Contract-Version: 1.0.0`:
- `GET /api/v1/ams/students` (`ams.students.read`)
- `GET /api/v1/ams/enrollments` (`ams.enrollments.read`)
- `GET /api/v1/ams/teaching-assignments` (`ams.teaching_assignments.read`)
- `GET /api/v1/ams/course-offerings` (`ams.offerings.read`)
- `GET /api/v1/ams/class-sessions` (`ams.sessions.read`)
- `POST /api/v1/ams/assessment-imports` (`ams.assessment_imports.write`, idempotent immutable receipts)
- `POST /api/v1/ams/integrations/sync-hrms` (authenticated officer/admin trigger for HRMS snapshot sync)

Run the contract smoke test against a running server:
```bash
node scripts/test-doc03-contract.mjs http://localhost:3000
```

---

## Project Structure

```text
├── app/
│   ├── admissions/apply/       # Public online admissions form
│   ├── api/                    # Route handlers (auth, health, openapi, documents, uploads)
│   ├── auth/                   # Login, signup, error pages
│   ├── dashboard/              # Role-based AMS modules (exams, graduation, fees, etc.)
│   └── verify/[code]/          # Public QR transcript verification
├── components/
│   ├── dashboard/              # Horizontal navbar, role guard, smart assistant
│   ├── providers/              # App preferences (i18n, theme)
│   └── ui/                     # Reusable UI primitives
├── lib/                        # RBAC matrix, grade helpers, env validation, S3/Neon clients, DOC03 integration
│   ├── integration/            # DOC03 provider helpers, HRMS consumer adapter, POL-AMS policy engine
│   └── neon/                   # Neon Data API client/server adapters
├── neon/migrations/            # Ordered PostgreSQL + RLS migrations (0001–0031)
├── scripts/                    # Contract verification scripts
└── public/                     # Static assets & PWA manifest
```
