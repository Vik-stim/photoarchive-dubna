import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import PhotoCard from '../components/PhotoCard'
import api from '../api'
import { useAuth } from '../context/AuthContext'

const C = {
  bg: '#f2f2f0', surface: '#fff', border: '#e4e4e0',
  text: '#2a2a28', muted: '#7a7a75', hint: '#b0b0aa',
  dark: '#38393e', darkHover: '#2a2b30',
}

const inputStyle = {
  height: 34, border: `0.5px solid ${C.border}`, borderRadius: 6,
  background: '#f8f8f6', fontSize: 13, fontFamily: 'Inter, sans-serif',
  fontWeight: 300, color: C.text, padding: '0 12px', outline: 'none',
}

const btnDark = {
  height: 34, background: C.dark, color: '#f0f0ee', border: 'none',
  borderRadius: 6, padding: '0 16px', fontSize: 13,
  fontFamily: 'Inter, sans-serif', fontWeight: 400, cursor: 'pointer',
  whiteSpace: 'nowrap', transition: 'opacity 0.15s',
}

const btnGhost = {
  height: 34, background: 'transparent', color: C.muted,
  border: `0.5px solid ${C.border}`, borderRadius: 6,
  padding: '0 16px', fontSize: 13, fontFamily: 'Inter, sans-serif',
  fontWeight: 400, cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.15s',
}

