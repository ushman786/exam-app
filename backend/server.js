import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

// Simple env fallback
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me';
const PORT = process.env.PORT || 4000;
const EXAM_DURATION_MINUTES = parseInt(process.env.EXAM_DURATION_MINUTES || '30', 10);
const QUESTION_COUNT = parseInt(process.env.QUESTION_COUNT || '10', 10);

const app = express();
app.use(cors());
app.use(express.json());

// ---------- DB SETUP ----------
let db;
(async () => {
  db = await open({
    filename: './exam.db',
    driver: sqlite3.Database
  });

  await db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ends_at DATETIME NOT NULL,
      submitted_at DATETIME,
      score INTEGER,
      total INTEGER,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS exam_questions (
      exam_id INTEGER NOT NULL,
      question_id INTEGER NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY (exam_id, question_id),
      FOREIGN KEY(exam_id) REFERENCES exams(id) ON DELETE CASCADE,
      FOREIGN KEY(question_id) REFERENCES questions(id) ON DELETE CASCADE
    );
  `);

  // Seed a few questions if empty
  const row = await db.get('SELECT COUNT(*) as c FROM questions');
  if (row.c === 0) {
    const samples = [
      {
        text: 'Which of the following is NOT a JavaScript data type?',
        options: ['Number', 'String', 'Boolean', 'Character'],
        correct: 3
      },
      {
        text: 'Which HTML tag is used to define an unordered list?',
        options: ['<ul>', '<ol>', '<li>', '<list>'],
        correct: 0
      },
      {
        text: 'What does CSS stand for?',
        options: ['Cascading Style Sheets', 'Computer Style Sheets', 'Creative Style System', 'Colorful Style Sheets'],
        correct: 0
      },
      {
        text: 'Which method converts a JSON string to a JavaScript object?',
        options: ['JSON.toObject()', 'JSON.parse()', 'JSON.stringify()', 'Object.parse()'],
        correct: 1
      },
      {
        text: 'In React, which hook is used for state?',
        options: ['useState', 'useEffect', 'useContext', 'useRef'],
        correct: 0
      },
      {
        text: 'Which HTTP status code means "Unauthorized"?',
        options: ['200', '301', '401', '500'],
        correct: 2
      },
      {
        text: 'Which SQL command is used to remove a table and its data?',
        options: ['DELETE TABLE', 'DROP TABLE', 'REMOVE TABLE', 'TRUNCATE TABLE'],
        correct: 1
      },
      {
        text: 'Which array method adds one or more elements to the end of an array?',
        options: ['push', 'pop', 'shift', 'unshift'],
        correct: 0
      },
      {
        text: 'What is the output type of the comparison operator "===" in JavaScript?',
        options: ['number', 'boolean', 'string', 'object'],
        correct: 1
      },
      {
        text: 'Which tag is used to include JavaScript code in HTML?',
        options: ['<javascript>', '<code>', '<script>', '<js>'],
        correct: 2
      },
      {
        text: 'Which of these is a NoSQL database?',
        options: ['PostgreSQL', 'MongoDB', 'MySQL', 'SQLite'],
        correct: 1
      },
      {
        text: 'Which of these is a package manager for JavaScript?',
        options: ['pip', 'npm', 'gem', 'cargo'],
        correct: 1
      }
    ];

    for (const q of samples) {
      await db.run(
        'INSERT INTO questions (text, options_json, correct_index) VALUES (?, ?, ?)',
        q.text, JSON.stringify(q.options), q.correct
      );
    }
    console.log('Seeded default questions.');
  }
})();

// ---------- AUTH HELPERS ----------
function authMiddleware(req, res, next) {
  const header = req.headers['authorization'];
  if (!header) return res.status(401).json({ message: 'Missing Authorization header' });
  const token = header.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Missing token' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ message: 'Invalid token' });
  }
}

// ---------- ROUTES ----------

// Health
app.get('/api/health', (req, res) => res.json({ ok: true }));

// Register
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ message: 'name, email, password required' });
  const hash = await bcrypt.hash(password, 10);
  try {
    const { lastID } = await db.run('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', name, email, hash);
    const token = jwt.sign({ id: lastID, email }, JWT_SECRET, { expiresIn: '2d' });
    res.json({ token });
  } catch (e) {
    if (String(e).includes('UNIQUE')) return res.status(409).json({ message: 'Email already registered' });
    res.status(500).json({ message: 'Registration failed' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ message: 'email, password required' });
  const user = await db.get('SELECT * FROM users WHERE email = ?', email);
  if (!user) return res.status(401).json({ message: 'Invalid credentials' });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ message: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '2d' });
  res.json({ token });
});

// Start exam: creates an exam with randomized questions
app.post('/api/exam/start', authMiddleware, async (req, res) => {
  const userId = req.user.id;
  const durationMin = EXAM_DURATION_MINUTES;

  const questions = await db.all('SELECT * FROM questions ORDER BY RANDOM() LIMIT ?', QUESTION_COUNT);
  if (questions.length === 0) return res.status(400).json({ message: 'No questions available' });

  const now = new Date();
  const ends = new Date(now.getTime() + durationMin * 60000);

  const exam = await db.run('INSERT INTO exams (user_id, ends_at, total) VALUES (?, ?, ?)',
    userId, ends.toISOString(), questions.length);
  const examId = exam.lastID;

  let pos = 1;
  for (const q of questions) {
    await db.run('INSERT INTO exam_questions (exam_id, question_id, position) VALUES (?, ?, ?)',
      examId, q.id, pos++);
  }

  // Do not send correct answers to client
  const clientQuestions = questions.map(q => ({
    id: q.id,
    text: q.text,
    options: JSON.parse(q.options_json),
  }));

  res.json({
    examId,
    durationSeconds: durationMin * 60,
    endsAt: ends.toISOString(),
    questions: clientQuestions
  });
});

// Submit exam
app.post('/api/exam/submit', authMiddleware, async (req, res) => {
  const userId = req.user.id;
  const { examId, answers } = req.body || {};
  if (!examId || !Array.isArray(answers)) return res.status(400).json({ message: 'examId and answers[] required' });

  const exam = await db.get('SELECT * FROM exams WHERE id = ? AND user_id = ?', examId, userId);
  if (!exam) return res.status(404).json({ message: 'Exam not found' });
  if (exam.submitted_at) return res.status(400).json({ message: 'Exam already submitted' });

  const qids = answers.map(a => a.questionId);
  const placeholders = qids.map(_ => '?').join(',');
  const map = new Map();
  if (qids.length > 0) {
    const rows = await db.all(`SELECT id, correct_index FROM questions WHERE id IN (${placeholders})`, ...qids);
    rows.forEach(r => map.set(r.id, r.correct_index));
  }

  let score = 0;
  for (const a of answers) {
    const correct = map.get(a.questionId);
    if (typeof correct === 'number' && a.optionIndex === correct) score++;
  }

  const now = new Date();
  const submittedAt = now.toISOString();
  await db.run('UPDATE exams SET submitted_at = ?, score = ? WHERE id = ?', submittedAt, score, examId);

  res.json({ examId, score, total: exam.total, submittedAt });
});

// Get result
app.get('/api/exam/result/:id', authMiddleware, async (req, res) => {
  const examId = req.params.id;
  const exam = await db.get('SELECT * FROM exams WHERE id = ?', examId);
  if (!exam) return res.status(404).json({ message: 'Exam not found' });
  if (!exam.submitted_at) return res.status(400).json({ message: 'Exam not submitted yet' });
  res.json({ examId: exam.id, score: exam.score, total: exam.total, submittedAt: exam.submitted_at });
});

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
