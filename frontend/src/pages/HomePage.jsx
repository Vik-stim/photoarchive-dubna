import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import api from '../api'
import { useAuth } from '../context/AuthContext'

const btn = (extra = {}) => ({
  height: 34, background: '#38393e', color: '#f0f0ee',
  border: 'none', borderRadius: 6, padding: '0 16px',
  fontSize: 13, fontFamily: 'Inter, sans-serif', fontWeight: 400,
  cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '0.1px',
  transition: 'opacity 0.15s', flexShrink: 0, ...extra
})

const inputStyle = {
  height: 34, border: '0.5px solid #ddddd9', borderRadius: 6,
  background: '#f8f8f6', fontSize: 13, fontFamily: 'Inter, sans-serif',
  fontWeight: 300, color: '#2a2a28', padding: '0 12px', outline: 'none',
  boxSizing: 'border-box',
}

export default function HomePage() {
  const [events, setEvents]         = useState([])
  const [sort, setSort]             = useState('date_desc')
  const [loading, setLoading]       = useState(true)
  const [query, setQuery]           = useState('')
  const [searchType, setSearchType] = useState('all')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploading, setUploading]   = useState(false)
  const [uploadMsg, setUploadMsg]   = useState(null)
  const [progress, setProgress]     = useState(0)
  const [dragOver, setDragOver]     = useState(false)
  const [files, setFiles]           = useState([])
  const [eventName, setEventName]   = useState('')
  const [eventDate, setEventDate]   = useState('')
  const fileInputRef   = useRef(null)
  const folderInputRef = useRef(null)
  const navigate       = useNavigate()
  const { isEditor }   = useAuth()

  const load = () => {
    setLoading(true)
    api.get(`/events?sort=${sort}`).then(r => setEvents(r.data)).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [sort])

  const handleSearch = e => {
    e.preventDefault()
    if (query.trim()) navigate(`/search?q=${encodeURIComponent(query)}&type=${searchType}`)
  }

  const addFiles = (newFiles, autoName = '') => {
    const imgs = Array.from(newFiles).filter(f => f.type.startsWith('image/') || f.name.match(/\.(jpg|jpeg|png|gif|webp|heic)$/i))
    if (!imgs.length) return
    setFiles(imgs)
    if (autoName && !eventName) setEventName(autoName)
  }

  const handleDrop = e => {
    e.preventDefault(); setDragOver(false)
    const items = e.dataTransfer.items; if (!items) return
    const allFiles = []; let folderName = ''; let pending = 0
    const tryFinish = () => { if (pending === 0) addFiles(allFiles, folderName) }
    for (let i = 0; i < items.length; i++) {
      const entry = items[i].webkitGetAsEntry?.()
      if (entry?.isDirectory) {
        folderName = entry.name; pending++
        const readDir = dir => { dir.createReader().readEntries(es => { es.forEach(en => { if (en.isFile) { pending++; en.file(f => { allFiles.push(f); pending--; tryFinish() }) } else if (en.isDirectory) readDir(en) }); pending--; tryFinish() }) }
        readDir(entry)
      } else if (entry?.isFile) { pending++; entry.file(f => { allFiles.push(f); pending--; tryFinish() }) }
    }
    if (pending === 0) tryFinish()
  }

  const handleUpload = async () => {
    if (!files.length || !eventName.trim()) return
    setUploading(true); setUploadMsg(null); setProgress(0)
    let folderName = eventName.trim()
    if (eventDate) { const [y,m,d] = eventDate.split('-'); if (y&&m&&d) folderName += ` ${d}.${m}.${y.slice(2)}` }
    const formData = new FormData()
    formData.append('folder_name', folderName)
    files.forEach(f => formData.append('files', f))
    try {
      const token = localStorage.getItem('token')
      const xhr = new XMLHttpRequest()
      xhr.upload.onprogress = e => { if (e.lengthComputable) setProgress(Math.round(e.loaded/e.total*100)) }
      await new Promise((resolve, reject) => {
        xhr.open('POST', '/api/upload-folder')
        xhr.setRequestHeader('Authorization', `Bearer ${token}`)
        xhr.onload = () => xhr.status === 200 ? resolve(JSON.parse(xhr.responseText)) : reject(JSON.parse(xhr.responseText))
        xhr.onerror = reject; xhr.send(formData)
      })
      setUploadMsg({ ok: true, text: `«${eventName}» (${files.length} фото) загружено.` })
      setFiles([]); setEventName(''); setEventDate('')
      setTimeout(() => { setUploadOpen(false); setUploadMsg(null); setProgress(0); load() }, 4000)
    } catch (err) {
      setUploadMsg({ ok: false, text: err?.detail || 'Ошибка при загрузке' })
    } finally { setUploading(false) }
  }

  const closeUpload = () => { setUploadOpen(false); setUploadMsg(null); setFiles([]); setEventName(''); setEventDate(''); setProgress(0) }

  return (
    <div style={{ minHeight: '100vh', background: '#f2f2f0', fontFamily: 'Inter, sans-serif' }}>
      <style>{`
        .home-search-form { display: flex; align-items: center; gap: 8px; }
        .home-search-input { flex: 1; min-width: 0; }
        .home-search-select { width: 120px; flex-shrink: 0; }
        .home-toolbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; gap: 8px; flex-wrap: wrap; }
        .home-toolbar-right { display: flex; align-items: center; gap: 8px; }
        @media (max-width: 480px) {
          .home-search-form { flex-wrap: wrap; }
          .home-search-input { width: 100%; flex: 1 1 100%; }
          .home-search-select { flex: 1 1 calc(50% - 4px); width: auto; }
          .home-search-btn { flex: 1 1 calc(50% - 4px); }
          .home-toolbar { flex-direction: column; align-items: flex-start; }
          .home-toolbar-right { width: 100%; }
        }
      `}</style>
      <Header />

      {/* Поиск */}
      <div style={{ background: '#fff', borderBottom: '0.5px solid #e4e4e0', padding: '10px 16px' }}>
        <form onSubmit={handleSearch} className="home-search-form">
          <input className="home-search-input" style={inputStyle}
            placeholder="Имя, тег, объект, дата…"
            value={query} onChange={e => setQuery(e.target.value)}
            onFocus={e => e.target.style.borderColor = '#38393e'}
            onBlur={e => e.target.style.borderColor = '#ddddd9'} />
          <select className="home-search-select"
            style={{ ...inputStyle, cursor: 'pointer', color: '#7a7a75' }}
            value={searchType} onChange={e => setSearchType(e.target.value)}>
            <option value="all">Везде</option>
            <option value="person">По человеку</option>
            <option value="tag">Тег</option>
            <option value="object">Объект</option>
            <option value="event">Событие</option>
            <option value="date">Дата</option>
          </select>
          <button type="submit" className="home-search-btn" style={btn()}
            onMouseEnter={e => e.currentTarget.style.opacity = '0.82'}
            onMouseLeave={e => e.currentTarget.style.opacity = '1'}>
            Найти
          </button>
        </form>
      </div>

      {/* Контент */}
      <div style={{ padding: '18px 16px 40px' }}>

        <div className="home-toolbar">
          <span style={{ fontSize: 13, color: '#a8a8a4', fontWeight: 300 }}>
            {!loading && `${events.length} ${events.length === 1 ? 'событие' : 'событий'}`}
          </span>
          <div className="home-toolbar-right">
            {isEditor && (
              <button onClick={() => setUploadOpen(true)} style={btn()}
                onMouseEnter={e => e.currentTarget.style.opacity = '0.82'}
                onMouseLeave={e => e.currentTarget.style.opacity = '1'}>
                + Загрузить
              </button>
            )}
            <select style={{ ...inputStyle, fontSize: 12, color: '#7a7a75', cursor: 'pointer' }}
              value={sort} onChange={e => setSort(e.target.value)}>
              <option value="date_desc">Сначала новые</option>
              <option value="date_asc">Сначала старые</option>
              <option value="name_asc">По названию А–Я</option>
              <option value="name_desc">По названию Я–А</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', fontSize: 13, color: '#b0b0aa', fontWeight: 300 }}>Загрузка…</div>
        ) : events.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 0' }}>
            <div style={{ fontSize: 14, color: '#7a7a75', marginBottom: 6, fontFamily: "'Space Grotesk', sans-serif" }}>Нет событий</div>
            <div style={{ fontSize: 13, color: '#b0b0aa', fontWeight: 300 }}>Загрузи фото через кнопку выше</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
            {events.map((event, i) => <EventCard key={event.event_id} event={event} index={i} />)}
          </div>
        )}
      </div>

      {/* Модальное окно загрузки */}
      {uploadOpen && (
        <div onClick={closeUpload} style={{ position: 'fixed', inset: 0, background: 'rgba(30,30,28,0.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 8, padding: 24, width: '100%', maxWidth: 480, border: '0.5px solid #e4e4e0', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 16, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500, color: '#2a2a28', marginBottom: 4 }}>Загрузить фотографии</div>
            <div style={{ fontSize: 13, color: '#b0b0aa', fontWeight: 300, marginBottom: 20 }}>Перетащи папку или выбери фото</div>

            {uploadMsg && (
              <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 6, marginBottom: 16, background: uploadMsg.ok ? '#eef4ee' : '#f9eeee', color: uploadMsg.ok ? '#3a6a3a' : '#8a3030' }}>
                {uploadMsg.text}
              </div>
            )}

            <div onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)} onDrop={handleDrop}
              style={{ border: `1.5px dashed ${dragOver ? '#38393e' : '#ddddd9'}`, borderRadius: 6, padding: '20px 16px', textAlign: 'center', marginBottom: 16, background: dragOver ? '#f0f0ee' : '#f8f8f6', transition: 'all 0.15s' }}>
              <div style={{ fontSize: 13, color: '#2a2a28', fontWeight: 400, marginBottom: 4 }}>Перетащи папку или фото сюда</div>
              <div style={{ fontSize: 12, color: '#b0b0aa', fontWeight: 300, marginBottom: 14 }}>или выбери вручную</div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                {[['Папку', folderInputRef], ['Фото', fileInputRef]].map(([label, ref]) => (
                  <button key={label} type="button" onClick={() => ref.current?.click()}
                    style={{ fontSize: 12, padding: '5px 14px', borderRadius: 6, border: '0.5px solid #ddddd9', color: '#7a7a75', background: '#fff', cursor: 'pointer', fontFamily: 'Inter, sans-serif', transition: 'all 0.15s' }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#38393e'; e.currentTarget.style.color = '#f0f0ee'; e.currentTarget.style.borderColor = '#38393e' }}
                    onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.color = '#7a7a75'; e.currentTarget.style.borderColor = '#ddddd9' }}>
                    {label}
                  </button>
                ))}
              </div>
              <input ref={folderInputRef} type="file" webkitdirectory="true" multiple style={{ display: 'none' }}
                onChange={e => {
                  const f = Array.from(e.target.files).filter(f => f.type.startsWith('image/'));
                  if (f.length) {
                    const name = f[0].webkitRelativePath?.split('/')[0] || '';
                    setFiles(f);
                    if (name && !eventName) {
                      const dateMatch = name.match(/(\d{1,2})\.(\d{2})\.(\d{2,4})\s*$/);
                      if (dateMatch) {
                        let year = parseInt(dateMatch[3]);
                        if (year < 100) year += 2000;
                        const isoDate = `${year}-${dateMatch[2].padStart(2,'0')}-${dateMatch[1].padStart(2,'0')}`;
                        setEventDate(isoDate);
                        setEventName(name.slice(0, dateMatch.index).trim());
                      } else {
                        setEventName(name);
                      }
                    }
                  }
                }}/>
              <input ref={fileInputRef} type="file" accept="image/*" multiple style={{ display: 'none' }}
                onChange={e => { const f = Array.from(e.target.files); if (f.length) setFiles(f) }} />
            </div>

            {files.length > 0 && (
              <div style={{ background: '#f8f8f6', border: '0.5px solid #e4e4e0', borderRadius: 6, padding: '8px 12px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: '#2a2a28', fontWeight: 300 }}>{files.length} фотографий выбрано</span>
                <button onClick={() => { setFiles([]); setEventName('') }} style={{ fontSize: 12, color: '#b0b0aa', background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
              </div>
            )}

            {files.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
                {[['Название события *', 'text', eventName, setEventName, 'День города, Награждение…'],
                  ['Дата (необязательно)', 'date', eventDate, setEventDate, '']].map(([label, type, val, set, ph]) => (
                  <div key={label}>
                    <div style={{ fontSize: 10, fontWeight: 500, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#b0b0aa', marginBottom: 5, fontFamily: 'Inter, sans-serif' }}>{label}</div>
                    <input type={type} value={val} onChange={e => set(e.target.value)} placeholder={ph}
                      style={{ ...inputStyle, width: '100%' }}
                      onFocus={e => e.target.style.borderColor = '#38393e'}
                      onBlur={e => e.target.style.borderColor = '#ddddd9'} />
                  </div>
                ))}
              </div>
            )}

            {uploading && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#b0b0aa', marginBottom: 4, fontWeight: 300 }}>
                  <span>Загрузка…</span><span>{progress}%</span>
                </div>
                <div style={{ height: 2, background: '#e4e4e0', borderRadius: 1 }}>
                  <div style={{ height: 2, background: '#38393e', width: `${progress}%`, transition: 'width 0.3s', borderRadius: 1 }} />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleUpload} disabled={!files.length || !eventName.trim() || uploading}
                style={{ ...btn({ flex: 1, height: 38, opacity: (!files.length || !eventName.trim() || uploading) ? 0.4 : 1 }) }}
                onMouseEnter={e => { if (!e.currentTarget.disabled) e.currentTarget.style.opacity = '0.82' }}
                onMouseLeave={e => e.currentTarget.style.opacity = (!files.length || !eventName.trim() || uploading) ? '0.4' : '1'}>
                {uploading ? `${progress}%…` : `Загрузить (${files.length} фото)`}
              </button>
              <button onClick={closeUpload}
                style={{ flex: 1, height: 38, background: 'transparent', border: '0.5px solid #ddddd9', borderRadius: 6, fontSize: 13, color: '#7a7a75', cursor: 'pointer', fontFamily: 'Inter, sans-serif', transition: 'all 0.15s' }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = '#38393e'; e.currentTarget.style.color = '#2a2a28' }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = '#ddddd9'; e.currentTarget.style.color = '#7a7a75' }}>
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function EventCard({ event, index }) {
  const [imgError, setImgError] = useState(false)
  const [hovered, setHovered] = useState(false)
  return (
    <Link to={`/event/${event.event_id}`}
      style={{ display: 'block', background: '#fff', borderRadius: 8, overflow: 'hidden', textDecoration: 'none', border: `0.5px solid ${hovered ? '#38393e' : '#e4e4e0'}`, transform: hovered ? 'translateY(-2px)' : 'none', transition: 'all 0.18s' }}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      {event.cover_url && !imgError ? (
        <img src={event.cover_url} alt={event.name} style={{ width: '100%', height: 176, objectFit: 'cover', display: 'block' }} onError={() => setImgError(true)} />
      ) : (
        <div style={{ width: '100%', height: 176, background: '#ebebE8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ color: '#c8c8c4', fontSize: 28 }}>▣</span>
        </div>
      )}
      <div style={{ padding: '10px 14px 14px' }}>
        <div style={{ fontSize: 10, color: '#c0c0bc', letterSpacing: '0.5px', marginBottom: 4, fontFamily: 'Inter, sans-serif' }}>
          {String(index + 1).padStart(2, '0')} /
        </div>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 14, fontWeight: 500, color: '#2a2a28', lineHeight: 1.35, marginBottom: 8 }}>{event.name}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: '#b0b0aa', fontWeight: 300, fontFamily: 'Inter, sans-serif' }}>{event.date || 'Дата не указана'}</span>
          <span style={{ fontSize: 11, color: '#7a7a75', fontFamily: 'Inter, sans-serif' }}>{event.photo_count} фото</span>
        </div>
      </div>
    </Link>
  )
}