export default function EventPage() {
  const { id }       = useParams()
  const navigate     = useNavigate()
  const [event, setEvent]           = useState(null)
  const [loading, setLoading]       = useState(true)
  const [modal, setModal]           = useState(null)
  const [filter, setFilter]         = useState('')
  const [editMode, setEditMode]     = useState(false)
  const [editName, setEditName]     = useState('')
  const [editDate, setEditDate]     = useState('')
  const [saving, setSaving]         = useState(false)
  const [showDelete, setDelete]     = useState(false)
  const [downloading, setDownloading] = useState(false)
  const { isEditor, isAdmin }       = useAuth()

  useEffect(() => {
    api.get(`/events/${id}`)
      .then(r => {
        setEvent(r.data)
        setEditName(r.data.name)
        if (r.data.date) {
          const parts = r.data.date.split('.')
          if (parts.length === 3) setEditDate(`${parts[2]}-${parts[1]}-${parts[0]}`)
        }
      })
      .finally(() => setLoading(false))
  }, [id])

  const handlePhotoDelete = (deletedPhotoId) => {
    setEvent(prev => ({ ...prev, photos: prev.photos.filter(p => p.photo_id !== deletedPhotoId) }))
  }

  const filteredPhotos = event?.photos?.filter(photo => {
    if (!filter.trim()) return true
    const q = filter.toLowerCase()
    const names = photo.person_names?.length
      ? photo.person_names.join(' ')
      : (photo.person_name || '')
    return names.toLowerCase().includes(q) ||
           photo.tags?.toLowerCase().includes(q) ||
           photo.filename?.toLowerCase().includes(q)
  }) || []

  const handleSave = async () => {
    setSaving(true)
    try {
      await api.put(`/events/${id}`, { name: editName.trim(), date: editDate || null })
      const dateDisplay = editDate ? editDate.split('-').reverse().join('.') : ''
      setEvent(prev => ({ ...prev, name: editName.trim(), date: dateDisplay }))
      setEditMode(false)
    } catch { alert('Ошибка при сохранении') }
    finally { setSaving(false) }
  }

  const handleDelete = async () => {
    try { await api.delete(`/events/${id}`); navigate('/') }
    catch { alert('Ошибка при удалении') }
  }

  const handleDownloadAll = async () => {
    if (downloading) return
    setDownloading(true)
    try {
      const token = localStorage.getItem('token')
      const res = await fetch(`/api/events/${id}/download`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (!res.ok) throw new Error('Ошибка')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${event?.name || 'event'}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      alert('Ошибка при скачивании')
    } finally {
      setDownloading(false)
    }
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: C.bg }}>
      <Header />
      <div style={{ textAlign: 'center', padding: '80px 0', fontSize: 13, color: C.hint, fontFamily: 'Inter, sans-serif', fontWeight: 300 }}>Загрузка…</div>
    </div>
  )

  return (
    <div style={{ minHeight: '100vh', background: C.bg, fontFamily: 'Inter, sans-serif' }}>
      <Header />

      {/* Тулбар */}
      <div style={{ background: C.surface, borderBottom: `0.5px solid ${C.border}`, padding: '10px 28px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>

        <Link to="/" style={{ ...btnGhost, textDecoration: 'none', display: 'flex', alignItems: 'center' }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
          ← Назад
        </Link>

        {editMode ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, flexWrap: 'wrap' }}>
            <input type="text" value={editName} onChange={e => setEditName(e.target.value)}
              style={{ ...inputStyle, flex: 1, minWidth: 200 }} placeholder="Название события"
              onFocus={e => e.target.style.borderColor = C.dark}
              onBlur={e => e.target.style.borderColor = C.border} />
            <input type="date" value={editDate} onChange={e => setEditDate(e.target.value)}
              style={inputStyle}
              onFocus={e => e.target.style.borderColor = C.dark}
              onBlur={e => e.target.style.borderColor = C.border} />
            <button onClick={handleSave} disabled={saving || !editName.trim()}
              style={{ ...btnDark, opacity: (saving || !editName.trim()) ? 0.45 : 1 }}
              onMouseEnter={e => e.currentTarget.style.opacity = '0.82'}
              onMouseLeave={e => e.currentTarget.style.opacity = (saving || !editName.trim()) ? '0.45' : '1'}>
              {saving ? 'Сохранение…' : 'Сохранить'}
            </button>
            <button onClick={() => { setEditMode(false); setEditName(event.name) }} style={btnGhost}
              onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
              Отмена
            </button>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 13, color: C.muted, fontWeight: 300 }}>
              <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500, color: C.text }}>{event?.name}</span>
              {event?.date && <span> · {event.date}</span>}
              <span> · {event?.photos?.length} фото</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                onClick={handleDownloadAll}
                disabled={downloading}
                style={{ ...btnGhost, opacity: downloading ? 0.5 : 1 }}
                onMouseEnter={e => { if (!downloading) { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}}
                onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
                {downloading ? 'Загрузка…' : 'Скачать всё'}
              </button>

              {isAdmin && (
                <>
                  <button onClick={() => setEditMode(true)} style={btnGhost}
                    onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
                    Редактировать
                  </button>
                  <button onClick={() => setDelete(true)}
                    style={{ ...btnGhost, color: '#c0392b', borderColor: '#f0c0c0' }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#fff0f0'; e.currentTarget.style.borderColor = '#c0392b' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = '#f0c0c0' }}>
                    Удалить
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {/* Поиск */}
        {!editMode && (
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ position: 'relative' }}>
              <input type="text" value={filter} onChange={e => setFilter(e.target.value)}
                placeholder="Поиск по имени или тегу…"
                style={{ ...inputStyle, width: 220, paddingRight: filter ? 28 : 12 }}
                onFocus={e => e.target.style.borderColor = C.dark}
                onBlur={e => e.target.style.borderColor = C.border} />
              {filter && (
                <button onClick={() => setFilter('')}
                  style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: C.hint, background: 'none', border: 'none', cursor: 'pointer' }}>
                  ✕
                </button>
              )}
            </div>
            {filter && (
              <span style={{ fontSize: 12, color: C.hint, fontWeight: 300 }}>
                {filteredPhotos.length} из {event?.photos?.length}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Сетка фото */}
      {filteredPhotos.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0' }}>
          <div style={{ fontSize: 14, color: C.muted, marginBottom: 4, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500 }}>
            {filter ? 'Ничего не найдено' : 'Нет фотографий'}
          </div>
          {filter && <div style={{ fontSize: 13, color: C.hint, fontWeight: 300 }}>Попробуй другой запрос</div>}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12, padding: '20px 28px 40px' }}>
          {filteredPhotos.map(photo => (
            <PhotoCard key={photo.photo_id} photo={photo} onOpenModal={setModal}
              showMarkup={isEditor} showAdmin={isAdmin} onDelete={handlePhotoDelete} />
          ))}
        </div>
      )}

      {/* Просмотр фото */}
      {modal && (
        <div onClick={() => setModal(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(20,20,18,0.95)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button onClick={() => setModal(null)}
            style={{ position: 'absolute', top: 20, right: 28, fontSize: 20, color: '#f0f0ee', background: 'none', border: 'none', cursor: 'pointer', opacity: 0.6 }}
            onMouseEnter={e => e.currentTarget.style.opacity = '1'}
            onMouseLeave={e => e.currentTarget.style.opacity = '0.6'}>
            ✕
          </button>
          <img src={modal} alt="" onClick={e => e.stopPropagation()}
            style={{ maxWidth: '92vw', maxHeight: '92vh', borderRadius: 4, objectFit: 'contain' }} />
        </div>
      )}

      {/* Подтверждение удаления */}
      {showDelete && (
        <div onClick={() => setDelete(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(30,30,28,0.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: C.surface, borderRadius: 8, padding: 24, width: '100%', maxWidth: 400, border: `0.5px solid ${C.border}` }}>
            <div style={{ fontSize: 15, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500, color: C.text, marginBottom: 8 }}>Удалить событие?</div>
            <div style={{ fontSize: 13, color: C.muted, fontWeight: 300, lineHeight: 1.6, marginBottom: 20 }}>
              Будут удалены все <strong style={{ fontWeight: 500, color: C.text }}>{event?.photos?.length} фотографий</strong> события «{event?.name}». Это действие нельзя отменить.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleDelete}
                style={{ flex: 1, height: 36, background: '#c0392b', color: '#fff', border: 'none', borderRadius: 6, fontSize: 13, fontWeight: 400, cursor: 'pointer', fontFamily: 'Inter, sans-serif', transition: 'opacity 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.opacity = '0.85'}
                onMouseLeave={e => e.currentTarget.style.opacity = '1'}>
                Удалить
              </button>
              <button onClick={() => setDelete(false)} style={{ flex: 1, height: 36, ...btnGhost }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}