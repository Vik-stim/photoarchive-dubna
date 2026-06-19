import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useState, useEffect, useRef } from 'react'
import api from '../api'

export default function Header() {
  const { user, logout, isAdmin, isEditor } = useAuth()
  const navigate = useNavigate()
  const [status, setStatus]     = useState(null)
  const [showDone, setShowDone] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const wasProcessing           = useRef(false)
  const doneTimer               = useRef(null)
  const menuRef                 = useRef(null)
  const initialPending          = useRef(null)

  useEffect(() => {
    if (!isEditor) return
    const fetchStatus = () => {
      api.get('/processing-status').then(r => {
        const s = r.data
        setStatus(s)
        if (s.is_processing && initialPending.current === null) {
          initialPending.current = s.pending
        }
        if (wasProcessing.current && !s.is_processing) {
          setShowDone(true)
          clearTimeout(doneTimer.current)
          doneTimer.current = setTimeout(() => setShowDone(false), 5000)
          initialPending.current = null
        }
        wasProcessing.current = s.is_processing
      }).catch(() => {})
    }
    fetchStatus()
    const interval = setInterval(fetchStatus, 10000)
    return () => { clearInterval(interval); clearTimeout(doneTimer.current) }
  }, [isEditor])

  useEffect(() => {
    const handleClick = e => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const handleLogout = () => { logout(); navigate('/login'); setMenuOpen(false) }
  const roleLabel = { admin: 'Администратор', editor: 'Редактор', user: 'Пользователь' }

  const links = [
    ['/', 'Архив'], ['/people', 'Люди'],
    ...(isAdmin ? [['/admin/users','Пользователи'],['/admin/tags','Теги'],['/admin/register-person','+ Человек']] : [])
  ]

  const sessionTotal = initialPending.current || status?.pending || 1
  const sessionDone  = Math.max(0, sessionTotal - (status?.pending || 0))
  const sessionPct   = Math.round((sessionDone / sessionTotal) * 100)

  const navLinkStyle = {
    fontSize: 12, fontWeight: 400, color: '#9a9b9f', textDecoration: 'none',
    letterSpacing: '0.2px', fontFamily: 'Inter, sans-serif', transition: 'color 0.15s',
    whiteSpace: 'nowrap'
  }

  return (
    <div ref={menuRef}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500&family=Inter:wght@300;400;500&display=swap');
        .header-nav { display: flex; gap: 20px; align-items: center; overflow: hidden; }
        .header-user { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
        .header-role { font-size: 10px; color: #9a9b9f; background: #44454a; padding: 2px 10px; border-radius: 20px; font-family: Inter, sans-serif; letter-spacing: 0.2px; white-space: nowrap; }
        .header-username { font-size: 12px; color: #6c6d72; font-family: Inter, sans-serif; font-weight: 300; white-space: nowrap; }
        @media (max-width: 768px) {
          .header-nav { display: none !important; }
          .header-role { display: none; }
          .header-username { display: none; }
          .header-menu-btn { display: flex !important; }
        }
        .header-menu-btn { display: none; flex-direction: column; gap: 4px; cursor: pointer; background: none; border: none; padding: 4px; }
        .header-menu-btn span { display: block; width: 18px; height: 1.5px; background: #9a9b9f; transition: all 0.2s; }
        .mobile-menu { display: none; background: #2e3035; border-bottom: 0.5px solid #3a3b40; }
        .mobile-menu.open { display: block; }
        .mobile-menu a { display: block; padding: 12px 24px; font-size: 13px; color: #9a9b9f; text-decoration: none; font-family: Inter, sans-serif; border-bottom: 0.5px solid #3a3b40; }
        .mobile-menu a:last-child { border-bottom: none; }
        .mobile-menu-footer { padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; }
        .mobile-menu-footer span { font-size: 11px; color: #6c6d72; font-family: Inter, sans-serif; }
      `}</style>

      <header style={{ background: '#38393e', padding: '0 24px', height: 50, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>

        <Link to="/" style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 16, fontWeight: 500, color: '#f0f0ee', textDecoration: 'none', letterSpacing: '-0.3px', flexShrink: 0 }}>
          Фотоархив <span style={{ color: '#6c6d72', fontWeight: 400 }}>· Дубна</span>
        </Link>

        <nav className="header-nav">
          {links.map(([to, label]) => (
            <Link key={to} to={to} style={navLinkStyle}
              onMouseEnter={e => e.target.style.color = '#f0f0ee'}
              onMouseLeave={e => e.target.style.color = '#9a9b9f'}>
              {label}
            </Link>
          ))}
        </nav>

        <div className="header-user">
          <span className="header-username">{user?.username}</span>
          <span className="header-role">{roleLabel[user?.role]}</span>
          <button onClick={handleLogout}
            style={{ fontSize: 11, color: '#5c5d62', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap' }}
            onMouseEnter={e => e.target.style.color = '#9a9b9f'}
            onMouseLeave={e => e.target.style.color = '#5c5d62'}>
            Выйти
          </button>
          <button className="header-menu-btn" onClick={() => setMenuOpen(o => !o)} aria-label="Меню">
            <span style={{ transform: menuOpen ? 'rotate(45deg) translate(4px, 4px)' : 'none' }} />
            <span style={{ opacity: menuOpen ? 0 : 1 }} />
            <span style={{ transform: menuOpen ? 'rotate(-45deg) translate(4px, -4px)' : 'none' }} />
          </button>
        </div>
      </header>

      {/* Мобильное меню */}
      <div className={`mobile-menu ${menuOpen ? 'open' : ''}`}>
        {links.map(([to, label]) => (
          <Link key={to} to={to} onClick={() => setMenuOpen(false)}>{label}</Link>
        ))}
        <div className="mobile-menu-footer">
          <span>{user?.username} · {roleLabel[user?.role]}</span>
          <button onClick={handleLogout} style={{ fontSize: 11, color: '#6c6d72', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>
            Выйти
          </button>
        </div>
      </div>

      {isEditor && status?.is_processing && (
        <div style={{ background: '#2e3035', padding: '5px 24px', borderBottom: '0.5px solid #3a3b40' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#6c6d72', marginBottom: 3, fontFamily: 'Inter, sans-serif', fontWeight: 300 }}>
            <span>Обработка фотографий · осталось {status.pending}</span>
            <span>{sessionPct}%</span>
          </div>
          <div style={{ height: 1, background: '#3a3b40' }}>
            <div style={{ height: 1, background: '#9a9b9f', width: `${sessionPct}%`, transition: 'width 0.5s' }} />
          </div>
        </div>
      )}

      {isEditor && showDone && (
        <div style={{ background: '#2e3035', padding: '6px 24px', borderBottom: '0.5px solid #3a3b40', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: '#6c6d72', fontFamily: 'Inter, sans-serif', fontWeight: 300 }}>Обработка завершена · {status?.total} фото</span>
          <button onClick={() => setShowDone(false)} style={{ fontSize: 11, color: '#5c5d62', background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
        </div>
      )}
    </div>
  )
}