import { useEffect, useState } from 'react'
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore'
import { db } from './firebase'
import { QUESTIONS, SCALE, AGES, ATTENDS } from './questions'

export default function Survey() {
  const cid = new URLSearchParams(window.location.search).get('c')
  const [state, setState] = useState(cid ? 'loading' : 'none')
  const [cohort, setCohort] = useState(null)
  const [done, setDone] = useState(() => {
    try {
      return !!cid && localStorage.getItem('done_' + cid) === '1'
    } catch (e) {
      return false
    }
  })
  const [a, setA] = useState({ good: '', wish: '' })
  const [err, setErr] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!cid || done) return
    let off = false
    ;(async () => {
      try {
        const s = await getDoc(doc(db, 'cohorts', cid))
        if (off) return
        if (s.exists()) {
          setCohort(s.data())
          setState('ok')
        } else {
          setState('none')
        }
      } catch (e) {
        if (!off) setState('none')
      }
    })()
    return () => {
      off = true
    }
  }, [cid, done])

  const set = (k, v) => setA((p) => ({ ...p, [k]: v }))

  async function submit() {
    const ok = QUESTIONS.every((q) => a[q.id]) && a.age && a.attend
    if (!ok) {
      setErr('별표(*) 문항에 모두 답해 주세요.')
      return
    }
    setErr('')
    setSending(true)
    try {
      const data = { cohortId: cid }
      QUESTIONS.forEach((q) => {
        data[q.id] = a[q.id]
      })
      data.age = a.age
      data.attend = a.attend
      data.good = a.good.trim()
      data.wish = a.wish.trim()
      data.createdAt = serverTimestamp()
      await addDoc(collection(db, 'responses'), data)
      try {
        localStorage.setItem('done_' + cid, '1')
      } catch (e) {}
      setDone(true)
      window.scrollTo(0, 0)
    } catch (e) {
      setErr('보내지 못했어요. 잠시 뒤 다시 눌러 주세요.')
    }
    setSending(false)
  }

  if (done) {
    return (
      <div className="survey">
        <div className="card center">
          <div className="big-emoji">🙏</div>
          <h2>응답해 주셔서 감사합니다</h2>
          <p>보내 주신 의견은 더 좋은 교육을 만드는 데 소중히 쓰겠습니다.</p>
        </div>
      </div>
    )
  }

  if (state === 'loading') return null

  if (state === 'none') {
    return (
      <div className="survey">
        <div className="card center">
          <h2>설문을 찾을 수 없어요</h2>
          <p>받으신 링크가 맞는지 담당자에게 확인해 주세요.</p>
        </div>
      </div>
    )
  }

  const n = QUESTIONS.length

  return (
    <div className="survey">
      <div className="hero">
        <div className="hero-org">{cohort.org || '우리 기관'}</div>
        <h1>{cohort.course} 만족도 조사</h1>
        <div className="hero-sub">
          {cohort.round} · {cohort.start} ~ {cohort.end}
        </div>
      </div>

      <div className="notice">
        이름·전화번호는 묻지 않아요(익명). 응답은 교육을 좋게 만드는 데만 쓰고, 사업이 끝나면 1년 뒤
        지웁니다. 1분이면 끝나요.
      </div>

      {QUESTIONS.map((q, i) => (
        <div className="card" key={q.id}>
          <p className="q-title">
            {i + 1}. {q.text}
            <span className="req">*</span>
          </p>
          <div className="scale">
            {SCALE.map((label, k) => (
              <button
                type="button"
                key={k}
                className={a[q.id] === k + 1 ? 'on' : ''}
                onClick={() => set(q.id, k + 1)}
              >
                <span className="num">{k + 1}</span>
                <span className="lab">{label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}

      <div className="card">
        <p className="q-title">
          {n + 1}. 연령대를 골라 주세요.
          <span className="req">*</span>
        </p>
        <div className="pills">
          {AGES.map((v) => (
            <button
              type="button"
              key={v}
              className={a.age === v ? 'on' : ''}
              onClick={() => set('age', v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <p className="q-title">
          {n + 2}. 교육에 얼마나 참여하셨나요?
          <span className="req">*</span>
        </p>
        <div className="pills">
          {ATTENDS.map((v) => (
            <button
              type="button"
              key={v}
              className={a.attend === v ? 'on' : ''}
              onClick={() => set('attend', v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <p className="q-title">{n + 3}. 좋았던 점을 자유롭게 써 주세요.</p>
        <textarea
          rows={4}
          maxLength={200}
          placeholder="200자까지"
          value={a.good}
          onChange={(e) => set('good', e.target.value)}
        />
      </div>

      <div className="card">
        <p className="q-title">{n + 4}. 바라는 점이나 아쉬웠던 점을 써 주세요.</p>
        <textarea
          rows={4}
          maxLength={200}
          placeholder="200자까지"
          value={a.wish}
          onChange={(e) => set('wish', e.target.value)}
        />
      </div>

      {err && <p className="error">{err}</p>}

      <button type="button" className="btn submit" onClick={submit} disabled={sending}>
        {sending ? '보내는 중…' : '제출하기'}
      </button>
    </div>
  )
}
