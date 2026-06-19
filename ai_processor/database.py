import json
import os
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
from config import DB_CONFIG

_BASE_DIR = Path(__file__).parent


def get_connection():
    """Создаёт и возвращает соединение с PostgreSQL."""
    return psycopg.connect(**DB_CONFIG, row_factory=dict_row)


# ── Фотографии ────────────────────────────────────────────────────────────────

def get_photo_by_id(photo_id: int) -> dict | None:
    """Возвращает запись фотографии по ID."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM photos WHERE photo_id = %s", (photo_id,))
            return cur.fetchone()


def _persist_photo_path(photo_id: int, path: str) -> None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE photos SET file_path = %s WHERE photo_id = %s",
                (path, photo_id),
            )
        conn.commit()


def _find_photo_on_disk(filename: str, photo_id: int | None = None) -> str | None:
    """Ищет файл по имени в inbox/ и done/, с подсказкой по названию события."""
    if not filename:
        return None

    event_name = None
    if photo_id is not None:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT e.name
                    FROM photos p
                    JOIN events e ON e.event_id = p.event_id
                    WHERE p.photo_id = %s
                    """,
                    (photo_id,),
                )
                row = cur.fetchone()
                event_name = row["name"] if row else None

    matches: list[str] = []
    for root_name in ("done", "inbox"):
        root = _BASE_DIR / root_name
        if not root.exists():
            continue
        for path in root.rglob(filename):
            if path.is_file():
                matches.append(str(path))

    if not matches:
        return None
    if len(matches) == 1:
        return matches[0]

    if event_name:
        event_lower = event_name.lower()
        for path in matches:
            if event_lower in path.lower():
                return path

    return matches[0]


def resolve_photo_file_path(
    file_path: str | None,
    photo_id: int | None = None,
    filename: str | None = None,
) -> str | None:
    """
    Возвращает существующий путь к файлу на диске.
    Пробует: текущий путь → inbox/→done/ → поиск по имени файла.
  """
    if photo_id is not None and not filename:
        photo = get_photo_by_id(photo_id)
        if photo:
            filename = photo.get("filename") or filename
            file_path = file_path or photo.get("file_path")

    if file_path and os.path.exists(file_path):
        return file_path

    if file_path and "/inbox/" in file_path.replace("\\", "/"):
        alt = file_path.replace("/inbox/", "/done/", 1).replace(
            "\\inbox\\", "\\done\\", 1
        )
        if os.path.exists(alt):
            if photo_id is not None:
                _persist_photo_path(photo_id, alt)
            return alt

    name = filename or (os.path.basename(file_path) if file_path else None)
    found = _find_photo_on_disk(name, photo_id)
    if found and photo_id is not None:
        _persist_photo_path(photo_id, found)
    return found


def update_photo_paths_after_move(old_dir: str, new_dir: str) -> int:
    """Обновляет file_path в БД после перемещения папки из inbox/ в done/."""
    old_dir = old_dir.rstrip("/")
    new_dir = new_dir.rstrip("/")
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE photos
                SET file_path = REPLACE(file_path, %s, %s)
                WHERE file_path LIKE %s
                """,
                (old_dir, new_dir, old_dir + "/%"),
            )
            updated = cur.rowcount
        conn.commit()
    return updated


def update_photo_ai_results(photo_id: int, faces: list, objects: list, tags: list):
    """
    Записывает результаты AI-обработки обратно в таблицу photos.
    faces   — список словарей с данными о лицах
    objects — список словарей с обнаруженными объектами
    tags    — список строк-тегов
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE photos
                SET faces   = %s,
                    objects = %s,
                    tags    = %s
                WHERE photo_id = %s
                """,
                (json.dumps(faces, ensure_ascii=False),
                 json.dumps(objects, ensure_ascii=False),
                 json.dumps(tags, ensure_ascii=False),
                 photo_id)
            )
        conn.commit()


def get_all_processed_photos() -> list[dict]:
    """Возвращает все фото у которых есть результаты обработки лиц."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT photo_id, file_path FROM photos WHERE faces IS NOT NULL"
            )
            return cur.fetchall()


