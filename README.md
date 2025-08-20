# Full-Stack Exam App (React + Node/Express + SQLite + JWT)

Implements all requested features:
- JWT auth (register/login)
- "Start Exam" fetches randomized questions from backend
- MCQ display with options
- Next/Previous navigation & quick navigator
- 30-minute countdown with auto-submit on expiry
- Submit calculates score on backend
- Result page

## Quick start

### 1) Backend
```bash
cd backend
npm i
# optional: copy env
cp .env.example .env
npm run dev
```
Runs on http://localhost:4000

### 2) Frontend
```bash
cd ../frontend
npm i
npm run dev
```
Open http://localhost:5173

### API
Import `postman_collection.json` into Postman. Set the `token` variable after login.

### Notes
- SQLite DB file `exam.db` is created automatically with seed questions.
- Configure exam duration & question count via env (`EXAM_DURATION_MINUTES`, `QUESTION_COUNT`).
- This is a minimal template intended for evaluation tasks.
