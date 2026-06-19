import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)
  const { login }  = useAuth()
  const navigate   = useNavigate()

  const handleSubmit = async e => {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      await login(username, password)
      navigate('/')
    } catch (err) {
      setError(err.response?.data?.detail || 'Неверный логин или пароль')
    } finally { setLoading(false) }
  }

  const inputStyle = {
    width: '100%', height: 40,
    border: '0.5px solid rgba(255,255,255,0.12)',
    borderRadius: 6, background: 'rgba(255,255,255,0.05)',
    color: '#f0f0ee', fontSize: 13,
    fontFamily: 'Inter, sans-serif', fontWeight: 300,
    padding: '0 14px', outline: 'none', transition: 'border-color 0.15s',
    boxSizing: 'border-box',
  }

  const labelStyle = {
    display: 'block', fontSize: 10, fontWeight: 500,
    letterSpacing: '0.8px', textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.35)', marginBottom: 6,
    fontFamily: 'Inter, sans-serif',
  }

  return (
    <>
      <style>{`
        html, body, #root { background: #28292e; margin: 0; padding: 0; }
        @supports (-webkit-touch-callout: none) {
          .login-wrap { min-height: -webkit-fill-available; }
        }
      `}</style>
      <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500&family=Inter:wght@300;400;500&display=swap" rel="stylesheet" />

      <div className="login-wrap" style={{
        minHeight: '100vh',
        background: '#28292e',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '20px 20px',
        fontFamily: 'Inter, sans-serif',
        boxSizing: 'border-box',
      }}>
        <div style={{ width: '100%', maxWidth: 360 }}>

          {/* Лого */}
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 500, color: '#f0f0ee', letterSpacing: '-0.3px', marginBottom: 4 }}>
              Фотоархив
            </div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)', fontWeight: 300 }}>
              Администрация г. Дубна
            </div>
          </div>

          {/* Форма */}
          <div style={{ background: '#30323a', borderRadius: 10, border: '0.5px solid rgba(255,255,255,0.08)', padding: 28 }}>

            {error && (
              <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 6, marginBottom: 16, background: 'rgba(192,57,43,0.15)', color: '#e88a80', border: '0.5px solid rgba(192,57,43,0.3)', fontWeight: 300 }}>
                {error}
              </div>
            )}

            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Логин</label>
              <input type="text" value={username} onChange={e => setUsername(e.target.value)}
                placeholder="Введите логин" required autoFocus style={inputStyle}
                onFocus={e => e.target.style.borderColor = 'rgba(255,255,255,0.3)'}
                onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.12)'} />
            </div>

            <div style={{ marginBottom: 22 }}>
              <label style={labelStyle}>Пароль</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                placeholder="Введите пароль" required style={inputStyle}
                onFocus={e => e.target.style.borderColor = 'rgba(255,255,255,0.3)'}
                onBlur={e => e.target.style.borderColor = 'rgba(255,255,255,0.12)'} />
            </div>

            <button type="button" onClick={handleSubmit} disabled={loading}
              style={{ width: '100%', height: 40, background: '#f0f0ee', color: '#28292e', border: 'none', borderRadius: 6, fontSize: 13, fontFamily: 'Inter, sans-serif', fontWeight: 500, cursor: 'pointer', opacity: loading ? 0.5 : 1, transition: 'opacity 0.15s', letterSpacing: '0.2px' }}
              onMouseEnter={e => { if (!loading) e.currentTarget.style.opacity = '0.88' }}
              onMouseLeave={e => e.currentTarget.style.opacity = loading ? '0.5' : '1'}>
              {loading ? 'Вход…' : 'Войти'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}