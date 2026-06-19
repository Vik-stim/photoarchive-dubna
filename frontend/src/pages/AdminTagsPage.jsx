import { useState, useEffect } from 'react'
import Header from '../components/Header'
import api from '../api'

const C = {
  bg: '#f2f2f0', surface: '#fff', border: '#e4e4e0',
  text: '#2a2a28', muted: '#7a7a75', hint: '#b0b0aa',
  dark: '#38393e',
}

const inputStyle = {
  height: 34, border: `0.5px solid ${C.border}`, borderRadius: 6,
  background: '#f8f8f6', fontSize: 13, fontFamily: 'Inter, sans-serif',
  fontWeight: 300, color: C.text, padding: '0 12px', outline: 'none', width: '100%',
}

export default function AdminTagsPage() {
  const [tags, setTags]         = useState([])
  const [people, setPeople]     = useState([])
  const [loading, setLoading]   = useState(true)
  const [personName, setPerson] = useState('')
  const [tag, setTag]           = useState('')
  const [success, setSuccess]   = useState('')

  const load = () => {
    Promise.all([api.get('/admin/person-tags'), api.get('/admin/known-people')])
      .then(([t, p]) => { setTags(t.data); setPeople(p.data) })
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const handleAdd = async e => {
    e.preventDefault()
    if (!personName || !tag) return
    await api.post('/admin/person-tags', { person_name: personName, tag })
    setTag('')
    setSuccess('Тег добавлен')
    setTimeout(() => setSuccess(''), 2000)
    load()
  }

  const handleDelete = async (person, t) => {
    await api.delete('/admin/person-tags', { data: { person_name: person, tag: t } })
    load()
  }

  const grouped = tags.reduce((acc, t) => {
    if (!acc[t.person_name]) acc[t.person_name] = []
    acc[t.person_name].push(t.tag)
    return acc
  }, {})

  return (
    <div style={{ minHeight: '100vh', background: C.bg, fontFamily: 'Inter, sans-serif' }}>
      <Header />

      <div style={{ maxWidth: 720, margin: '0 auto', padding: '20px 28px 40px' }}>

        {/* Заголовок */}
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 15, fontWeight: 500, color: C.text, marginBottom: 20 }}>
          Управление тегами людей
        </div>

        {/* Форма */}
        <div style={{ background: C.surface, borderRadius: 8, border: `0.5px solid ${C.border}`, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 400, color: C.text, marginBottom: 14 }}>Добавить тег</div>

          {success && (
            <div style={{ fontSize: 13, padding: '7px 12px', borderRadius: 6, marginBottom: 12, background: '#e8f4ee', color: '#2d6e45', border: '0.5px solid #c0dcc8' }}>
              {success}
            </div>
          )}

          <form onSubmit={handleAdd} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 10, fontWeight: 500, letterSpacing: '0.8px', textTransform: 'uppercase', color: C.hint, marginBottom: 5, fontFamily: 'Inter, sans-serif' }}>Человек</div>
              <select value={personName} onChange={e => setPerson(e.target.value)} required
                style={{ ...inputStyle, cursor: 'pointer', color: personName ? C.text : C.hint }}>
                <option value="">— выбрать —</option>
                {people.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 10, fontWeight: 500, letterSpacing: '0.8px', textTransform: 'uppercase', color: C.hint, marginBottom: 5, fontFamily: 'Inter, sans-serif' }}>Тег</div>
              <input value={tag} onChange={e => setTag(e.target.value)}
                placeholder="мэр, глава города…" required style={inputStyle}
                onFocus={e => e.target.style.borderColor = C.dark}
                onBlur={e => e.target.style.borderColor = C.border} />
            </div>
            <button type="submit"
              style={{ height: 34, background: C.dark, color: '#f0f0ee', border: 'none', borderRadius: 6, padding: '0 18px', fontSize: 13, fontFamily: 'Inter, sans-serif', fontWeight: 400, cursor: 'pointer', whiteSpace: 'nowrap', transition: 'opacity 0.15s' }}
              onMouseEnter={e => e.currentTarget.style.opacity = '0.82'}
              onMouseLeave={e => e.currentTarget.style.opacity = '1'}>
              Добавить
            </button>
          </form>
          <div style={{ fontSize: 11, color: C.hint, fontWeight: 300, marginTop: 10 }}>
            Теги позволяют искать фотографии человека по должности или роли
          </div>
        </div>

        {/* Список */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 0', fontSize: 13, color: C.hint, fontWeight: 300 }}>Загрузка…</div>
        ) : Object.keys(grouped).length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0', fontSize: 13, color: C.hint, fontWeight: 300 }}>Теги не добавлены</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {Object.entries(grouped).map(([person, ptags]) => (
              <div key={person} style={{ background: C.surface, borderRadius: 8, border: `0.5px solid ${C.border}`, padding: '14px 16px' }}>
                <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 13, fontWeight: 500, color: C.text, marginBottom: 10 }}>{person}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {ptags.map(t => (
                    <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 5, background: '#f0f0ee', padding: '3px 10px 3px 12px', borderRadius: 20, border: `0.5px solid ${C.border}` }}>
                      <span style={{ fontSize: 12, color: C.muted, fontWeight: 300 }}>{t}</span>
                      <button onClick={() => handleDelete(person, t)}
                        style={{ fontSize: 13, color: C.hint, background: 'none', border: 'none', cursor: 'pointer', lineHeight: 1, padding: 0, transition: 'color 0.15s' }}
                        onMouseEnter={e => e.target.style.color = '#c0392b'}
                        onMouseLeave={e => e.target.style.color = C.hint}>
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}