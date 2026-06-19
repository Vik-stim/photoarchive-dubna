import { useState, useEffect, useRef } from 'react'
import { useParams, Link } from 'react-router-dom'
import Header from '../components/Header'
import api from '../api'

const C = {
  bg: '#f2f2f0', surface: '#fff', border: '#e4e4e0',
  text: '#2a2a28', muted: '#7a7a75', hint: '#b0b0aa',
  dark: '#38393e',
}

const inputStyle = {
  width: '100%', height: 34, border: `0.5px solid ${C.border}`, borderRadius: 6,
  background: '#f8f8f6', fontSize: 13, fontFamily: 'Inter, sans-serif',
  fontWeight: 300, color: C.text, padding: '0 12px', outline: 'none',
  boxSizing: 'border-box',
}

const labelStyle = {
  display: 'block', fontSize: 10, fontWeight: 500, letterSpacing: '0.8px',
  textTransform: 'uppercase', color: C.hint, marginBottom: 5,
  fontFamily: 'Inter, sans-serif',
}

export default function AdminPhotoPage() {
  const { id } = useParams()
  const [data, setData]             = useState(null)
  const [loading, setLoading]       = useState(true)
  const [saved, setSaved]           = useState('')
  const [activeFace, setActive]     = useState(null)
  const [names, setNames]           = useState({})
  const [drawMode, setDrawMode]     = useState(false)
  const [drawing, setDrawing]       = useState(false)
  const [rect, setRect]             = useState(null)
  const [manualName, setManualName] = useState('')
  const [manualLoading, setManualLoading] = useState(false)
  const [isMobile, setIsMobile]     = useState(false)
  const imgRef   = useRef(null)
  const wrapRef  = useRef(null)
  const startRef = useRef(null)
  const [scale, setScale] = useState({ x: 1, y: 1 })

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  const loadData = () => {
    api.get(`/admin/photo/${id}`)
      .then(r => {
        setData(r.data)
        const n = {}
        r.data.faces.forEach(f => { n[f.id] = f.person_name || '' })
        setNames(n)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadData() }, [id])

  const updateScale = () => {
    if (!imgRef.current) return
    setScale({ x: imgRef.current.offsetWidth / imgRef.current.naturalWidth, y: imgRef.current.offsetHeight / imgRef.current.naturalHeight })
  }

  const getRelPos = (clientX, clientY) => {
    const b = wrapRef.current.getBoundingClientRect()
    return { x: clientX - b.left, y: clientY - b.top }
  }

  // Mouse events
  const onMouseDown = e => { if (!drawMode) return; e.preventDefault(); const p = getRelPos(e.clientX, e.clientY); startRef.current = p; setDrawing(true); setRect({ x: p.x, y: p.y, w: 0, h: 0 }) }
  const onMouseMove = e => { if (!drawing || !startRef.current) return; const p = getRelPos(e.clientX, e.clientY); setRect({ x: Math.min(p.x, startRef.current.x), y: Math.min(p.y, startRef.current.y), w: Math.abs(p.x - startRef.current.x), h: Math.abs(p.y - startRef.current.y) }) }
  const onMouseUp = () => { if (!drawing) return; setDrawing(false) }

  // Touch events
  const onTouchStart = e => { if (!drawMode) return; e.preventDefault(); const t = e.touches[0]; const p = getRelPos(t.clientX, t.clientY); startRef.current = p; setDrawing(true); setRect({ x: p.x, y: p.y, w: 0, h: 0 }) }
  const onTouchMove = e => { if (!drawing || !startRef.current) return; e.preventDefault(); const t = e.touches[0]; const p = getRelPos(t.clientX, t.clientY); setRect({ x: Math.min(p.x, startRef.current.x), y: Math.min(p.y, startRef.current.y), w: Math.abs(p.x - startRef.current.x), h: Math.abs(p.y - startRef.current.y) }) }
  const onTouchEnd = () => { if (!drawing) return; setDrawing(false) }

  const screenToOriginal = r => ({ top: Math.round(r.y / scale.y), left: Math.round(r.x / scale.x), bottom: Math.round((r.y + r.h) / scale.y), right: Math.round((r.x + r.w) / scale.x) })

  const handleManualAdd = async () => {
    if (!manualName.trim()) return
    if (!rect || rect.w < 10 || rect.h < 10) { setSaved('Нарисуй рамку вокруг лица на фото'); setTimeout(() => setSaved(''), 3000); return }
    setManualLoading(true)
    try {
      const r = await api.post('/admin/add-face-manually', { photo_id: parseInt(id), person_name: manualName.trim(), box: screenToOriginal(rect) })
      setSaved(r.data.message); setTimeout(() => setSaved(''), 4000)
      setDrawMode(false); setRect(null); setManualName(''); loadData()
    } catch (err) { setSaved('Ошибка: ' + (err.response?.data?.detail || 'неизвестная')) }
    finally { setManualLoading(false) }
  }

  const handleSave = async faceId => {
    await api.post('/admin/label-face', { face_encoding_id: faceId, person_name: names[faceId] || '', photo_id: parseInt(id) })
    setSaved('Сохранено'); setTimeout(() => setSaved(''), 3000); loadData()
  }

  const cancelDraw = () => { setDrawMode(false); setRect(null); setManualName(''); setDrawing(false) }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#28292e' }}><Header />
      <div style={{ textAlign: 'center', padding: '80px 0', fontSize: 13, color: C.hint, fontFamily: 'Inter, sans-serif', fontWeight: 300 }}>Загрузка…</div>
    </div>
  )

  const { photo, faces, known_people } = data

  return (
    <div style={{ minHeight: '100vh', background: '#28292e', fontFamily: 'Inter, sans-serif' }}>
      <style>{`
        .markup-layout {
          display: flex;
          height: calc(100vh - 110px);
        }
        .markup-photo-wrap {
          flex: 1;
          background: #1e1f24;
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: 16px;
          overflow: auto;
        }
        .markup-panel {
          width: 340px;
          background: ${C.surface};
          border-left: 0.5px solid ${C.border};
          overflow-y: auto;
          padding: 16px;
          flex-shrink: 0;
        }
        @media (max-width: 767px) {
          .markup-layout {
            flex-direction: column;
            height: auto;
          }
          .markup-photo-wrap {
            height: 45vh;
            padding: 8px;
          }
          .markup-panel {
            width: 100%;
            border-left: none;
            border-top: 0.5px solid ${C.border};
            max-height: 55vh;
            overflow-y: auto;
          }
          .markup-toolbar {
            flex-wrap: wrap;
            gap: 8px !important;
          }
          .markup-toolbar-info {
            font-size: 12px !important;
            flex: 1 1 100%;
          }
        }
      `}</style>
      <Header />

      {saved && (
        <div style={{ fontSize: 13, padding: '8px 24px', fontWeight: 300, background: saved.includes('Ошибка') || saved.includes('рамку') ? '#9e2a2a' : '#2d6e45', color: '#fff' }}>
          {saved}
        </div>
      )}

      {/* Тулбар */}
      <div style={{ background: C.surface, borderBottom: `0.5px solid ${C.border}`, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 8 }} className="markup-toolbar">
        <Link to={`/event/${photo.event_id}`}
          style={{ height: 34, display: 'flex', alignItems: 'center', padding: '0 12px', border: `0.5px solid ${C.border}`, borderRadius: 6, fontSize: 12, color: C.muted, textDecoration: 'none', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', transition: 'all 0.15s', flexShrink: 0 }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
          ← Назад
        </Link>
        <div className="markup-toolbar-info" style={{ fontSize: 13, color: C.muted, fontWeight: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          Разметка: <span style={{ fontWeight: 400, color: C.text }}>{photo.filename}</span>
          <span style={{ margin: '0 6px' }}>·</span>{photo.event_name}
        </div>
        {drawMode && (
          <div style={{ fontSize: 11, padding: '3px 10px', borderRadius: 6, background: '#e8f0fb', color: '#3a6d9e', border: '0.5px solid #c8d8e8', fontWeight: 300, whiteSpace: 'nowrap', flexShrink: 0 }}>
            {isMobile ? 'Проведи пальцем по лицу' : 'Нарисуй рамку вокруг лица'}
          </div>
        )}
      </div>

      {/* Контент */}
      <div className="markup-layout">

        {/* Фото */}
        <div className="markup-photo-wrap">
          <div ref={wrapRef}
            style={{ position: 'relative', display: 'inline-block', cursor: drawMode ? 'crosshair' : 'default', touchAction: drawMode ? 'none' : 'auto' }}
            onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp}
            onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
            <img ref={imgRef} src={`/api/photo/${id}/image`} alt={photo.filename}
              style={{ maxWidth: '100%', maxHeight: isMobile ? '43vh' : 'calc(100vh - 160px)', borderRadius: 4, objectFit: 'contain', userSelect: 'none', display: 'block' }}
              onLoad={updateScale} draggable={false} />

            {!drawMode && faces.map((face, idx) => {
              if (!face.top && !face.bottom && !face.left && !face.right) return null
              const isRecognized = !!face.person_name
              const isActive = activeFace === face.id
              return (
                <div key={face.id} onClick={() => setActive(face.id)}
                  style={{ position: 'absolute', cursor: 'pointer', top: face.top * scale.y, left: face.left * scale.x, width: (face.right - face.left) * scale.x, height: (face.bottom - face.top) * scale.y, border: `${isActive ? 3 : 2}px solid ${isActive ? '#fff' : isRecognized ? '#6abf8a' : '#e8c84a'}` }}>
                  <div style={{ position: 'absolute', top: -18, left: 0, fontSize: 10, fontWeight: 600, padding: '1px 5px', borderRadius: 3, color: '#fff', background: isRecognized ? '#3a8a5a' : '#8a6a1a', fontFamily: 'Inter, sans-serif' }}>
                    {idx + 1}
                  </div>
                  <div style={{ position: 'absolute', bottom: -20, left: 0, fontSize: 10, padding: '1px 5px', borderRadius: 3, color: '#fff', background: 'rgba(0,0,0,0.7)', whiteSpace: 'nowrap', fontFamily: 'Inter, sans-serif', fontWeight: 300 }}>
                    {face.person_name || 'Неизвестен'}
                  </div>
                </div>
              )
            })}

            {drawMode && rect && rect.w > 2 && rect.h > 2 && (
              <div style={{ position: 'absolute', pointerEvents: 'none', top: rect.y, left: rect.x, width: rect.w, height: rect.h, border: '2px dashed #9aafc4', background: 'rgba(154,175,196,0.1)' }} />
            )}
          </div>
        </div>

        {/* Панель справа */}
        <div className="markup-panel">

          {!drawMode ? (
            <button onClick={() => setDrawMode(true)}
              style={{ width: '100%', marginBottom: 14, border: `1px dashed ${C.border}`, borderRadius: 6, padding: '10px 0', fontSize: 13, color: C.muted, background: 'transparent', cursor: 'pointer', fontFamily: 'Inter, sans-serif', fontWeight: 300, transition: 'all 0.15s' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
              Нарисовать рамку вручную
            </button>
          ) : (
            <div style={{ background: '#f8f8f6', border: `0.5px solid ${C.border}`, borderRadius: 6, padding: 14, marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: C.muted, fontWeight: 300, marginBottom: 10 }}>
                {rect && rect.w > 10 ? 'Рамка нарисована. Укажи имя и сохрани.' : isMobile ? 'Проведи пальцем по лицу на фото выше' : 'Нарисуй рамку вокруг лица на фото'}
              </div>

              {rect && rect.w > 10 && (
                <>
                  <label style={labelStyle}>Выбрать из известных</label>
                  <select value={manualName} onChange={e => setManualName(e.target.value)}
                    style={{ ...inputStyle, marginBottom: 10, cursor: 'pointer', color: manualName ? C.text : C.hint }}
                    onFocus={e => e.target.style.borderColor = C.dark}
                    onBlur={e => e.target.style.borderColor = C.border}>
                    <option value="">— выбрать —</option>
                    {known_people.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                  <label style={labelStyle}>Или новое имя</label>
                  <input type="text" value={manualName} onChange={e => setManualName(e.target.value)}
                    placeholder="Имя Фамилия" style={{ ...inputStyle, marginBottom: 12 }}
                    onFocus={e => e.target.style.borderColor = C.dark}
                    onBlur={e => e.target.style.borderColor = C.border} />
                </>
              )}

              <div style={{ display: 'flex', gap: 6 }}>
                {rect && rect.w > 10 && (
                  <button onClick={handleManualAdd} disabled={!manualName.trim() || manualLoading}
                    style={{ flex: 1, height: 34, background: C.dark, color: '#f0f0ee', border: 'none', borderRadius: 6, fontSize: 13, fontFamily: 'Inter, sans-serif', cursor: 'pointer', opacity: (!manualName.trim() || manualLoading) ? 0.4 : 1 }}>
                    {manualLoading ? 'Обработка…' : 'Сохранить'}
                  </button>
                )}
                {rect && rect.w > 10 && (
                  <button onClick={() => setRect(null)}
                    style={{ height: 34, padding: '0 10px', border: `0.5px solid ${C.border}`, borderRadius: 6, fontSize: 12, color: C.muted, background: 'transparent', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>
                    Перерисовать
                  </button>
                )}
                <button onClick={cancelDraw}
                  style={{ height: 34, padding: '0 10px', border: `0.5px solid ${C.border}`, borderRadius: 6, fontSize: 12, color: C.muted, background: 'transparent', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>
                  Отмена
                </button>
              </div>
            </div>
          )}

          {faces.length === 0 && !drawMode ? (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <div style={{ fontSize: 14, color: C.muted, fontFamily: "'Space Grotesk', sans-serif", fontWeight: 500, marginBottom: 6 }}>Лица не обнаружены</div>
              <div style={{ fontSize: 12, color: C.hint, fontWeight: 300 }}>Нарисуй рамку вручную чтобы указать человека</div>
            </div>
          ) : (
            <>
              {faces.length > 0 && (
                <>
                  <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 14, fontWeight: 500, color: C.text, marginBottom: 4 }}>Найдено лиц: {faces.length}</div>
                  <div style={{ fontSize: 12, color: C.hint, fontWeight: 300, marginBottom: 14 }}>Нажми на карточку, укажи имя и сохрани</div>
                </>
              )}

              {faces.map((face, idx) => {
                const isRecognized = !!face.person_name
                const isActive = activeFace === face.id
                const isManual = !face.top && !face.bottom && !face.left && !face.right
                return (
                  <div key={face.id} onClick={() => !isManual && setActive(face.id)}
                    style={{ border: `0.5px solid ${isActive ? C.dark : isRecognized ? '#b0d8c0' : C.border}`, borderRadius: 6, padding: 12, marginBottom: 10, cursor: isManual ? 'default' : 'pointer', background: isRecognized ? '#f4fbf6' : C.surface }}>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <div style={{ width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600, color: '#fff', background: isRecognized ? '#3a8a5a' : '#8a6a1a', flexShrink: 0 }}>
                        {idx + 1}
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 500, color: isRecognized ? '#2d6e45' : '#9e2a2a', fontFamily: "'Space Grotesk', sans-serif" }}>
                        {isRecognized ? face.person_name : 'Не распознан'}
                      </span>
                      {isManual && <span style={{ marginLeft: 'auto', fontSize: 10, color: C.muted, background: '#f0f0ee', padding: '2px 8px', borderRadius: 20, fontWeight: 300 }}>вручную</span>}
                    </div>

                    <div onClick={e => e.stopPropagation()}>
                      <label style={labelStyle}>Выбрать из известных</label>
                      <select value={names[face.id] || ''} onChange={e => setNames(n => ({ ...n, [face.id]: e.target.value }))}
                        style={{ ...inputStyle, marginBottom: 8, cursor: 'pointer' }}
                        onFocus={e => e.target.style.borderColor = C.dark}
                        onBlur={e => e.target.style.borderColor = C.border}>
                        <option value="">— выбрать —</option>
                        {known_people.map(p => <option key={p} value={p}>{p}</option>)}
                      </select>

                      <label style={labelStyle}>Или новое имя</label>
                      <input type="text" value={names[face.id] || ''} onChange={e => setNames(n => ({ ...n, [face.id]: e.target.value }))}
                        placeholder="Имя Фамилия" style={{ ...inputStyle, marginBottom: 4 }}
                        onFocus={e => e.target.style.borderColor = C.dark}
                        onBlur={e => e.target.style.borderColor = C.border} />
                      <div style={{ fontSize: 11, color: C.hint, fontWeight: 300, marginBottom: 10 }}>Оставь пустым чтобы убрать имя</div>

                      <button onClick={() => handleSave(face.id)}
                        style={{ width: '100%', height: 34, background: C.dark, color: '#f0f0ee', border: 'none', borderRadius: 6, fontSize: 13, fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}
                        onMouseEnter={e => e.currentTarget.style.opacity = '0.82'}
                        onMouseLeave={e => e.currentTarget.style.opacity = '1'}>
                        Сохранить
                      </button>
                    </div>
                  </div>
                )
              })}
            </>
          )}
        </div>
      </div>
    </div>
  )
}