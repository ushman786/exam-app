import React, { useEffect, useState, useMemo } from 'react'

const API = (path) => `http://localhost:4000${path}`

function useToken() {
  const [token, setToken] = useState(localStorage.getItem('token') || '')
  const save = (t) => { localStorage.setItem('token', t); setToken(t) }
  const clear = () => { localStorage.removeItem('token'); setToken('') }
  return { token, save, clear }
}

function Auth({ onDone }) {
  const { save } = onDone
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setError('')
    try {
      const res = await fetch(API(mode === 'login' ? '/api/auth/login' : '/api/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode==='login' ? { email, password } : { name, email, password })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Failed')
      save(data.token)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div style={{ maxWidth: 380, margin: '60px auto', padding: 20, border: '1px solid #333', borderRadius: 12, color:'#eee', background:'#121212' }}>
      <h2 style={{ textAlign: 'center' }}>{mode === 'login' ? 'Login' : 'Register'}</h2>
      <form onSubmit={submit} style={{ display:'grid', gap: 12 }}>
        {mode==='register' && <input placeholder="Name" value={name} onChange={e=>setName(e.target.value)} required />}
        <input placeholder="Email" type="email" value={email} onChange={e=>setEmail(e.target.value)} required />
        <input placeholder="Password" type="password" value={password} onChange={e=>setPassword(e.target.value)} required />
        {error && <div style={{ color: 'tomato' }}>{error}</div>}
        <button>{mode==='login' ? 'Login' : 'Create Account'}</button>
      </form>
      <div style={{ marginTop: 12, textAlign:'center' }}>
        <button onClick={()=>setMode(mode==='login'?'register':'login')}>
          {mode==='login' ? 'Need an account? Register' : 'Have an account? Login'}
        </button>
      </div>
    </div>
  )
}

function StartExam({ token, onStart }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function start() {
    setLoading(true); setError('')
    try {
      const res = await fetch(API('/api/exam/start'), {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Failed')
      onStart(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ display:'grid', placeItems:'center', minHeight:'60vh', color:'#eee', background:'#111' }}>
      <div style={{ border:'1px solid #333', padding:24, borderRadius:12 }}>
        <h2>Ready to start the exam?</h2>
        <p>You will have 30 minutes. Questions are randomized.</p>
        {error && <div style={{ color:'tomato' }}>{error}</div>}
        <button onClick={start} disabled={loading}>{loading?'Starting...':'Start Exam'}</button>
      </div>
    </div>
  )
}

function Exam({ token, session, onSubmitted }) {
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState({}) // qid -> option index
  const [remaining, setRemaining] = useState(session.durationSeconds)

  useEffect(() => {
    const t = setInterval(() => {
      setRemaining(r => {
        if (r <= 1) {
          clearInterval(t)
          submit(true)
          return 0
        }
        return r - 1
      })
    }, 1000)
    return () => clearInterval(t)
  // eslint-disable-next-line
  }, [])

  const q = session.questions[index]
  const mins = Math.floor(remaining / 60)
  const secs = (remaining % 60).toString().padStart(2,'0')

  function selectOption(qid, optIndex) {
    setAnswers(a => ({ ...a, [qid]: optIndex }))
  }
  function next() { setIndex(i => Math.min(i+1, session.questions.length - 1)) }
  function prev() { setIndex(i => Math.max(i-1, 0)) }

  async function submit(auto=false) {
    const payload = {
      examId: session.examId,
      answers: Object.entries(answers).map(([qid, opt]) => ({ questionId: Number(qid), optionIndex: opt }))
    }
    const res = await fetch(API('/api/exam/submit'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify(payload)
    })
    const data = await res.json()
    if (res.ok) onSubmitted(data)
    else alert((auto?'Auto-submit: ':'') + (data.message || 'Submit failed'))
  }

  return (
    <div style={{ display:'grid', gridTemplateColumns:'1fr 320px', gap:16, padding:16, color:'#eee', background:'#0e0e0e', minHeight:'100vh' }}>
      <div>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12 }}>
          <h3>Question {index+1} / {session.questions.length}</h3>
          <div>Time left: {mins}:{secs}</div>
        </div>
        <div style={{ background:'#181818', padding:16, borderRadius:12, border:'1px solid #333' }}>
          <div style={{ marginBottom:12 }}>{q.text}</div>
          <div style={{ display:'grid', gap:8 }}>
            {q.options.map((opt,i)=>(
              <label key={i} style={{ background:'#111', padding:8, borderRadius:8, border:'1px solid #333', cursor:'pointer' }}>
                <input type="radio" name={`q_${q.id}`} checked={answers[q.id]===i} onChange={()=>selectOption(q.id,i)} />
                <span style={{ marginLeft:8 }}>{opt}</span>
              </label>
            ))}
          </div>
        </div>
        <div style={{ display:'flex', gap:8, marginTop:12 }}>
          <button onClick={prev} disabled={index===0}>Previous</button>
          <button onClick={next} disabled={index===session.questions.length-1}>Next</button>
          <button onClick={()=>submit(false)} style={{ marginLeft:'auto' }}>Submit</button>
        </div>
      </div>
      <div style={{ background:'#181818', padding:12, borderRadius:12, border:'1px solid #333' }}>
        <h4>Question Navigator</h4>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:8 }}>
          {session.questions.map((qq, i)=>(
            <button key={qq.id} onClick={()=>setIndex(i)} style={{ padding:8, borderRadius:8, border:'1px solid #333', background: i===index ? '#333' : (answers[qq.id]!==undefined ? '#1e3a1e' : '#111'), color:'#eee' }}>
              {i+1}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function Result({ token, meta, onReset, onLogout }) {
  return (
    <div style={{ display:'grid', placeItems:'center', minHeight:'70vh', color:'#eee', background:'#111' }}>
      <div style={{ border:'1px solid #333', padding:24, borderRadius:12, textAlign:'center' }}>
        <h2>Result</h2>
        <p>Score: {meta.score} / {meta.total}</p>

        <div style={{ marginTop:16, display:'flex', gap:12, justifyContent:'center' }}>
          <button onClick={onReset}>Back to Start</button>
          <button onClick={onLogout} style={{ background:'tomato', color:'#fff', padding:'6px 12px', borderRadius:8 }}>
            Logout
          </button>
        </div>
      </div>
    </div>
  )
}


export default function App() {
  const { token, save, clear } = useToken()
  const [session, setSession] = useState(null)
  const [result, setResult] = useState(null)

  if (!token) return <Auth onDone={{ save }} />
  if (result) {
  return (
    <Result
      token={token}
      meta={result}
      onReset={() => setResult(null)}
      onLogout={() => {
        clear();  // clear JWT
      }}
    />
  )
}

  if (!session) return <StartExam token={token} onStart={setSession} />
  return <Exam token={token} session={session} onSubmitted={setResult} />
}
