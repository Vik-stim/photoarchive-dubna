import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/Header'
import api from '../api'

const C = {
  bg: '#f2f2f0', surface: '#fff', border: '#e4e4e0',
  text: '#2a2a28', muted: '#7a7a75', hint: '#b0b0aa',
  dark: '#38393e',
}

export default function PeoplePage() {
  const [people, setPeople]   = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter]   = useState('')

  useEffect(() => {
    api.get('/people').then(r => setPeople(r.data)).finally(() => setLoading(false))
  }, [])

  const filtered = people.filter(p => {
    if (!filter.trim()) return true
    const q = filter.toLowerCase()
    return p.person_name.toLowerCase().includes(q) || p.tags.some(t => t.toLowerCase().includes(q))
  })

  return (
    <div style={{ minHeight: '100vh', background: C.bg, fontFamily: 'Inter, sans-serif' }}>
      <style>{`
        .people-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .people-search-wrap {
          position: relative;
          flex-shrink: 0;
        }
        .people-search-input {
          height: 34px;
          border: 0.5px solid ${C.border};
          border-radius: 6px;
          background: #f8f8f6;
          font-size: 13px;
          font-family: Inter, sans-serif;
          font-weight: 300;
          color: ${C.text};
          padding: 0 32px 0 12px;
          outline: none;
          min-width: 240px;
          width: 280px;
          box-sizing: border-box;
        }
        @media (max-width: 540px) {
          .people-toolbar { flex-direction: column; align-items: flex-start; }
          .people-search-wrap { width: 100%; }
          .people-search-input { width: 100%; }
        }
      `}</style>
      <Header />

      {/* Тулбар */}
      <div style={{ background: C.surface, borderBottom: `0.5px solid ${C.border}`, padding: '10px 16px' }}>
        <div className="people-toolbar">
          <div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 15, fontWeight: 500, color: C.text }}>Люди в архиве</div>
            <div style={{ fontSize: 12, color: C.hint, fontWeight: 300, marginTop: 2 }}>Зарегистрированные сотрудники администрации</div>
          </div>
          <div className="people-search-wrap">
            <input type="text" value={filter} onChange={e => setFilter(e.target.value)}
              placeholder="Поиск по имени или должности…"
              className="people-search-input"
              onFocus={e => e.target.style.borderColor = C.dark}
              onBlur={e => e.target.style.borderColor = C.border} />
            {filter && (
              <button onClick={() => setFilter('')}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: C.hint, background: 'none', border: 'none', cursor: 'pointer' }}>
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Контент */}
      <div style={{ padding: '20px 16px 40px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', fontSize: 13, color: C.hint, fontWeight: 300 }}>Загрузка…</div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 0' }}>
            <div style={{ fontSize: 14, color: C.muted, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500 }}>Никого не найдено</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
            {filtered.map(person => <PersonCard key={person.person_name} person={person} />)}
          </div>
        )}
      </div>
    </div>
  )
}

function PersonCard({ person }) {
  const [imgError, setImgError] = useState(false)
  const [hovered, setHovered]   = useState(false)

  return (
    <Link to={`/search?q=${encodeURIComponent(person.person_name)}&type=person`}
      style={{ display: 'block', background: '#fff', borderRadius: 8, overflow: 'hidden', textDecoration: 'none', border: `0.5px solid ${hovered ? '#38393e' : '#e4e4e0'}`, transform: hovered ? 'translateY(-2px)' : 'none', transition: 'all 0.18s' }}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>

      {/* Фото */}
      {person.img_url && !imgError ? (
        <img src={person.img_url} alt={person.person_name}
          style={{ width: '100%', height: 160, objectFit: 'cover', objectPosition: 'top', display: 'block' }}
          onError={() => setImgError(true)} />
      ) : (
        <div style={{ width: '100%', height: 160, background: '#ebebE8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 36, color: '#c8c8c4' }}>◉</span>
        </div>
      )}

      {/* Инфо */}
      <div style={{ padding: '10px 12px 12px' }}>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 12, fontWeight: 500, color: '#2a2a28', marginBottom: 6, lineHeight: 1.35 }}>
          {person.person_name}
        </div>
        {person.tags.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
            {person.tags.slice(0, 2).map(tag => (
              <span key={tag} style={{ fontSize: 10, color: '#6a6a65', background: '#f0f0ee', padding: '2px 6px', borderRadius: 20, fontFamily: 'Inter, sans-serif', fontWeight: 300 }}>
                {tag}
              </span>
            ))}
            {person.tags.length > 2 && (
              <span style={{ fontSize: 10, color: '#b0b0aa', fontFamily: 'Inter, sans-serif', fontWeight: 300 }}>+{person.tags.length - 2}</span>
            )}
          </div>
        )}
        <div style={{ fontSize: 10, color: '#b0b0aa', fontWeight: 300, fontFamily: 'Inter, sans-serif' }}>
          Найти фото →
        </div>
      </div>
    </Link>
  )
}