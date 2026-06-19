import { useState } from 'react'
import { Link } from 'react-router-dom'
import TagEditor from "./TagEditor"
import api from "../api"

const C = {
  bg: '#f2f2f0', surface: '#fff', border: '#e4e4e0',
  text: '#2a2a28', muted: '#7a7a75', hint: '#b0b0aa',
  dark: '#38393e',
}

export default function PhotoCard({ photo, onOpenModal, showMarkup, showAdmin, onDelete }) {
  const [imgError, setImgError]       = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [deleting, setDeleting]       = useState(false)
  const [downloading, setDownloading] = useState(false)

  const tags = photo.tags
    ? photo.tags.split(',').map(t => t.trim()).filter(Boolean)
    : []

  const people = photo.person_names?.length
    ? photo.person_names
    : photo.person_name
      ? photo.person_name.split(',').map(n => n.trim()).filter(Boolean)
      : []

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await api.delete(`/photos/${photo.photo_id}`)
      onDelete?.(photo.photo_id)
    } catch {
      alert('Ошибка при удалении фотографии')
    } finally {
      setDeleting(false)
      setShowConfirm(false)
    }
  }

  const handleDownload = async () => {
    if (downloading) return
    setDownloading(true)
    try {
      const token = localStorage.getItem('token')
      const res = await fetch(`/api/photo/${photo.photo_id}/download`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      if (!res.ok) throw new Error('Ошибка скачивания')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = photo.filename || `photo_${photo.photo_id}.jpg`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      alert('Ошибка при скачивании фотографии')
    } finally {
      setDownloading(false)
    }
  }

  const btnBase = {
    flex: 1, textAlign: 'center', fontSize: 12,
    padding: '5px 0', borderRadius: 6, cursor: 'pointer',
    fontFamily: 'Inter, sans-serif', fontWeight: 400,
    transition: 'all 0.15s', textDecoration: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    border: `0.5px solid ${C.border}`, background: 'transparent',
    color: C.muted, whiteSpace: 'nowrap',
  }

  return (
    <div style={{ background: C.surface, borderRadius: 8, overflow: 'hidden', border: `0.5px solid ${C.border}`, transition: 'border-color 0.15s, transform 0.15s', fontFamily: 'Inter, sans-serif' }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.transform = 'translateY(-1px)' }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.transform = 'translateY(0)' }}>

      {/* Фото */}
      {!imgError ? (
        <img src={photo.img_url} alt={photo.filename}
          style={{ width: '100%', height: 176, objectFit: 'cover', cursor: 'pointer', display: 'block' }}
          onClick={() => onOpenModal?.(photo.img_url)}
          onError={() => setImgError(true)} />
      ) : (
        <div style={{ width: '100%', height: 176, background: '#ebebE8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: C.hint, fontWeight: 300 }}>
          Недоступно
        </div>
      )}

      {/* Инфо */}
      <div style={{ padding: '10px 12px 12px' }}>
        <div style={{ fontSize: 11, fontWeight: 400, color: C.text, marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {photo.filename}
        </div>
        {photo.event_name && photo.event_name !== '—' && (
          <div style={{ fontSize: 11, color: C.hint, fontWeight: 300, marginBottom: 8 }}>{photo.event_name}</div>
        )}

        {/* Теги */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10, minHeight: 18 }}>
          {people.map((name) => (
            <span key={name} style={{ fontSize: 10, color: '#3a6d9e', background: '#e8f0fb', padding: '2px 8px', borderRadius: 20, fontWeight: 400 }}>
              {name}
            </span>
          ))}
          {tags.slice(0, 4).map((tag, i) => (
            <span key={i} style={{ fontSize: 10, color: C.muted, background: '#f0f0ee', padding: '2px 8px', borderRadius: 20, fontWeight: 300 }}>
              {tag}
            </span>
          ))}
        </div>

        {/* TagEditor */}
        {showMarkup && (
          <TagEditor photoId={photo.photo_id} initialTags={photo.tags} canEdit={showMarkup} />
        )}

        {/* Кнопки */}
        <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
          <a href={photo.img_url} target="_blank" rel="noreferrer"
            style={btnBase}
            onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
            Открыть
          </a>
          <button onClick={handleDownload} disabled={downloading}
            style={{ ...btnBase, background: C.dark, color: '#f0f0ee', border: `0.5px solid ${C.dark}`, opacity: downloading ? 0.5 : 1 }}
            onMouseEnter={e => { if (!downloading) e.currentTarget.style.opacity = '0.82' }}
            onMouseLeave={e => e.currentTarget.style.opacity = downloading ? '0.5' : '1'}>
            {downloading ? 'Загрузка…' : 'Скачать'}
          </button>
          {showMarkup && (
            <Link to={`/admin/photo/${photo.photo_id}`}
              style={btnBase}
              onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
              Разметить
            </Link>
          )}
          {(showAdmin || showMarkup) && (
            <button onClick={() => setShowConfirm(true)}
              style={{ ...btnBase, color: '#c8a0a0', borderColor: '#e8d0d0' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = '#c0392b'; e.currentTarget.style.color = '#c0392b' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = '#e8d0d0'; e.currentTarget.style.color = '#c8a0a0' }}>
              Удалить
            </button>
          )}
        </div>
      </div>

      {/* Подтверждение удаления */}
      {showConfirm && (
        <div onClick={() => setShowConfirm(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(30,30,28,0.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: C.surface, borderRadius: 8, padding: 24, width: '100%', maxWidth: 380, border: `0.5px solid ${C.border}`, margin: '0 16px' }}>
            <div style={{ fontSize: 15, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500, color: C.text, marginBottom: 8 }}>Удалить фотографию?</div>
            <div style={{ fontSize: 13, color: C.muted, fontWeight: 300, lineHeight: 1.6, marginBottom: 20 }}>
              Файл <span style={{ fontWeight: 400, color: C.text }}>{photo.filename}</span> будет удалён с сервера. Это действие нельзя отменить.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleDelete} disabled={deleting}
                style={{ flex: 1, height: 36, background: '#c0392b', color: '#fff', border: 'none', borderRadius: 6, fontSize: 13, fontFamily: 'Inter, sans-serif', fontWeight: 400, cursor: 'pointer', opacity: deleting ? 0.5 : 1, transition: 'opacity 0.15s' }}
                onMouseEnter={e => { if (!deleting) e.currentTarget.style.opacity = '0.85' }}
                onMouseLeave={e => e.currentTarget.style.opacity = deleting ? '0.5' : '1'}>
                {deleting ? 'Удаление…' : 'Удалить'}
              </button>
              <button onClick={() => setShowConfirm(false)}
                style={{ flex: 1, height: 36, background: 'transparent', border: `0.5px solid ${C.border}`, borderRadius: 6, fontSize: 13, fontFamily: 'Inter, sans-serif', color: C.muted, cursor: 'pointer', transition: 'all 0.15s' }}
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