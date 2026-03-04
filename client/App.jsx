import { useState, useEffect, useRef, useCallback } from 'react'

// ─── Phone validation ────────────────────────────────────────────────────────
const isValidE164 = (n) => /^\+[1-9]\d{1,14}$/.test(n.trim())

// ─── Status config ───────────────────────────────────────────────────────────
const STATUS = {
  idle:          { label: 'STANDBY',     color: '#3a3a3a', glow: false, pulse: false },
  queued:        { label: 'CONNECTING',  color: '#f59e0b', glow: true,  pulse: true  },
  ringing:       { label: 'RINGING',     color: '#f59e0b', glow: true,  pulse: true  },
  'in-progress': { label: 'LINE ACTIVE', color: '#00ff9d', glow: true,  pulse: true  },
  ended:         { label: 'CALL ENDED',  color: '#60a5fa', glow: false, pulse: false },
  failed:        { label: 'SIGNAL LOST', color: '#ef4444', glow: false, pulse: false },
  error:         { label: 'SYS ERROR',   color: '#ef4444', glow: false, pulse: false },
}

// ─── Waveform bars ───────────────────────────────────────────────────────────
const WAVE_COUNT = 28
const WAVE_DELAYS = Array.from({ length: WAVE_COUNT }, (_, i) =>
  ((i * 0.13 + (i % 3) * 0.07 + (i % 7) * 0.05) % 1).toFixed(2) + 's'
)

