# Leg swelling monitoring workspace

**SCG × MUICT · Early development · Desktop prototype**

The project has just formally started. Our current focus is the frontend. We are beginning to test how the web app communicates with the team's FastAPI processing service using synthetic data. The default demo runs locally in Thai or English.

Clinicians following leg swelling need to connect photographs and measurements to the correct visit and side. The workspace groups examination history by patient, keeps left and right leg inputs separate and lets the reviewer inspect recorded results before preparing a report.

## My contribution

I work on the React and TypeScript frontend, including the patient directory, examination workflow, Three.js review interface and reports. I am also testing the frontend's requests to the processing service with synthetic inputs.

The senior team developed the Python reconstruction pipeline and the FastAPI service. Their [processing code](ai-model/README.md) is included with permission. The model weights are separate. See [credits](CREDITS.md).

## Current status

| Area | What the demo demonstrates |
| --- | --- |
| Frontend | Doctor and administrator views, visit history, examination forms and report previews |
| Application data | Synthetic records and demo accounts in browser storage. A server-side patient database and production authentication are outside this snapshot. |
| Processing API | Early integration checks cover health, image upload, job status and review gates with the model runner replaced by a test double. |
| 3D reconstruction | Team source included. Full inference, calibration and measurement accuracy remain unverified in this release. |

## Try it in three minutes

Use Node.js 22 and a desktop browser. From the repository root run

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open the local address printed by Vite. No Python installation or model download is needed. Leave both Vite URLs blank.

| Demo role | Username | Password | What to try |
| --- | --- | --- | --- |
| Doctor | doctor1 | demo1234 | Open Patients, select P001, compare visits and preview a report. |
| Administrator | admin | demo1234 | Open the member list and explore patient assignment and archiving. |

Sign out between roles. Use fabricated data only. Demo changes persist in browser storage. Clear site data for the local origin to reset the demo, or use a fresh private window.

## Architecture

```mermaid
flowchart LR
    UI[React routes] --> A[Demo adapter]
    A --> DB[(Browser storage)]
    UI --> E[Exam workflow]
    E --> C[Compute client]
    C --> S[Local simulation]
    C -. optional local connection .-> API[Team FastAPI service]
    API --> Q[Job queue]
    Q --> P[Python reconstruction pipeline]
    E --> V[Three.js viewer]
    A --> R[Report selection and PDF]
```

The browser demo uses simulation by default. The optional FastAPI service handles processing jobs. Patient records remain in the browser even when that service is connected.

## Design decisions

A visit can outlive its original 3D file. The history view keeps recorded values available while marking an unavailable model. A substitute mesh could mislead a reviewer. The examination flow keeps photographs separate by leg and asks for confirmation before discarding unsaved notes.

| Area | Source |
| --- | --- |
| Navigation and route guards | [App.tsx](frontend/src/App.tsx) |
| Role-specific patient lists | [Patient policy](frontend/src/features/patients/patientPolicy.ts) |
| Local data and revision history | [Demo adapter](frontend/src/services/api.ts) |
| Photo intake and 3D review | [Examination workspace](frontend/src/features/examinations/ExamPage.tsx) |
| Processing contract and simulation | [Compute client](frontend/src/services/computeClient.ts) |
| Report selection | [Reports](frontend/src/features/reports/ReportsPage.tsx) |

## What I learned

A successful request alone cannot establish whether a saved examination has a usable model. I learned to handle missing artifacts explicitly and to test how role changes, revisions and interrupted edits affect the workflow. My next step would be to verify the processing contract against approved test captures with the research team.

## Scope and verification

Use synthetic inputs only. Never enter real patient details or upload identifiable images. This prototype has no real email delivery and must not be used for medical decisions.

See [verification](docs/QA.md) and [credits](CREDITS.md).