def update_photo_faces(photo_id: int, faces: list):
    """Обновляет только поле faces в таблице photos."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE photos SET faces = %s WHERE photo_id = %s",
                (json.dumps(faces, ensure_ascii=False), photo_id)
            )
        conn.commit()


def delete_face_encodings_for_photo(photo_id: int):
    """Удаляет старые кодировки лиц для конкретного фото."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM face_encodings WHERE photo_id = %s",
                (photo_id,)
            )
        conn.commit()


# ── Кодировки лиц (face_encodings) ───────────────────────────────────────────

def save_face_encoding(photo_id: int, encoding: list, face_location: dict, person_name: str | None):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO face_encodings (photo_id, encoding, face_location, person_name)
                VALUES (%s, %s, %s, %s)
                """,
                (photo_id,
                 json.dumps(encoding),
                 json.dumps(face_location),
                 person_name)
            )
        conn.commit()


def _person_tokens(name: str) -> set[str]:
    return {w.lower() for w in (name or "").split() if len(w) >= 3}


def same_person_name(a: str, b: str) -> bool:
    """Один и тот же человек: совпадают фамилия и имя (или длинный токен)."""
    ta, tb = _person_tokens(a), _person_tokens(b)
    if not ta or not tb:
        return False
    overlap = ta & tb
    if len(overlap) >= 2:
        return True
    return len(overlap) == 1 and any(len(t) >= 6 for t in overlap)


def get_person_name_registry() -> list[str]:
    """Список канонических ФИО — самый полный вариант на каждого человека."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT person_name FROM face_encodings
                WHERE person_name IS NOT NULL
                """
            )
            raw = [r["person_name"] for r in cur.fetchall()]

    kept: list[str] = []
    for name in sorted(raw, key=lambda n: (len(n.split()), len(n)), reverse=True):
        if not any(same_person_name(name, k) for k in kept):
            kept.append(name)
    return kept


def canonicalize_person_name(name: str, registry: list[str] | None = None) -> str:
    """Подставляет полное ФИО из реестра вместо укороченного варианта."""
    name = (name or "").strip()
    if not name:
        return name
    if registry is None:
        registry = get_person_name_registry()

    best = name
    best_key = (len(name.split()), len(name))
    for candidate in registry:
        if same_person_name(name, candidate):
            key = (len(candidate.split()), len(candidate))
            if key > best_key:
                best = candidate
                best_key = key
    return best


def get_all_known_faces() -> list[dict]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT face_encoding_id, encoding, person_name FROM face_encodings WHERE person_name IS NOT NULL"
            )
            rows = cur.fetchall()
    result = []
    for row in rows:
        result.append({
            "id":          row["face_encoding_id"],
            "encoding":    json.loads(row["encoding"]),
            "person_name": row["person_name"],
        })
    return result


# ── Категории объектов ────────────────────────────────────────────────────────

def get_or_create_category(name: str) -> int:
    """
    Возвращает category_id существующей категории или создаёт новую.
    Соответствует таблице object_categories.
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT category_id FROM object_categories WHERE name = %s", (name,))
            row = cur.fetchone()
            if row:
                return row["category_id"]
            cur.execute(
                "INSERT INTO object_categories (name) VALUES (%s) RETURNING category_id",
                (name,)
            )
            category_id = cur.fetchone()["category_id"]
        conn.commit()
    return category_id


# ── Объекты на фото (photo_objects) ──────────────────────────────────────────

def save_photo_object(photo_id: int, category_name: str, confidence: float, bounding_box: dict):
    """
    Сохраняет обнаруженный объект в таблицу photo_objects.
    bounding_box — {'x1', 'y1', 'x2', 'y2'}
    """
    category_id = get_or_create_category(category_name)
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO photo_objects (photo_id, category_id, confidence, bounding_box)
                VALUES (%s, %s, %s, %s)
                """,
                (photo_id,
                 category_id,
                 confidence,
                 json.dumps(bounding_box))
            )
        conn.commit()