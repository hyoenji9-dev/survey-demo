import { useEffect, useState } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import {
  addDoc,
  collection,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore'
import QRCode from 'qrcode'
import { auth, db } from './firebase'
import { QUESTIONS, AGES } from './questions'

const EMPTY = '아직 응답이 없어요. ① 탭에서 링크를 카톡으로 보내 보세요.'

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0)
const one = (n) => n.toFixed(1)

function calcStats(rs, capacity) {
  const n = rs.length
  const qAvg = QUESTIONS.map((q) => mean(rs.map((r) => r[q.id])))
  const qHigh = QUESTIONS.map((q) =>
    n ? Math.round((rs.filter((r) => r[q.id] >= 4).length / n) * 100) : 0
  )
  const dist = QUESTIONS.map((q) => [1, 2, 3, 4, 5].map((s) => rs.filter((r) => r[q.id] === s).length))
  const overall = mean(qAvg)
  const ageRows = AGES.map((age) => {
    const g = rs.filter((r) => r.age === age)
    return { age, n: g.length, avg: mean(g.map((r) => mean(QUESTIONS.map((q) => r[q.id])))) }
  }).filter((x) => x.n > 0)
  const rate = capacity > 0 ? Math.round((n / capacity) * 100) : null
  return { n, qAvg, qHigh, dist, overall, ageRows, rate }
}

function fmtDate(ts) {
  if (!ts || !ts.toDate) return ''
  const d = ts.toDate()
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const safeName = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_')

function downloadCsv(sel, rs) {
  const head = [
    '응답일시',
    ...QUESTIONS.map((q) => q.short),
    '연령대',
    '참여 정도',
    '좋았던 점',
    '바라는 점',
  ]
  const rows = rs.map((r) => [
    fmtDate(r.createdAt),
    ...QUESTIONS.map((q) => r[q.id]),
    r.age,
    r.attend,
    r.good,
    r.wish,
  ])
  const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'
  const csv = '\uFEFF' + [head, ...rows].map((l) => l.map(esc).join(',')).join('\r\n')
  saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), safeName(`${sel.course}_${sel.round}_응답`) + '.csv')
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch (e) {
    const t = document.createElement('textarea')
    t.value = text
    document.body.appendChild(t)
    t.select()
    document.execCommand('copy')
    t.remove()
  }
}

function CopyBtn({ text, label }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        await copyText(text)
        setOk(true)
        setTimeout(() => setOk(false), 1500)
      }}
    >
      {ok ? '복사했어요 ✔' : label}
    </button>
  )
}

function Bars({ items, max }) {
  return (
    <div className="bars">
      {items.map((it, i) => (
        <div className="bar-col" key={i}>
          <div className="bar-val">{it.text}</div>
          <div className="bar-area">
            <div className="bar" style={{ height: (max ? (it.value / max) * 100 : 0) + '%' }} />
          </div>
          <div className="bar-label">{it.label}</div>
        </div>
      ))}
    </div>
  )
}

function Login() {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function go(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pw)
    } catch (x) {
      setErr('이메일이나 비밀번호를 확인해 주세요.')
    }
    setBusy(false)
  }

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={go}>
        <h2>만족도 조사 관리</h2>
        <p>담당자만 들어올 수 있어요.</p>
        <div className="field">
          <label>담당자 이메일</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <label>비밀번호</label>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required />
        </div>
        {err && <p className="error">{err}</p>}
        <button type="submit" className="btn full" disabled={busy}>
          로그인
        </button>
      </form>
    </div>
  )
}

