import { useState, useEffect } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import Header from '../components/Header'
import PhotoCard from '../components/PhotoCard'
import api from '../api'
import { useAuth } from '../context/AuthContext'

const C = {
  bg: '#f2f2f0', surface: '#fff', border: '#e4e4e0',
  text: '#2a2a28', muted: '#7a7a75', hint: '#b0b0aa',
  dark: '#38393e',
}

const inputStyle = {
  height: 34, border: `0.5px solid ${C.border}`, borderRadius: 6,
  background: '#f8f8f6', fontSize: 13, fontFamily: 'Inter, sans-serif',
  fontWeight: 300, color: C.text, padding: '0 12px', outline: 'none',
  boxSizing: 'border-box',
}

const btnDark = {
  height: 34, background: C.dark, color: '#f0f0ee', border: 'none',
  borderRadius: 6, padding: '0 16px', fontSize: 13,
  fontFamily: 'Inter, sans-serif', fontWeight: 400,
  cursor: 'pointer', whiteSpace: 'nowrap', transition: 'opacity 0.15s',
  flexShrink: 0,
}

const btnGhost = {
  height: 34, background: 'transparent', color: C.muted,
  border: `0.5px solid ${C.border}`, borderRadius: 6,
  padding: '0 16px', fontSize: 13, fontFamily: 'Inter, sans-serif',
  fontWeight: 400, cursor: 'pointer', whiteSpace: 'nowrap',
  textDecoration: 'none', display: 'flex', alignItems: 'center',
  transition: 'all 0.15s', flexShrink: 0,
}

const typeLabels = {
  all: 'Везде', person: 'По человеку', tag: 'По тегу',
  object: 'По объекту', event: 'По событию', date: 'По дате',
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [modal, setModal]     = useState(null)
  const [query, setQuery]     = useState(searchParams.get('q') || '')
  const [searchType, setType] = useState(searchParams.get('type') || 'all')
  const { isEditor, isAdmin } = useAuth()

  useEffect(() => {
    const q = searchParams.get('q')
    const t = searchParams.get('type') || 'all'
    if (!q) return
    setQuery(q); setType(t); setLoading(true)
    api.get(`/search?q=${encodeURIComponent(q)}&type=${t}`)
      .then(r => setResults(r.data))
      .finally(() => setLoading(false))
  }, [searchParams])

  const handleSearch = e => {
    e.preventDefault()
    if (query.trim()) setSearchParams({ q: query, type: searchType })
  }

  const handlePhotoDelete = (id) => setResults(prev => prev.filter(p => p.photo_id !== id))
  const q = searchParams.get('q')

  return (
    <div style={{ minHeight: '100vh', background: C.bg, fontFamily: 'Inter, sans-serif' }}>
      <style>{`
        .search-form { display: flex; align-items: center; gap: 8px; }
        .search-input { flex: 1; min-width: 0; }
        .search-select { width: 130px; flex-shrink: 0; }
        @media (max-width: 480px) {
          .search-form { flex-wrap: wrap; }
          .search-input { width: 100%; flex: 1 1 100%; }
          .search-select { flex: 1 1 calc(50% - 4px); width: auto; }
          .search-btn-find { flex: 1 1 calc(50% - 4px); }
          .search-btn-back { width: 100%; justify-content: center; }
        }
      `}</style>
      <Header />

      {/* Поиск */}
      <div style={{ background: C.surface, borderBottom: `0.5px solid ${C.border}`, padding: '10px 16px' }}>
        <form onSubmit={handleSearch} className="search-form">
          <input type="text" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Имя, тег, объект, дата…"
            className="search-input"
            style={inputStyle}
            onFocus={e => e.target.style.borderColor = C.dark}
            onBlur={e => e.target.style.borderColor = C.border} />
          <select value={searchType} onChange={e => setType(e.target.value)}
            className="search-select"
            style={{ ...inputStyle, cursor: 'pointer', color: C.muted }}>
            {Object.entries(typeLabels).map(([val, label]) => (
              <option key={val} value={val}>{label}</option>
            ))}
          </select>
          <button type="submit" className="search-btn-find" style={btnDark}
            onMouseEnter={e => e.currentTarget.style.opacity = '0.82'}
            onMouseLeave={e => e.currentTarget.style.opacity = '1'}>
            Найти
          </button>
          <Link to="/" className="search-btn-back" style={btnGhost}
            onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
            ← Назад
          </Link>
        </form>
      </div>

      {/* Результаты */}
      <div style={{ padding: '20px 16px 40px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', fontSize: 13, color: C.hint, fontWeight: 300 }}>Поиск…</div>
        ) : q && results.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 0' }}>
            <div style={{ fontSize: 14, color: C.muted, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500, marginBottom: 6 }}>Ничего не найдено</div>
            <div style={{ fontSize: 13, color: C.hint, fontWeight: 300 }}>Попробуй другой запрос или тип поиска</div>
          </div>
        ) : q ? (
          <>
            <div style={{ fontSize: 12, color: C.hint, fontWeight: 300, marginBottom: 16 }}>
              Найдено <span style={{ color: C.text, fontWeight: 400 }}>{results.length}</span> фото
              по запросу «<span style={{ color: C.text }}>{q}</span>» · {typeLabels[searchType]}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
              {results.map(photo => (
                <PhotoCard key={photo.photo_id} photo={photo} onOpenModal={setModal}
                  showMarkup={isEditor} showAdmin={isAdmin} onDelete={handlePhotoDelete} />
              ))}
            </div>
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '60px 0', fontSize: 13, color: C.hint, fontWeight: 300 }}>
            Введите запрос для поиска
          </div>
        )}
      </div>

      {/* Просмотр фото */}
      {modal && (
        <div onClick={() => setModal(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(20,20,18,0.95)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button onClick={() => setModal(null)}
            style={{ position: 'absolute', top: 20, right: 28, fontSize: 20, color: '#f0f0ee', background: 'none', border: 'none', cursor: 'pointer', opacity: 0.6 }}
            onMouseEnter={e => e.currentTarget.style.opacity = '1'}
            onMouseLeave={e => e.currentTarget.style.opacity = '0.6'}>✕</button>
          <img src={modal} alt="" onClick={e => e.stopPropagation()}
            style={{ maxWidth: '92vw', maxHeight: '92vh', borderRadius: 4, objectFit: 'contain' }} />
        </div>
      )}
    </div>
  )
}