// ─── Format mm:ss ─────────────────────────────────────────────────────────────
const fmtTime = (s) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export default function App() {
  const [phone, setPhone]         = useState('')
  const [intent, setIntent]       = useState('')
  const [phoneErr, setPhoneErr]   = useState('')
  const [callId, setCallId]       = useState(null)
  const [status, setStatus]       = useState('idle')
  const [transcript, setTx]       = useState(null)
  const [summary, setSummary]     = useState(null)
  const [outcome, setOutcome]     = useState(null)
  const [apiErr, setApiErr]       = useState(null)
  const [loading, setLoading]     = useState(false)
  const [elapsed, setElapsed]     = useState(0)

  const pollRef   = useRef(null)
  const timerRef  = useRef(null)
  const txRef     = useRef(null)

  const cfg       = STATUS[status] ?? STATUS.idle
  const isActive  = status === 'queued' || status === 'ringing' || status === 'in-progress'
  const isDone    = status === 'ended' || status === 'failed' || status === 'error'

  // Auto-scroll transcript
  useEffect(() => {
    if (txRef.current) txRef.current.scrollTop = txRef.current.scrollHeight
  }, [transcript])

  // Call timer
  useEffect(() => {
    if (status === 'in-progress') {
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000)
    } else {
      clearInterval(timerRef.current)
      if (status === 'idle') setElapsed(0)
    }
    return () => clearInterval(timerRef.current)
  }, [status])

  const stopPolling = useCallback(() => {
    clearInterval(pollRef.current)
    pollRef.current = null
  }, [])

  const poll = useCallback(async (id) => {
    try {
      const res  = await fetch(`/api/call-status/${id}`)
      const data = await res.json()
      if (data.error) {
        setApiErr(data.error); setStatus('error'); stopPolling(); return
      }
      setStatus(data.status)
      if (data.transcript) setTx(data.transcript)
      if (data.summary)    setSummary(data.summary)
      if (data.status === 'ended' || data.status === 'failed') {
        setOutcome(data.outcome); stopPolling()
      }
    } catch (err) {
      setApiErr(err.message); setStatus('error'); stopPolling()
    }
  }, [stopPolling])

  const handleCall = async () => {
    setPhoneErr(''); setApiErr(null); setTx(null); setSummary(null); setOutcome(null)

    if (!isValidE164(phone)) {
      setPhoneErr('Must be E.164 format — e.g. +4915123456789'); return
    }
    if (!intent.trim()) return

    setLoading(true); setStatus('queued')

    try {
      const res  = await fetch('/api/initiate-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: phone, intent }),
      })
      const data = await res.json()
      if (data.error) {
        setApiErr(data.error); setStatus('error'); setLoading(false); return
      }
      setCallId(data.callId)
      setLoading(false)
      pollRef.current = setInterval(() => poll(data.callId), 2000)
    } catch (err) {
      setApiErr(err.message); setStatus('error'); setLoading(false)
    }
  }

  const handleReset = () => {
    stopPolling()
    setCallId(null); setStatus('idle'); setTx(null)
    setSummary(null); setOutcome(null); setApiErr(null); setElapsed(0)
  }

  // ─── Parse transcript lines ─────────────────────────────────────────────
  const txLines = (transcript || '')
    .split('\n')
    .filter(Boolean)
    .map((line, i) => {
      const m = line.match(/^(ASSISTANT|USER|BOT|HUMAN|assistant|user|bot|human|AI|ai):\s*(.*)/)
      if (m) {
        const isAI = /^(assistant|bot|ai)$/i.test(m[1])
        return { i, role: isAI ? 'ai' : 'user', text: m[2] }
      }
      return { i, role: null, text: line }
    })

  return (
    <>
      {/* ─── Global styles ────────────────────────────────────────────────── */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=VT323:wght@400&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          --green:      #00ff9d;
          --green-glow: rgba(0,255,157,0.35);
          --green-dim:  rgba(0,255,157,0.12);
          --amber:      #f59e0b;
          --red:        #ef4444;
          --blue:       #60a5fa;
          --bg:         #070709;
          --bg-panel:   #0c0c0f;
          --bg-input:   #0f0f12;
          --border:     #1a1a20;
          --border-hi:  #2a2a35;
          --text:       #b0b0c0;
          --text-dim:   #484858;
          --mono:       'Share Tech Mono', 'Courier New', monospace;
          --display:    'VT323', monospace;
        }

        html, body { height: 100%; }

        body {
          background: var(--bg);
          color: var(--text);
          font-family: var(--mono);
          min-height: 100vh;
          overflow-x: hidden;
        }

        /* CRT scanlines */
        body::before {
          content: '';
          position: fixed; inset: 0;
          background: repeating-linear-gradient(
            0deg,
            transparent 0px, transparent 2px,
            rgba(0,255,157,0.018) 2px, rgba(0,255,157,0.018) 4px
          );
          pointer-events: none;
          z-index: 9999;
        }

        /* Vignette */
        body::after {
          content: '';
          position: fixed; inset: 0;
          background: radial-gradient(ellipse at 50% 40%, transparent 55%, rgba(0,0,0,0.75) 100%);
          pointer-events: none;
          z-index: 9998;
        }

        /* ── Layout ── */
        .root {
          max-width: 700px;
          margin: 0 auto;
          padding: 2.5rem 1.5rem 3rem;
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        /* ── Header ── */
        .hd {
          padding-bottom: 1.5rem;
          margin-bottom: 0.5rem;
          border-bottom: 1px solid var(--border);
        }
        .hd-logo {
          font-family: var(--display);
          font-size: clamp(2rem, 8vw, 3.2rem);
          color: var(--green);
          letter-spacing: 0.08em;
          line-height: 1;
          text-shadow:
            0 0 12px var(--green-glow),
            0 0 40px rgba(0,255,157,0.12),
            0 0 80px rgba(0,255,157,0.06);
        }
        .hd-sub {
          font-size: 0.62rem;
          color: var(--text-dim);
          letter-spacing: 0.28em;
          text-transform: uppercase;
          margin-top: 0.2rem;
        }
        .hd-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 1.5rem;
          margin-top: 0.8rem;
        }
        .hd-tag {
          font-size: 0.6rem;
          color: var(--text-dim);
          letter-spacing: 0.18em;
          text-transform: uppercase;
        }
        .hd-tag::before { content: '// '; color: var(--green); opacity: 0.35; }

        /* ── Panel ── */
        .panel {
          border: 1px solid var(--border);
          background: var(--bg-panel);
          position: relative;
        }
        .panel + .panel { margin-top: 2px; }

        .panel-hd {
          display: flex;
          align-items: center;
          gap: 0.6rem;
          padding: 0.45rem 0.9rem;
          border-bottom: 1px solid var(--border);
          font-size: 0.58rem;
          color: var(--text-dim);
          letter-spacing: 0.25em;
          text-transform: uppercase;
          background: rgba(0,255,157,0.015);
        }
        .panel-dot {
          width: 5px; height: 5px;
          border-radius: 50%;
          background: var(--text-dim);
          flex-shrink: 0;
        }
        .panel-bd { padding: 1.1rem 0.9rem; }

        /* ── Form fields ── */
        .field { margin-bottom: 0.9rem; }
        .field:last-child { margin-bottom: 0; }

        .lbl {
          display: block;
          font-size: 0.58rem;
          color: var(--text-dim);
          letter-spacing: 0.28em;
          text-transform: uppercase;
          margin-bottom: 0.35rem;
        }

        .inp, .ta {
          width: 100%;
          background: var(--bg-input);
          border: 1px solid var(--border);
          color: var(--green);
          font-family: var(--mono);
          font-size: 0.92rem;
          padding: 0.55rem 0.7rem;
          outline: none;
          transition: border-color 0.12s, box-shadow 0.12s;
          caret-color: var(--green);
          letter-spacing: 0.04em;
          border-radius: 0;
          -webkit-appearance: none;
        }
        .inp:focus, .ta:focus {
          border-color: rgba(0,255,157,0.5);
          box-shadow:
            0 0 0 1px rgba(0,255,157,0.1),
            inset 0 0 24px rgba(0,255,157,0.025);
        }
        .inp::placeholder, .ta::placeholder { color: var(--text-dim); font-family: var(--mono); }
        .inp.err { border-color: rgba(239,68,68,0.6); }

        .ta { resize: none; height: 76px; line-height: 1.5; }

        .err-msg {
          font-size: 0.62rem;
          color: var(--red);
          margin-top: 0.3rem;
          letter-spacing: 0.12em;
        }
        .err-msg::before { content: '▲ '; }

        /* ── Call button ── */
        .call-btn {
          width: 100%;
          background: transparent;
          border: 1px solid var(--green);
          color: var(--green);
          font-family: var(--display);
          font-size: 1.35rem;
          letter-spacing: 0.35em;
          text-transform: uppercase;
          padding: 0.85rem;
          cursor: pointer;
          position: relative;
          overflow: hidden;
          transition: background 0.15s, box-shadow 0.15s;
          margin-top: 2px;
        }
        .call-btn:hover:not(:disabled) {
          background: rgba(0,255,157,0.06);
          box-shadow:
            0 0 24px rgba(0,255,157,0.18),
            inset 0 0 24px rgba(0,255,157,0.04);
        }
        .call-btn:active:not(:disabled) { transform: scale(0.997); }
        .call-btn:disabled {
          border-color: var(--border-hi);
          color: var(--text-dim);
          cursor: not-allowed;
        }
        .call-btn.loading::after {
          content: '';
          position: absolute;
          bottom: 0; left: -100%;
          width: 100%; height: 1px;
          background: linear-gradient(90deg, transparent, var(--green), transparent);
          animation: scan 1.4s linear infinite;
        }
        @keyframes scan { to { left: 100%; } }

        /* ── Status row ── */
        .st-row {
          display: flex;
          align-items: center;
          gap: 0.9rem;
        }
        .st-ring {
          position: relative;
          width: 12px; height: 12px;
          flex-shrink: 0;
        }
        .st-dot {
          position: absolute;
          inset: 0;
          border-radius: 50%;
          background: currentColor;
        }
        .st-pulse {
          position: absolute;
          inset: -5px;
          border-radius: 50%;
          border: 1px solid currentColor;
          opacity: 0;
          animation: pulse 1.6s ease-out infinite;
        }
        .st-pulse-2 {
          animation-delay: 0.55s;
        }
        @keyframes pulse {
          0%   { transform: scale(1);   opacity: 0.7; }
          100% { transform: scale(3.0); opacity: 0;   }
        }
        .st-label {
          font-family: var(--display);
          font-size: 1.55rem;
          letter-spacing: 0.18em;
        }
        .st-timer {
          margin-left: auto;
          font-size: 0.72rem;
          color: var(--text-dim);
          font-variant-numeric: tabular-nums;
          letter-spacing: 0.12em;
        }

        /* ── Waveform ── */
        .wave {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 3px;
          height: 34px;
          margin-top: 1rem;
        }
        .wave-bar {
          width: 3px;
          border-radius: 2px;
          background: var(--green);
          animation: wv 0.9s ease-in-out infinite;
        }
        @keyframes wv {
          0%, 100% { height: 3px;  opacity: 0.25; }
          50%       { height: 30px; opacity: 0.75; }
        }

        /* ── Transcript ── */
        .tx-wrap {
          max-height: 260px;
          overflow-y: auto;
          scrollbar-width: thin;
          scrollbar-color: var(--border-hi) transparent;
        }
        .tx-wrap::-webkit-scrollbar { width: 3px; }
        .tx-wrap::-webkit-scrollbar-thumb { background: var(--border-hi); }

        .tx-line {
          display: flex;
          gap: 0.6rem;
          padding: 0.22rem 0;
          font-size: 0.78rem;
          line-height: 1.6;
          border-bottom: 1px solid rgba(255,255,255,0.03);
        }
        .tx-line:last-child { border-bottom: none; }

        .tx-role {
          font-size: 0.58rem;
          letter-spacing: 0.18em;
          flex-shrink: 0;
          width: 2.8rem;
          padding-top: 0.22rem;
          text-transform: uppercase;
        }
        .tx-role.ai   { color: var(--green); opacity: 0.65; }
        .tx-role.user { color: var(--amber); opacity: 0.65; }
        .tx-role.none { color: var(--text-dim); }

        .tx-text { flex: 1; color: var(--text); }

        /* ── Summary ── */
        .summary-text {
          font-size: 0.82rem;
          line-height: 1.65;
          color: var(--text);
        }

        /* ── Outcome banner ── */
        .outcome {
          display: flex;
          align-items: center;
          gap: 0.9rem;
          padding: 0.9rem 1rem;
          border: 1px solid;
          font-family: var(--display);
          font-size: 1.2rem;
          letter-spacing: 0.12em;
          margin-top: 2px;
        }
        .outcome.ok {
          border-color: rgba(0,255,157,0.4);
          color: var(--green);
          background: rgba(0,255,157,0.04);
          box-shadow: 0 0 20px rgba(0,255,157,0.07);
        }
        .outcome.fail {
          border-color: rgba(239,68,68,0.4);
          color: var(--red);
          background: rgba(239,68,68,0.04);
        }
        .outcome.unknown {
          border-color: var(--border-hi);
          color: var(--text);
        }
        .outcome-icon { font-size: 1.4rem; }

        /* ── API error ── */
        .api-err {
          padding: 0.7rem 0.9rem;
          border: 1px solid rgba(239,68,68,0.35);
          color: var(--red);
          font-size: 0.75rem;
          background: rgba(239,68,68,0.04);
          line-height: 1.5;
          margin-top: 2px;
        }
        .api-err-lbl { opacity: 0.7; margin-right: 0.4rem; letter-spacing: 0.15em; }

        /* ── Call ID pill ── */
        .call-id {
          margin-left: auto;
          font-size: 0.55rem;
          color: var(--text-dim);
          letter-spacing: 0.1em;
          max-width: 260px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        /* ── Reset button ── */
        .reset-btn {
          width: 100%;
          background: transparent;
          border: 1px solid var(--border-hi);
          color: var(--text-dim);
          font-family: var(--mono);
          font-size: 0.62rem;
          letter-spacing: 0.25em;
          text-transform: uppercase;
          padding: 0.5rem;
          cursor: pointer;
          transition: all 0.12s;
          margin-top: 2px;
        }
        .reset-btn:hover { border-color: var(--text-dim); color: var(--text); }

        /* ── Queued hint ── */
        .queue-hint {
          margin-top: 0.8rem;
          font-size: 0.68rem;
          color: var(--text-dim);
          display: flex;
          align-items: center;
          gap: 0.4rem;
        }
        .blink { animation: blink 1s step-end infinite; }
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }

        /* ── Footer ── */
        .footer {
          margin-top: auto;
          padding-top: 1.5rem;
          border-top: 1px solid var(--border);
          display: flex;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 0.5rem;
          font-size: 0.58rem;
          color: var(--text-dim);
          letter-spacing: 0.15em;
        }
      `}</style>

      <div className="root">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <header className="hd">
          <div className="hd-logo">TELEFON<span style={{ opacity: 0.5 }}>_</span>JOKER</div>
          <div className="hd-sub">AI CALL OPERATOR SYSTEM</div>
          <div className="hd-tags">
            <span className="hd-tag">anthropic / claude-sonnet-4-20250514</span>
            <span className="hd-tag">vapi telephony bridge</span>
            <span className="hd-tag">e2e encrypted</span>
          </div>
        </header>

        {/* ── Input panel ─────────────────────────────────────────────────── */}
        <div className="panel">
          <div className="panel-hd">
            <span className="panel-dot" style={isActive ? { background: 'var(--green)' } : {}} />
            MISSION PARAMETERS
          </div>
          <div className="panel-bd">
            <div className="field">
              <label className="lbl">TARGET NUMBER // E.164 FORMAT</label>
              <input
                className={`inp${phoneErr ? ' err' : ''}`}
                type="tel"
                value={phone}
                onChange={(e) => { setPhone(e.target.value); setPhoneErr('') }}
                placeholder="+4915123456789"
                disabled={isActive || isDone}
                autoComplete="off"
              />
              {phoneErr && <div className="err-msg">{phoneErr}</div>}
            </div>
            <div className="field">
              <label className="lbl">CALL INTENT // MISSION OBJECTIVE</label>
              <textarea
                className="ta"
                value={intent}
                onChange={(e) => setIntent(e.target.value)}
                placeholder="Book a table for 2 at 8pm tonight at a restaurant called..."
                disabled={isActive || isDone}
              />
            </div>
          </div>
        </div>

        {/* ── Call button ─────────────────────────────────────────────────── */}
        {!isDone && !isActive && (
          <button
            className={`call-btn${loading ? ' loading' : ''}`}
            onClick={handleCall}
            disabled={loading || !phone.trim() || !intent.trim()}
          >
            {loading ? '[ INITIATING... ]' : '[ INITIATE CALL ]'}
          </button>
        )}

        {/* ── Status panel ────────────────────────────────────────────────── */}
        {status !== 'idle' && (
          <div className="panel">
            <div className="panel-hd">
              <span className="panel-dot" style={{ background: cfg.color }} />
              SIGNAL STATUS
              {callId && <span className="call-id">ID: {callId}</span>}
            </div>
            <div className="panel-bd">
              <div className="st-row">
                <div className="st-ring" style={{ color: cfg.color }}>
                  <div className="st-dot" />
                  {cfg.pulse && <><div className="st-pulse" /><div className="st-pulse st-pulse-2" /></>}
                </div>
                <span className="st-label" style={{ color: cfg.color }}>{cfg.label}</span>
                {status === 'in-progress' && (
                  <span className="st-timer">
                    {fmtTime(elapsed)}<span className="blink"> _</span>
                  </span>
                )}
              </div>

              {status === 'in-progress' && (
                <div className="wave">
                  {WAVE_DELAYS.map((delay, i) => (
                    <div
                      key={i}
                      className="wave-bar"
                      style={{ animationDelay: delay }}
                    />
                  ))}
                </div>
              )}

              {(status === 'queued' || status === 'ringing') && (
                <div className="queue-hint">
                  <span className="blink" style={{ color: 'var(--amber)' }}>▸</span>
                  Dialing target — awaiting connection...
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Summary ─────────────────────────────────────────────────────── */}
        {summary && (
          <div className="panel">
            <div className="panel-hd">
              <span className="panel-dot" style={{ background: 'var(--blue)' }} />
              MISSION SUMMARY
            </div>
            <div className="panel-bd">
              <p className="summary-text">{summary}</p>
            </div>
          </div>
        )}

        {/* ── Transcript ──────────────────────────────────────────────────── */}
        {transcript && (
          <div className="panel">
            <div className="panel-hd">
              <span className="panel-dot" />
              CALL TRANSCRIPT
              <span style={{ marginLeft: 'auto', fontSize: '0.55rem', letterSpacing: '0.1em' }}>
                {txLines.length} LINES
              </span>
            </div>
            <div className="panel-bd">
              <div className="tx-wrap" ref={txRef}>
                {txLines.map(({ i, role, text }) => (
                  <div key={i} className="tx-line">
                    <span className={`tx-role${role ? ' ' + role : ' none'}`}>
                      {role === 'ai' ? '[AI]' : role === 'user' ? '[USR]' : '···'}
                    </span>
                    <span className="tx-text">{text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Outcome banner ──────────────────────────────────────────────── */}
        {outcome !== null && (
          <div
            className={`outcome ${
              outcome?.success === true
                ? 'ok'
                : outcome?.success === false
                ? 'fail'
                : 'unknown'
            }`}
          >
            <span className="outcome-icon">
              {outcome?.success === true ? '✓' : outcome?.success === false ? '✗' : '?'}
            </span>
            <span>
              {outcome?.success === true
                ? 'TASK COMPLETED SUCCESSFULLY'
                : outcome?.success === false
                ? `MISSION FAILED${
                    outcome?.reason
                      ? ` — ${outcome.reason.replace(/-/g, ' ').toUpperCase()}`
                      : ''
                  }`
                : `CALL ENDED — ${(outcome?.reason || 'unknown').replace(/-/g, ' ').toUpperCase()}`}
            </span>
          </div>
        )}

        {/* ── API error ───────────────────────────────────────────────────── */}
        {apiErr && (
          <div className="api-err">
            <span className="api-err-lbl">! ERR:</span>
            {apiErr}
          </div>
        )}

        {/* ── Reset ───────────────────────────────────────────────────────── */}
        {isDone && (
          <button className="reset-btn" onClick={handleReset}>
            [ NEW MISSION ]
          </button>
        )}

        {/* ── Footer ──────────────────────────────────────────────────────── */}
        <footer className="footer">
          <span>TELEFONJOKER // AI OPERATOR SYSTEM</span>
          <span>VAPI + CLAUDE SONNET 4.5</span>
        </footer>

      </div>
    </>
  )
}
