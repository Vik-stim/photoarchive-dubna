import { useState, useRef } from 'react'
import Header from '../components/Header'

const C = {
  bg: '#f2f2f0', surface: '#fff', border: '#e4e4e0',
  text: '#2a2a28', muted: '#7a7a75', hint: '#b0b0aa',
  dark: '#38393e',
}

const labelStyle = {
  display: 'block', fontSize: 10, fontWeight: 500,
  letterSpacing: '0.8px', textTransform: 'uppercase',
  color: C.hint, marginBottom: 5, fontFamily: 'Inter, sans-serif',
}

const inputStyle = {
  width: '100%', height: 36, border: `0.5px solid ${C.border}`,
  borderRadius: 6, background: '#f8f8f6', fontSize: 13,
  fontFamily: 'Inter, sans-serif', fontWeight: 300,
  color: C.text, padding: '0 12px', outline: 'none',
  boxSizing: 'border-box',
}

export default function AdminRegisterPersonPage() {
  const [personName, setPersonName] = useState('')
  const [position, setPosition]     = useState('')
  const [files, setFiles]           = useState([])
  const [previews, setPreviews]     = useState([])
  const [loading, setLoading]       = useState(false)
  const [result, setResult]         = useState(null)
  const [rescanStatus, setRescan]   = useState(null)
  const [dragOver, setDragOver]     = useState(false)
  const fileInputRef = useRef(null)

  const addFiles = (newFiles) => {
    const imageFiles = Array.from(newFiles).filter(f =>
      f.type.startsWith('image/') || f.name.match(/\.(jpg|jpeg|png|webp|heic)$/i)
    )
    const urls = imageFiles.map(f => URL.createObjectURL(f))
    setFiles(prev => [...prev, ...imageFiles])
    setPreviews(prev => [...prev, ...urls])
  }

  const handleDrop = e => {
    e.preventDefault()
    setDragOver(false)
    addFiles(e.dataTransfer.files)
  }

  const removeFile = (idx) => {
    setFiles(prev => prev.filter((_, i) => i !== idx))
    setPreviews(prev => prev.filter((_, i) => i !== idx))
  }

  const handleSubmit = async e => {
    e.preventDefault()
    if (!personName.trim() || files.length === 0) return
    setLoading(true); setResult(null); setRescan(null)
    const formData = new FormData()
    formData.append('person_name', personName.trim())
    formData.append('position', position.trim())
    formData.append('photo_id_ref', 310)
    files.forEach(f => formData.append('files', f))
    try {
      const token = localStorage.getItem('token')
      const res = await fetch('/api/admin/register-person', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData,
      })
      const data = await res.json()
      setResult(data)
      if (data.ok) {
        setRescan('running')
        await fetch('/api/admin/rescan', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
        await waitForRescan(token)
        setRescan('done')
        setPersonName(''); setPosition(''); setFiles([]); setPreviews([])
      }
    } catch (err) {
      setResult({ ok: false, message: 'Ошибка при отправке' })
    } finally { setLoading(false) }
  }

  const waitForRescan = async (token) => {
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 3000))
      try {
        const res = await fetch('/api/processing-status', { headers: { 'Authorization': `Bearer ${token}` } })
        const status = await res.json()
        if (!status.is_processing) break
      } catch {}
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: C.bg, fontFamily: 'Inter, sans-serif' }}>
      <Header />
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px 40px' }}>

        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 16, fontWeight: 500, color: C.text, marginBottom: 4 }}>
          Регистрация нового человека
        </div>
        <div style={{ fontSize: 13, color: C.hint, fontWeight: 300, marginBottom: 24 }}>
          Загрузи 3–5 чётких фото лица с разных ракурсов для лучшего распознавания
        </div>

        {/* Результат регистрации */}
        {result && (
          <div style={{ padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13,
            background: result.ok ? '#eef4ee' : '#fce8e8',
            color: result.ok ? '#2d6e45' : '#9e2a2a',
            border: `0.5px solid ${result.ok ? '#c0d8c0' : '#f0c0c0'}` }}>
            <div style={{ fontWeight: 500 }}>{result.message}</div>
            {result.errors?.length > 0 && (
              <ul style={{ fontSize: 11, marginTop: 6, paddingLeft: 16 }}>
                {result.errors.map((e, i) => <li key={i}>⚠️ {e}</li>)}
              </ul>
            )}
          </div>
        )}

        {/* Статус ресканирования */}
        {rescanStatus === 'running' && (
          <div style={{ padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13,
            background: '#fffbe6', color: '#856a00', border: '0.5px solid #e6d87a',
            display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#e6b800', display: 'inline-block' }} />
            Система ищет {personName} на всех загруженных фото… Это займёт несколько минут.
          </div>
        )}

        {rescanStatus === 'done' && (
          <div style={{ padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13,
            background: '#eef4ee', color: '#2d6e45', border: '0.5px solid #c0d8c0',
            display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>✅</span>
            <div>
              <div style={{ fontWeight: 500 }}>Готово! {personName} зарегистрирован.</div>
              <div style={{ fontSize: 11, marginTop: 2, color: '#4a9a6a' }}>Перейди в архив и найди его через поиск по имени.</div>
            </div>
          </div>
        )}

        {/* Форма */}
        <div style={{ background: C.surface, borderRadius: 8, border: `0.5px solid ${C.border}`, padding: 24 }}>

          {/* ФИО */}
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>ФИО *</label>
            <input type="text" value={personName} onChange={e => setPersonName(e.target.value)}
              placeholder="Степаненко Алексей Александрович"
              style={inputStyle} required
              onFocus={e => e.target.style.borderColor = C.dark}
              onBlur={e => e.target.style.borderColor = C.border} />
          </div>

          {/* Должность */}
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>Должность / теги для поиска</label>
            <input type="text" value={position} onChange={e => setPosition(e.target.value)}
              placeholder="заместитель главы, по вопросам градостроительства"
              style={inputStyle}
              onFocus={e => e.target.style.borderColor = C.dark}
              onBlur={e => e.target.style.borderColor = C.border} />
            <div style={{ fontSize: 11, color: C.hint, marginTop: 4, fontWeight: 300 }}>
              Несколько тегов — через запятую
            </div>
          </div>

          {/* Загрузка фото */}
          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>Фотографии для обучения * ({files.length} выбрано)</label>
            <div
              onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{ border: `1.5px dashed ${dragOver ? C.dark : C.border}`, borderRadius: 8,
                padding: '20px 16px', textAlign: 'center', cursor: 'pointer',
                background: dragOver ? '#f0f0ee' : '#f8f8f6', transition: 'all 0.15s' }}>
              <div style={{ fontSize: 24, marginBottom: 6 }}>📸</div>
              <div style={{ fontSize: 13, fontWeight: 400, color: C.text, marginBottom: 2 }}>
                Перетащи фото или нажми чтобы выбрать
              </div>
              <div style={{ fontSize: 11, color: C.hint, fontWeight: 300 }}>
                Можно добавлять по несколько раз
              </div>
              <input ref={fileInputRef} type="file" accept="image/*" multiple
                style={{ display: 'none' }} onChange={e => addFiles(e.target.files)} />
            </div>

            {/* Превью */}
            {previews.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, marginTop: 12 }}>
                {previews.map((url, idx) => (
                  <div key={idx} style={{ position: 'relative' }}>
                    <img src={url} alt="" style={{ width: '100%', height: 72, objectFit: 'cover', borderRadius: 6, border: `0.5px solid ${C.border}`, display: 'block' }} />
                    <button type="button" onClick={() => removeFile(idx)}
                      style={{ position: 'absolute', top: 2, right: 2, width: 18, height: 18, borderRadius: '50%',
                        background: '#c0392b', color: '#fff', border: 'none', cursor: 'pointer',
                        fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      ×
                    </button>
                  </div>
                ))}
                <div onClick={() => fileInputRef.current?.click()}
                  style={{ width: '100%', height: 72, border: `1.5px dashed ${C.border}`, borderRadius: 6,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', color: C.hint, fontSize: 22, transition: 'border-color 0.15s' }}
                  onMouseEnter={e => e.currentTarget.style.borderColor = C.dark}
                  onMouseLeave={e => e.currentTarget.style.borderColor = C.border}>
                  +
                </div>
              </div>
            )}
          </div>

          {/* Кнопка */}
          <button type="button" onClick={handleSubmit}
            disabled={loading || !personName.trim() || files.length === 0}
            style={{ width: '100%', height: 40, background: C.dark, color: '#f0f0ee',
              border: 'none', borderRadius: 6, fontSize: 13, fontFamily: 'Inter, sans-serif',
              fontWeight: 500, cursor: (loading || !personName.trim() || files.length === 0) ? 'not-allowed' : 'pointer',
              opacity: (loading || !personName.trim() || files.length === 0) ? 0.4 : 1,
              transition: 'opacity 0.15s' }}
            onMouseEnter={e => { if (!e.currentTarget.disabled) e.currentTarget.style.opacity = '0.82' }}
            onMouseLeave={e => e.currentTarget.style.opacity = (loading || !personName.trim() || files.length === 0) ? '0.4' : '1'}>
            {loading
              ? rescanStatus === 'running' ? '⏳ Ищем на фото...' : '⏳ Регистрация...'
              : `Зарегистрировать${files.length > 0 ? ` (${files.length} фото)` : ''}`
            }
          </button>
        </div>
      </div>
    </div>
  )
}