function NewForm({ onSaved, onCancel }) {
  const [f, setF] = useState({
    org: '',
    course: '정리수납 교육',
    round: '',
    start: '',
    end: '',
    capacity: '',
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const ref = await addDoc(collection(db, 'cohorts'), {
        org: f.org.trim(),
        course: f.course.trim(),
        round: f.round.trim(),
        start: f.start,
        end: f.end,
        capacity: f.capacity ? Number(f.capacity) : 0,
        createdAt: serverTimestamp(),
      })
      await onSaved(ref.id)
    } catch (x) {
      setErr('저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.')
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <div className="field">
        <label>기관 이름</label>
        <input value={f.org} onChange={set('org')} placeholder="예: 행복나눔복지관" />
      </div>
      <div className="field">
        <label>
          과정명<span className="req">*</span>
        </label>
        <input value={f.course} onChange={set('course')} required />
      </div>
      <div className="field">
        <label>
          회차<span className="req">*</span>
        </label>
        <input value={f.round} onChange={set('round')} placeholder="예: 2026년 3기" required />
      </div>
      <div className="field">
        <label>
          시작일<span className="req">*</span>
        </label>
        <input type="date" value={f.start} onChange={set('start')} required />
      </div>
      <div className="field">
        <label>
          종료일<span className="req">*</span>
        </label>
        <input type="date" value={f.end} onChange={set('end')} required />
      </div>
      <div className="field">
        <label>정원(명)</label>
        <input type="number" min="0" value={f.capacity} onChange={set('capacity')} />
        <small>응답률 계산에 써요</small>
      </div>
      {err && <p className="error">{err}</p>}
      <div className="row">
        <button type="submit" className="btn" disabled={busy}>
          저장
        </button>
        <button type="button" className="btn-line" onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  )
}

function Panel({ user }) {
  const [cohorts, setCohorts] = useState([])
  const [selId, setSelId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [tab, setTab] = useState(0)
  const [responses, setResponses] = useState([])
  const [qr, setQr] = useState('')
  const [notes, setNotes] = useState({ opinion: '', plan: '' })

  async function loadCohorts() {
    const snap = await getDocs(query(collection(db, 'cohorts'), orderBy('createdAt', 'desc')))
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    setCohorts(list)
    return list
  }

  useEffect(() => {
    loadCohorts()
      .then((list) => {
        if (list.length) setSelId((cur) => cur || list[0].id)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    setTab(0)
    setNotes({ opinion: '', plan: '' })
    setResponses([])
    if (!selId) return
    const un = onSnapshot(
      query(collection(db, 'responses'), where('cohortId', '==', selId)),
      (s) => {
        const list = s.docs.map((d) => d.data())
        list.sort((x, y) => (x.createdAt ? x.createdAt.toMillis() : 0) - (y.createdAt ? y.createdAt.toMillis() : 0))
        setResponses(list)
      },
      () => setResponses([])
    )
    return un
  }, [selId])

  const sel = cohorts.find((c) => c.id === selId)
  const link = sel ? `${window.location.origin}/?c=${sel.id}` : ''

  useEffect(() => {
    if (!link) {
      setQr('')
      return
    }
    QRCode.toDataURL(link, { width: 480, margin: 2 })
      .then(setQr)
      .catch(() => setQr(''))
  }, [link])

  const st = calcStats(responses, sel ? sel.capacity : 0)
  const rateText = st.rate === null ? '-' : st.rate + '%'
  const range = sel ? `${sel.start} ~ ${sel.end}` : ''
  const empty = st.n === 0

  const kakao = sel
    ? `[${sel.org || '우리 기관'}] ${sel.course} 만족도 조사\n\n${sel.round} 교육에 함께해 주셔서 감사합니다.\n더 좋은 교육을 위해 1분만 의견을 들려주세요.\n(이름·전화번호는 묻지 않아요)\n\n👉 ${link}`
    : ''

  const goods = responses.map((r) => r.good).filter((t) => t && t.trim())
  const wishes = responses.map((r) => r.wish).filter((t) => t && t.trim())
  const today = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div className="admin">
      <header className="topbar no-print">
        <b>정리수납 만족도 조사 관리</b>
        <span className="who">
          {user.email}
          <button type="button" className="btn-light" onClick={() => signOut(auth)}>
            로그아웃
          </button>
        </span>
      </header>

      <div className="admin-body">
        <aside className="side no-print">
          <button type="button" className="btn full" onClick={() => setCreating(true)}>
            + 새 회차 만들기
          </button>
          {cohorts.map((c) => (
            <button
              type="button"
              key={c.id}
              className={'cohort-card' + (c.id === selId && !creating ? ' on' : '')}
              onClick={() => {
                setCreating(false)
                setSelId(c.id)
              }}
            >
              <b>{c.course}</b>
              <span>
                {c.round} · {c.start}
              </span>
            </button>
          ))}
        </aside>

        <main className="main">
          {creating && (
            <NewForm
              onCancel={() => setCreating(false)}
              onSaved={async (id) => {
                await loadCohorts()
                setSelId(id)
                setCreating(false)
              }}
            />
          )}

          {!creating && sel && (
            <>
              <h2 className="admin-head no-print">
                {sel.course} {sel.round} · {range}
              </h2>
              <div className="tabs no-print">
                {['① 링크·QR·카톡', '② 통계', '③ 주관식', '④ 결과보고서'].map((t, i) => (
                  <button type="button" key={t} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>
                    {t}
                  </button>
                ))}
              </div>

              {tab === 0 && (
                <div className="two">
                  <div>
                    <div className="card">
                      <h3>설문 링크</h3>
                      <div className="linkbox">{link}</div>
                      <CopyBtn text={link} label="링크 복사" />
                    </div>
                    <div className="card">
                      <h3>카톡으로 보낼 문구</h3>
                      <pre className="kakao">{kakao}</pre>
                      <CopyBtn text={kakao} label="카톡 문구 복사" />
                    </div>
                  </div>
                  <div className="card center">
                    <h3>QR코드 (교육장에 붙이기)</h3>
                    {qr && <img className="qr" src={qr} alt="QR코드" />}
                    <div>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          const a = document.createElement('a')
                          a.href = qr
                          a.download = safeName(`${sel.course}_${sel.round}_QR`) + '.png'
                          document.body.appendChild(a)
                          a.click()
                          a.remove()
                        }}
                      >
                        QR 그림 내려받기
                      </button>
                    </div>
                    <p>
                      지금까지 응답 {st.n}명 · 응답률 {rateText}
                    </p>
                  </div>
                </div>
              )}

              {tab === 1 &&
                (empty ? (
                  <div className="card">{EMPTY}</div>
                ) : (
                  <>
                    <div className="stats">
                      <div className="card stat">
                        <span>응답 수</span>
                        <b>{st.n}명</b>
                      </div>
                      <div className="card stat">
                        <span>응답률</span>
                        <b>{rateText}</b>
                      </div>
                      <div className="card stat">
                        <span>전체 만족도 평균</span>
                        <b>{one(st.overall)}점</b>
                        <small>5점 만점</small>
                      </div>
                      <div className="card stat">
                        <span>교육 내용 만족(4~5점)</span>
                        <b>{st.qHigh[0]}%</b>
                      </div>
                    </div>

                    <div className="card">
                      <h3>문항별 평균 (5점 만점)</h3>
                      <Bars
                        max={5}
                        items={QUESTIONS.map((q, i) => ({
                          label: q.short,
                          value: st.qAvg[i],
                          text: one(st.qAvg[i]),
                        }))}
                      />
                    </div>

                    <div className="qgrid">
                      {QUESTIONS.map((q, i) => (
                        <div className="card" key={q.id}>
                          <h3>
                            {q.short} 평균 {one(st.qAvg[i])}
                          </h3>
                          <Bars
                            max={Math.max(1, ...st.dist[i])}
                            items={st.dist[i].map((c, k) => ({
                              label: k + 1 + '점',
                              value: c,
                              text: c + '명',
                            }))}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="card">
                      <h3>연령대별 평균</h3>
                      <Bars
                        max={5}
                        items={st.ageRows.map((r) => ({
                          label: `${r.age} (${r.n}명)`,
                          value: r.avg,
                          text: one(r.avg),
                        }))}
                      />
                    </div>

                    <button type="button" className="btn" onClick={() => downloadCsv(sel, responses)}>
                      엑셀(CSV) 내려받기
                    </button>
                  </>
                ))}

              {tab === 2 &&
                (empty ? (
                  <div className="card">{EMPTY}</div>
                ) : (
                  <div className="two">
                    <div className="card">
                      <h3>좋았던 점</h3>
                      <ul className="opinions">
                        {goods.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="card">
                      <h3>바라는 점</h3>
                      <ul className="opinions">
                        {wishes.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}

              {tab === 3 &&
                (empty ? (
                  <div className="card">{EMPTY}</div>
                ) : (
                  <>
                    <div className="card print-hint no-print">
                      <p>
                        아래 두 칸에 의견을 쓰고 인쇄를 누른 뒤, 프린터를 PDF로 저장으로 고르면 보고서 파일이
                        만들어져요.
                      </p>
                      <button type="button" className="btn" onClick={() => window.print()}>
                        인쇄 / PDF 저장
                      </button>
                    </div>

                    <div className="sheet-scroll">
                      <div className="sheet">
                        <h1>{sel.course} 만족도 조사 결과보고</h1>
                        <table className="info">
                          <tbody>
                            <tr>
                              <th>사업명</th>
                              <td>
                                {sel.course} ({sel.round})
                              </td>
                            </tr>
                            <tr>
                              <th>기관</th>
                              <td>{sel.org || '우리 기관'}</td>
                            </tr>
                            <tr>
                              <th>교육 기간</th>
                              <td>{range}</td>
                            </tr>
                            <tr>
                              <th>조사 방법</th>
                              <td>온라인 설문(카카오톡 링크), 익명</td>
                            </tr>
                            <tr>
                              <th>응답 수</th>
                              <td>
                                {st.n}명
                                {sel.capacity > 0 && ` (정원 ${sel.capacity}명 · 응답률 ${rateText})`}
                              </td>
                            </tr>
                            <tr>
                              <th>전체 만족도</th>
                              <td>{one(st.overall)}점 / 5점</td>
                            </tr>
                          </tbody>
                        </table>

                        <h3>1. 문항별 결과</h3>
                        <div className="rep-grid">
                          <table className="rtable">
                            <thead>
                              <tr>
                                <th>문항</th>
                                <th>평균</th>
                                <th>4~5점 비율</th>
                              </tr>
                            </thead>
                            <tbody>
                              {QUESTIONS.map((q, i) => (
                                <tr key={q.id}>
                                  <td>{q.short}</td>
                                  <td>{one(st.qAvg[i])}</td>
                                  <td>{st.qHigh[i]}%</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <Bars
                            max={5}
                            items={QUESTIONS.map((q, i) => ({
                              label: q.short,
                              value: st.qAvg[i],
                              text: one(st.qAvg[i]),
                            }))}
                          />
                        </div>

                        <h3>2. 이용자 의견</h3>
                        <div className="rep-op">
                          <div>
                            <b>좋았던 점</b>
                            <ul>
                              {goods.slice(0, 4).map((t, i) => (
                                <li key={i}>{t}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <b>바라는 점</b>
                            <ul>
                              {wishes.slice(0, 4).map((t, i) => (
                                <li key={i}>{t}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <h3>3. 담당자 의견</h3>
                        <textarea
                          rows={3}
                          placeholder="결과를 보고 느낀 점을 써 주세요."
                          value={notes.opinion}
                          onChange={(e) => setNotes({ ...notes, opinion: e.target.value })}
                        />

                        <h3>4. 개선 계획</h3>
                        <textarea
                          rows={3}
                          placeholder="다음 회차에 바꿀 점을 써 주세요."
                          value={notes.plan}
                          onChange={(e) => setNotes({ ...notes, plan: e.target.value })}
                        />

                        <p className="sign">작성일 {today} · 담당자 ____________ (인)</p>
                      </div>
                    </div>
                  </>
                ))}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export default function Admin() {
  const [user, setUser] = useState(undefined)
  useEffect(() => onAuthStateChanged(auth, setUser), [])
  if (user === undefined) return null
  if (!user) return <Login />
  return <Panel user={user} />
}
