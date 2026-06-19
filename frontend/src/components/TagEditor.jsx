import { useState } from "react";
import { X, Plus, Tag } from "lucide-react";
import api from "../api";

const C = {
  bg: "#f2f2f0",
  surface: "#fff",
  border: "#e4e4e0",
  text: "#2a2a28",
  muted: "#7a7a75",
  hint: "#b0b0aa",
  dark: "#38393e",
};

export default function TagEditor({ photoId, initialTags = [], canEdit }) {
  const parseTagsFromString = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try {
      return JSON.parse(raw);
    } catch {
      return raw.split(",").map((t) => t.trim()).filter(Boolean);
    }
  };

  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState(parseTagsFromString(initialTags));
  const [newTag, setNewTag] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  if (!canEdit) return null;

  const addTag = () => {
    const trimmed = newTag.trim().toLowerCase();
    if (!trimmed) return;
    if (tags.includes(trimmed)) {
      setError("Такой тег уже есть");
      return;
    }
    setTags([...tags, trimmed]);
    setNewTag("");
    setError("");
    setSaved(false);
  };

  const removeTag = (tagToRemove) => {
    setTags(tags.filter((t) => t !== tagToRemove));
    setSaved(false);
  };

  const saveTags = async () => {
    setSaving(true);
    setError("");
    try {
      await api.patch(`/photos/${photoId}/tags`, { tags });
      setSaved(true);
      setTimeout(() => setOpen(false), 800);
    } catch {
      setError("Ошибка сохранения.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ marginTop: 4 }}>
      <button
        type="button"
        onClick={() => {
          setOpen(!open);
          setSaved(false);
        }}
        style={{
          fontSize: 11,
          color: C.hint,
          background: "none",
          border: "none",
          cursor: "pointer",
          padding: 0,
          fontFamily: "Inter, sans-serif",
          fontWeight: 300,
          display: "flex",
          alignItems: "center",
          gap: 4,
          transition: "color 0.15s",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = C.text;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = C.hint;
        }}
      >
        <Tag size={11} />
        {open ? "Скрыть" : "Редактировать теги"}
      </button>

      {open && (
        <div
          style={{
            marginTop: 8,
            padding: "10px 10px 12px",
            background: "#f8f8f6",
            borderRadius: 6,
            border: `0.5px solid ${C.border}`,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 4,
              marginBottom: 8,
              minHeight: 18,
            }}
          >
            {tags.length === 0 && (
              <span
                style={{
                  fontSize: 11,
                  color: C.hint,
                  fontWeight: 300,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                Нет тегов
              </span>
            )}
            {tags.map((tag) => (
              <span
                key={tag}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  color: C.muted,
                  background: "#f0f0ee",
                  padding: "2px 6px 2px 8px",
                  borderRadius: 20,
                  fontWeight: 300,
                  fontFamily: "Inter, sans-serif",
                }}
              >
                {tag}
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: C.hint,
                    padding: 0,
                    display: "flex",
                    alignItems: "center",
                    transition: "color 0.15s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = "#c0392b";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = C.hint;
                  }}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>

          <div style={{ display: "flex", gap: 6, marginBottom: error ? 6 : 8 }}>
            <input
              type="text"
              value={newTag}
              onChange={(e) => {
                setNewTag(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addTag();
                }
              }}
              placeholder="Новый тег..."
              style={{
                flex: 1,
                height: 30,
                border: `0.5px solid ${C.border}`,
                borderRadius: 6,
                background: C.surface,
                fontSize: 12,
                fontFamily: "Inter, sans-serif",
                fontWeight: 300,
                color: C.text,
                padding: "0 10px",
                outline: "none",
              }}
              onFocus={(e) => {
                e.target.style.borderColor = C.dark;
              }}
              onBlur={(e) => {
                e.target.style.borderColor = C.border;
              }}
            />
            <button
              type="button"
              onClick={addTag}
              style={{
                height: 30,
                width: 30,
                flexShrink: 0,
                background: "transparent",
                border: `0.5px solid ${C.border}`,
                borderRadius: 6,
                cursor: "pointer",
                color: C.muted,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "all 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = C.dark;
                e.currentTarget.style.color = C.text;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = C.border;
                e.currentTarget.style.color = C.muted;
              }}
            >
              <Plus size={12} />
            </button>
          </div>

          {error && (
            <p
              style={{
                fontSize: 11,
                color: "#c0392b",
                marginBottom: 8,
                fontWeight: 300,
                fontFamily: "Inter, sans-serif",
              }}
            >
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={saveTags}
            disabled={saving}
            style={{
              width: "100%",
              height: 32,
              background: C.dark,
              color: "#f0f0ee",
              border: "none",
              borderRadius: 6,
              fontSize: 12,
              fontFamily: "Inter, sans-serif",
              fontWeight: 400,
              cursor: saving ? "default" : "pointer",
              opacity: saving ? 0.5 : 1,
              transition: "opacity 0.15s",
            }}
            onMouseEnter={(e) => {
              if (!saving) e.currentTarget.style.opacity = "0.82";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = saving ? "0.5" : "1";
            }}
          >
            {saving ? "Сохранение…" : saved ? "Сохранено" : "Сохранить"}
          </button>
        </div>
      )}
    </div>
  );
}
