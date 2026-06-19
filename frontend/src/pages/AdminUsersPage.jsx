import { useState, useEffect } from 'react'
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

const emptyForm = { username: '', email: '', password: '', role: 'user', first_name: '', last_name: '', is_active: true }

const ROLE_LABEL = { admin: 'Администратор', editor: 'Редактор', user: 'Пользователь' }
const ROLE_BG    = { admin: '#fce8e8', editor: '#e8f0fb', user: '#f0f0ee' }
const ROLE_COLOR = { admin: '#9e2a2a', editor: '#2a4a8a', user: '#5a5a55' }

export default function AdminUsersPage() {
  const [users, setUsers]       = useState([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm]         = useState(emptyForm)
  const [editId, setEditId]     = useState(null)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState(null)

  const load = () => api.get('/admin/users').then(r => setUsers(r.data))
  useEffect(() => { load() }, [])

  const openCreate = () => { setEditId(null); setForm(emptyForm); setError(null); setShowForm(true) }

  const openEdit = u => {
    setEditId(u.user_id)
    setForm({ username: u.username||'', email: u.email||'', password: '', role: u.role||'user', first_name: u.first_name||'', last_name: u.last_name||'', is_active: u.is_active??true })
    setError(null); setShowForm(true)
  }

  const handleSave = async () => {
    setError(null)
    if (!form.username.trim()) return setError('Введите логин')
    if (!editId && !form.password.trim()) return setError('Введите пароль')
    setSaving(true)
    try {
      if (editId) {
        const payload = { username: form.username, email: form.email, role: form.role, first_name: form.first_name, last_name: form.last_name, is_active: form.is_active }
        if (form.password.trim()) payload.password = form.password
        await api.put(`/admin/users/${editId}`, payload)
      } else {
        await api.post('/admin/users', form)
      }
      setShowForm(false); setForm(emptyForm); setEditId(null); load()
    } catch (e) {
      setError(e.response?.data?.detail || 'Ошибка при сохранении')
    } finally { setSaving(false) }
  }

  const handleDelete = async id => {
    if (!confirm('Удалить пользователя?')) return
    await api.delete(`/admin/users/${id}`); load()
  }

  const handleRoleChange = async (id, role) => {
    await api.put(`/admin/users/${id}`, { role }); load()
  }

  const close = () => { setShowForm(false); setForm(emptyForm); setEditId(null); setError(null) }

  const Field = ({ label, children }) => (
    <div>
      <label style={labelStyle}>{label}</label>
      {children}
    </div>
  )

  return (
    <div style={{ minHeight: '100vh', background: C.bg, fontFamily: 'Inter, sans-serif' }}>
      <style>{`
        .users-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; gap: 12px; flex-wrap: wrap; }
        .users-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
        .users-table { width: 100%; border-collapse: collapse; }
        .users-table th, .users-table td { padding: 12px 16px; }
        .users-table-wrap { background: ${C.surface}; border-radius: 8px; border: 0.5px solid ${C.border}; overflow: hidden; }
        /* Мобильная версия таблицы */
        @media (max-width: 600px) {
          .users-form-grid { grid-template-columns: 1fr; }
          .users-table thead { display: none; }
          .users-table tr {
            display: block;
            padding: 12px 16px;
            border-bottom: 0.5px solid ${C.border};
          }
          .users-table td {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 4px 0;
            font-size: 13px;
          }
          .users-table td:before {
            content: attr(data-label);
            font-size: 10px;
            font-weight: 500;
            letter-spacing: 0.8px;
            text-transform: uppercase;
            color: ${C.hint};
            font-family: Inter, sans-serif;
            flex-shrink: 0;
            margin-right: 8px;
          }
          .users-table td:last-child { justify-content: flex-end; padding-top: 8px; }
        }
      `}</style>
      <Header />
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '20px 16px 40px' }}>

        {/* Шапка */}
        <div className="users-header">
          <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 15, fontWeight: 500, color: C.text }}>
            Управление пользователями
          </div>
          <button onClick={openCreate}
            style={{ height: 34, background: C.dark, color: '#f0f0ee', border: 'none', borderRadius: 6, padding: '0 16px', fontSize: 13, fontFamily: 'Inter, sans-serif', fontWeight: 400, cursor: 'pointer', transition: 'opacity 0.15s', whiteSpace: 'nowrap' }}
            onMouseEnter={e => e.currentTarget.style.opacity = '0.82'}
            onMouseLeave={e => e.currentTarget.style.opacity = '1'}>
            + Добавить пользователя
          </button>
        </div>

        {/* Форма */}
        {showForm && (
          <div style={{ background: C.surface, borderRadius: 8, border: `0.5px solid ${C.border}`, padding: 20, marginBottom: 16 }}>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 14, fontWeight: 500, color: C.text, marginBottom: 18 }}>
              {editId ? 'Редактировать пользователя' : 'Новый пользователь'}
            </div>

            {error && (
              <div style={{ fontSize: 13, padding: '8px 12px', borderRadius: 6, marginBottom: 14, background: '#fce8e8', color: '#9e2a2a', border: '0.5px solid #f0c0c0' }}>
                {error}
              </div>
            )}

            <div className="users-form-grid">
              <Field label="Имя">
                <input type="text" value={form.first_name} onChange={e => setForm(f => ({...f, first_name: e.target.value}))}
                  placeholder="Виктория" style={inputStyle}
                  onFocus={e => e.target.style.borderColor = C.dark} onBlur={e => e.target.style.borderColor = C.border} />
              </Field>
              <Field label="Фамилия">
                <input type="text" value={form.last_name} onChange={e => setForm(f => ({...f, last_name: e.target.value}))}
                  placeholder="Ступина" style={inputStyle}
                  onFocus={e => e.target.style.borderColor = C.dark} onBlur={e => e.target.style.borderColor = C.border} />
              </Field>
              <Field label="Логин *">
                <input type="text" value={form.username} onChange={e => setForm(f => ({...f, username: e.target.value}))}
                  placeholder="vstupina" style={inputStyle}
                  onFocus={e => e.target.style.borderColor = C.dark} onBlur={e => e.target.style.borderColor = C.border} />
              </Field>
              <Field label="Email">
                <input type="email" value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))}
                  placeholder="vstupina@dubna.ru" style={inputStyle}
                  onFocus={e => e.target.style.borderColor = C.dark} onBlur={e => e.target.style.borderColor = C.border} />
              </Field>
              <Field label={editId ? 'Пароль (пусто = не менять)' : 'Пароль *'}>
                <input type="password" value={form.password} onChange={e => setForm(f => ({...f, password: e.target.value}))}
                  placeholder={editId ? 'Новый пароль…' : 'Пароль'} style={inputStyle}
                  onFocus={e => e.target.style.borderColor = C.dark} onBlur={e => e.target.style.borderColor = C.border} />
              </Field>
              <Field label="Роль *">
                <select value={form.role} onChange={e => setForm(f => ({...f, role: e.target.value}))}
                  style={{ ...inputStyle, cursor: 'pointer', color: C.muted }}>
                  <option value="user">Пользователь</option>
                  <option value="editor">Редактор</option>
                  <option value="admin">Администратор</option>
                </select>
              </Field>
            </div>

            {editId && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
                <input type="checkbox" id="is_active" checked={form.is_active}
                  onChange={e => setForm(f => ({...f, is_active: e.target.checked}))}
                  style={{ width: 14, height: 14, cursor: 'pointer' }} />
                <label htmlFor="is_active" style={{ fontSize: 13, color: C.muted, cursor: 'pointer', fontWeight: 300 }}>
                  Пользователь активен
                </label>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleSave} disabled={saving}
                style={{ height: 34, background: C.dark, color: '#f0f0ee', border: 'none', borderRadius: 6, padding: '0 20px', fontSize: 13, fontFamily: 'Inter, sans-serif', fontWeight: 400, cursor: 'pointer', opacity: saving ? 0.5 : 1, transition: 'opacity 0.15s' }}
                onMouseEnter={e => { if (!saving) e.currentTarget.style.opacity = '0.82' }}
                onMouseLeave={e => e.currentTarget.style.opacity = saving ? '0.5' : '1'}>
                {saving ? 'Сохранение…' : editId ? 'Сохранить' : 'Создать'}
              </button>
              <button onClick={close}
                style={{ height: 34, background: 'transparent', border: `0.5px solid ${C.border}`, borderRadius: 6, padding: '0 16px', fontSize: 13, fontFamily: 'Inter, sans-serif', color: C.muted, cursor: 'pointer', transition: 'all 0.15s' }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = C.dark; e.currentTarget.style.color = C.text }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted }}>
                Отмена
              </button>
            </div>
          </div>
        )}

        {/* Таблица */}
        <div className="users-table-wrap">
          <table className="users-table">
            <thead>
              <tr style={{ borderBottom: `0.5px solid ${C.border}` }}>
                {['Пользователь', 'Email', 'Роль', 'Статус', ''].map(h => (
                  <th key={h} style={{ textAlign: h === '' ? 'right' : 'left', fontSize: 10, fontWeight: 500, letterSpacing: '0.8px', textTransform: 'uppercase', color: C.hint, fontFamily: 'Inter, sans-serif' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u, i) => (
                <tr key={u.user_id}
                  style={{ borderBottom: i < users.length - 1 ? `0.5px solid ${C.border}` : 'none', transition: 'background 0.1s' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f8f8f6'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <td data-label="Пользователь">
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 400, color: C.text }}>{u.username}</div>
                      {(u.first_name || u.last_name) && (
                        <div style={{ fontSize: 11, color: C.hint, fontWeight: 300, marginTop: 2 }}>
                          {[u.last_name, u.first_name].filter(Boolean).join(' ')}
                        </div>
                      )}
                    </div>
                  </td>
                  <td data-label="Email" style={{ fontSize: 13, color: C.muted, fontWeight: 300 }}>{u.email || '—'}</td>
                  <td data-label="Роль">
                    <select value={u.role} onChange={e => handleRoleChange(u.user_id, e.target.value)}
                      style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, border: 'none', outline: 'none', cursor: 'pointer', fontFamily: 'Inter, sans-serif', fontWeight: 400, background: ROLE_BG[u.role], color: ROLE_COLOR[u.role] }}>
                      <option value="user">Пользователь</option>
                      <option value="editor">Редактор</option>
                      <option value="admin">Администратор</option>
                    </select>
                  </td>
                  <td data-label="Статус">
                    <span style={{ fontSize: 11, padding: '2px 10px', borderRadius: 20, fontFamily: 'Inter, sans-serif', fontWeight: 300, background: u.is_active ? '#e8f4ee' : '#f0f0ee', color: u.is_active ? '#2d6e45' : C.hint }}>
                      {u.is_active ? 'Активен' : 'Неактивен'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                      <button onClick={() => openEdit(u)}
                        style={{ fontSize: 12, color: C.muted, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Inter, sans-serif', transition: 'color 0.15s' }}
                        onMouseEnter={e => e.target.style.color = C.text}
                        onMouseLeave={e => e.target.style.color = C.muted}>
                        Изменить
                      </button>
                      <button onClick={() => handleDelete(u.user_id)}
                        style={{ fontSize: 12, color: '#d0a0a0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Inter, sans-serif', transition: 'color 0.15s' }}
                        onMouseEnter={e => e.target.style.color = '#c0392b'}
                        onMouseLeave={e => e.target.style.color = '#d0a0a0'}>
                        Удалить
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}