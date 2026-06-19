# app.py
import json
import os
import hashlib
import zipfile
import tempfile
import re
from datetime import datetime, timedelta
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, Form, Depends, HTTPException, status, UploadFile, File
from urllib.parse import quote
import aiofiles
from fastapi.responses import HTMLResponse, FileResponse, RedirectResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import JWTError, jwt
from pydantic import BaseModel
from database import (
    get_connection,
    resolve_photo_file_path,
    get_person_name_registry,
    canonicalize_person_name,
)
import uvicorn


@asynccontextmanager
async def lifespan(app: FastAPI):
    import threading
    from scheduler import start_scheduler
    t = threading.Thread(target=start_scheduler, daemon=True)
    t.start()
    yield


SECRET_KEY = "dubna_photo_archive_secret_key_2026"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 8

app = FastAPI(title="Фотоархив Дубна", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

templates = Jinja2Templates(directory="templates")
os.makedirs("uploads", exist_ok=True)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


class UserCreate(BaseModel):
    username: str
    email: str
    password: str
    role: str
    first_name: str = None
    last_name: str = None


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

def verify_password(password: str, hashed: str) -> bool:
    return hash_password(password) == hashed

def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def get_user_from_db(username: str) -> dict | None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT user_id, username, email, hashed_password, role, is_active FROM users WHERE username = %s",
                (username,)
            )
            return cur.fetchone()

async def get_current_user(token: str = Depends(oauth2_scheme)) -> dict | None:
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if not username:
            return None
        return get_user_from_db(username)
    except JWTError:
        return None

async def require_user(current_user: dict = Depends(get_current_user)):
    if not current_user:
        raise HTTPException(status_code=401, detail="Необходима авторизация")
    return current_user

async def require_editor(current_user: dict = Depends(get_current_user)):
    if not current_user:
        raise HTTPException(status_code=401, detail="Необходима авторизация")
    if current_user["role"] not in ("editor", "admin"):
        raise HTTPException(status_code=403, detail="Недостаточно прав")
    return current_user

async def require_admin(current_user: dict = Depends(get_current_user)):
    if not current_user:
        raise HTTPException(status_code=401, detail="Необходима авторизация")
    if current_user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Только для администратора")
    return current_user

def _normalize_person_names(names: list[str], registry: list[str]) -> list[str]:
    result: list[str] = []
    for name in names:
        canonical = canonicalize_person_name(name, registry)
        if canonical and canonical not in result:
            result.append(canonical)
    return result


def _names_from_faces_json(faces_raw) -> list[str]:
    if not faces_raw:
        return []
    try:
        data = json.loads(faces_raw) if isinstance(faces_raw, str) else faces_raw
    except (json.JSONDecodeError, TypeError):
        return []
    if not isinstance(data, list):
        return []
    names = []
    for item in data:
        if not isinstance(item, dict):
            continue
        n = (item.get("person_name") or "").strip()
        if n and n not in names:
            names.append(n)
    return names


def format_results(rows: list) -> list:
    registry = get_person_name_registry() if rows else []
    photo_map = {}
    for row in rows:
        pid = row["photo_id"]
        if pid not in photo_map:
            tags = row["tags"] or ""
            try:
                tags_list = json.loads(tags) if tags.startswith("[") else tags.split(",")
                tags = ", ".join(t.strip() for t in tags_list if t.strip())
            except Exception:
                pass
            photo_map[pid] = {
                "photo_id":     pid,
                "filename":     row["filename"],
                "file_path":    row["file_path"],
                "img_url":      f"/api/photo/{pid}/image",
                "tags":         tags,
                "event_name":   row.get("event_name") or "—",
                "person_names": [],
                "person_name":  "",
                "_faces":       row.get("faces"),
            }
        elif row.get("faces") and not photo_map[pid].get("_faces"):
            photo_map[pid]["_faces"] = row["faces"]

        pn = row.get("person_name")
        if pn and pn not in photo_map[pid]["person_names"]:
            photo_map[pid]["person_names"].append(pn)

    for photo in photo_map.values():
        for name in _names_from_faces_json(photo.pop("_faces", None)):
            if name not in photo["person_names"]:
                photo["person_names"].append(name)
        photo["person_names"] = _normalize_person_names(photo["person_names"], registry)
        photo["person_name"] = ", ".join(photo["person_names"])

    return list(photo_map.values())


def _search_words(q: str) -> list[str]:
    return [w.strip() for w in q.split() if len(w.strip()) >= 2]


def _photo_matches_person_word(word: str) -> tuple[str, list]:
    pattern = f"%{word}%"
    return """
        p.photo_id IN (
            SELECT p2.photo_id FROM photos p2
            WHERE (p2.faces IS NOT NULL AND p2.faces::text ILIKE %s)
               OR (p2.tags IS NOT NULL AND p2.tags::text ILIKE %s)
               OR EXISTS (
                   SELECT 1 FROM face_encodings fe
                   WHERE fe.photo_id = p2.photo_id
                     AND fe.person_name IS NOT NULL
                     AND fe.person_name ILIKE %s
               )
        )
    """, [pattern, pattern, pattern]


def _photos_with_all_people(words: list[str]) -> tuple[str, list]:
    if len(words) < 2:
        return "", []
    parts = []
    params = []
    for word in words:
        clause, word_params = _photo_matches_person_word(word)
        parts.append(clause.strip())
        params.extend(word_params)
    return "(" + " AND ".join(parts) + ")", params


def _person_search_clause(q: str) -> tuple[str, list]:
    words = _search_words(q)
    if len(words) >= 2:
        return _photos_with_all_people(words)
    pattern = f"%{q.strip()}%"
    return """(
        EXISTS (
            SELECT 1 FROM face_encodings fe
            WHERE fe.photo_id = p.photo_id
              AND fe.person_name IS NOT NULL
              AND fe.person_name ILIKE %s
        )
        OR (p.faces IS NOT NULL AND p.faces::text ILIKE %s)
        OR (p.tags IS NOT NULL AND p.tags::text ILIKE %s)
    )""", [pattern, pattern, pattern]


# ── Авторизация ───────────────────────────────────────────────────────────────

@app.post("/api/auth/login")
async def login(form_data: OAuth2PasswordRequestForm = Depends()):
    user = get_user_from_db(form_data.username)
    if not user or not verify_password(form_data.password, user["hashed_password"]):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")
    if not user["is_active"]:
        raise HTTPException(status_code=401, detail="Аккаунт отключён")
    token = create_access_token({"sub": user["username"]})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id":  user["user_id"],
            "username": user["username"],
            "email":    user["email"],
            "role":     user["role"],
        }
    }

@app.get("/api/auth/me")
async def get_me(current_user: dict = Depends(require_user)):
    return {
        "user_id":  current_user["user_id"],
        "username": current_user["username"],
        "email":    current_user["email"],
        "role":     current_user["role"],
    }


# ── События ───────────────────────────────────────────────────────────────────

@app.get("/api/events")
async def get_events(sort: str = "date_desc", current_user: dict = Depends(require_user)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT e.event_id, e.name, e.date,
                        COUNT(p.photo_id) as photo_count,
                        MIN(p.photo_id) as cover_photo_id
                FROM events e
                LEFT JOIN photos p ON p.event_id = e.event_id
                WHERE e.name != 'Тренировочные фото'
                GROUP BY e.event_id, e.name, e.date
            """)
            rows = cur.fetchall()

    events = []
    for row in rows:
        date_str = date_sort = ""
        if row["date"]:
            date_str  = row["date"].strftime("%d.%m.%Y")
            date_sort = row["date"].strftime("%Y-%m-%d")
        events.append({
            "event_id":       row["event_id"],
            "name":           row["name"],
            "date":           date_str,
            "date_sort":      date_sort,
            "photo_count":    row["photo_count"],
            "cover_photo_id": row["cover_photo_id"],
            "cover_url":      f"/api/photo/{row['cover_photo_id']}/image" if row["cover_photo_id"] else None,
        })

    if sort == "date_asc":    events.sort(key=lambda x: x["date_sort"])
    elif sort == "date_desc": events.sort(key=lambda x: x["date_sort"], reverse=True)
    elif sort == "name_asc":  events.sort(key=lambda x: x["name"].lower())
    elif sort == "name_desc": events.sort(key=lambda x: x["name"].lower(), reverse=True)
    return events

@app.get("/api/events/{event_id}")
async def get_event(event_id: int, current_user: dict = Depends(require_user)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT name, date FROM events WHERE event_id = %s", (event_id,))
            event = cur.fetchone()
            cur.execute("""
                SELECT DISTINCT p.photo_id, p.filename, p.file_path, p.tags, p.faces,
                       fe.person_name, e.name as event_name
                FROM photos p
                LEFT JOIN face_encodings fe ON fe.photo_id = p.photo_id
                LEFT JOIN events e ON e.event_id = p.event_id
                WHERE p.event_id = %s ORDER BY p.photo_id
            """, (event_id,))
            rows = cur.fetchall()

    if not event:
        raise HTTPException(status_code=404, detail="Событие не найдено")
    return {
        "event_id": event_id,
        "name":     event["name"],
        "date":     event["date"].strftime("%d.%m.%Y") if event["date"] else "",
        "photos":   format_results(rows),
    }

@app.put("/api/events/{event_id}")
async def update_event(event_id: int, data: dict, current_user: dict = Depends(require_admin)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE events SET name = %s, date = %s WHERE event_id = %s",
                (data.get("name"), data.get("date") or None, event_id)
            )
        conn.commit()
    return {"ok": True}

@app.delete("/api/events/{event_id}")
async def delete_event(event_id: int, current_user: dict = Depends(require_admin)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM photo_objects WHERE photo_id IN (SELECT photo_id FROM photos WHERE event_id = %s)", (event_id,))
            cur.execute("DELETE FROM face_encodings WHERE photo_id IN (SELECT photo_id FROM photos WHERE event_id = %s)", (event_id,))
            cur.execute("DELETE FROM photos WHERE event_id = %s", (event_id,))
            cur.execute("DELETE FROM events WHERE event_id = %s", (event_id,))
        conn.commit()
    return {"ok": True}


# ── Скачать всё событие ZIP ───────────────────────────────────────────────────

@app.get("/api/events/{event_id}/download")
async def download_event(event_id: int, current_user: dict = Depends(require_user)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT name FROM events WHERE event_id = %s", (event_id,))
            event = cur.fetchone()
            if not event:
                raise HTTPException(status_code=404, detail="Событие не найдено")
            cur.execute(
                "SELECT photo_id, filename, file_path FROM photos WHERE event_id = %s ORDER BY photo_id",
                (event_id,)
            )
            photos = cur.fetchall()

    if not photos:
        raise HTTPException(status_code=404, detail="Нет фотографий для скачивания")

    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".zip")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zf:
        for photo in photos:
            path = resolve_photo_file_path(photo["file_path"], photo["photo_id"])
            if path:
                zf.write(path, photo["filename"])
    tmp.close()

    event_name = event["name"].replace("/", "_").replace("\\", "_")

    def iterfile():
        with open(tmp.name, "rb") as f:
            while chunk := f.read(65536):
                yield chunk
        os.unlink(tmp.name)

    return StreamingResponse(
        iterfile(),
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(event_name)}.zip"}
    )


# ── Поиск ─────────────────────────────────────────────────────────────────────

@app.get("/api/search")
async def search(q: str = "", type: str = "all", current_user: dict = Depends(require_user)):
    if not q.strip():
        return []

    person_clause, person_params = _person_search_clause(q)

    with get_connection() as conn:
        with conn.cursor() as cur:
            if type == "person":
                cur.execute(
                    f"""
                    SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                           p.tags, p.faces, e.name as event_name, fe.person_name
                    FROM photos p
                    LEFT JOIN face_encodings fe ON fe.photo_id = p.photo_id
                        AND fe.person_name IS NOT NULL
                    LEFT JOIN events e ON e.event_id = p.event_id
                    WHERE {person_clause}
                      AND p.file_path NOT LIKE '%%training%%'
                    ORDER BY p.photo_id DESC
                    """,
                    person_params,
                )

            elif type == "tag":
                cur.execute("""
                    SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                           p.tags, p.faces, e.name as event_name, fe.person_name
                    FROM photos p
                    LEFT JOIN events e ON e.event_id = p.event_id
                    LEFT JOIN face_encodings fe ON fe.photo_id = p.photo_id
                    LEFT JOIN person_tags pt ON pt.person_name = fe.person_name
                    WHERE (p.tags ILIKE %s OR pt.tag ILIKE %s)
                      AND p.file_path NOT LIKE '%%training%%'
                    ORDER BY p.photo_id DESC
                """, (f"%{q}%", f"%{q}%"))

            elif type == "object":
                cur.execute("""
                    SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                           p.tags, p.faces, e.name as event_name, NULL as person_name
                    FROM photos p
                    JOIN photo_objects po ON po.photo_id = p.photo_id
                    JOIN object_categories oc ON oc.category_id = po.category_id
                    LEFT JOIN events e ON e.event_id = p.event_id
                    WHERE oc.name ILIKE %s
                      AND p.file_path NOT LIKE '%%training%%'
                    ORDER BY p.photo_id DESC
                """, (f"%{q}%",))

            elif type == "event":
                cur.execute("""
                    SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                           p.tags, p.faces, e.name as event_name, NULL as person_name
                    FROM photos p
                    JOIN events e ON e.event_id = p.event_id
                    WHERE e.name ILIKE %s
                      AND p.file_path NOT LIKE '%%training%%'
                    ORDER BY p.photo_id DESC
                """, (f"%{q}%",))

            elif type == "date":
                month_map = {
                    "январ": "01", "феврал": "02", "март": "03", "апрел": "04",
                    "май": "05", "мая": "05", "июн": "06", "июл": "07",
                    "август": "08", "сентябр": "09", "октябр": "10",
                    "ноябр": "11", "декабр": "12"
                }
                q_lower = q.strip().lower()
                month_num = None
                year_num = None
                for key, val in month_map.items():
                    if key in q_lower:
                        month_num = val
                        break
                year_match = re.search(r'\b(20\d{2})\b', q_lower)
                if year_match:
                    year_num = year_match.group(1)

                if month_num and year_num:
                    cur.execute("""
                        SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                               p.tags, p.faces, e.name as event_name, NULL as person_name
                        FROM photos p
                        JOIN events e ON e.event_id = p.event_id
                        WHERE e.date::text LIKE %s
                          AND p.file_path NOT LIKE '%%training%%'
                        ORDER BY p.photo_id DESC
                    """, (f"{year_num}-{month_num}-%",))
                elif month_num:
                    cur.execute("""
                        SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                               p.tags, p.faces, e.name as event_name, NULL as person_name
                        FROM photos p
                        JOIN events e ON e.event_id = p.event_id
                        WHERE EXTRACT(MONTH FROM e.date) = %s
                          AND p.file_path NOT LIKE '%%training%%'
                        ORDER BY p.photo_id DESC
                    """, (int(month_num),))
                else:
                    cur.execute("""
                        SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                               p.tags, p.faces, e.name as event_name, NULL as person_name
                        FROM photos p
                        JOIN events e ON e.event_id = p.event_id
                        WHERE e.date IS NOT NULL
                          AND p.file_path NOT LIKE '%%training%%'
                          AND (
                            TO_CHAR(e.date, 'DD.MM.YYYY') ILIKE %s OR
                            TO_CHAR(e.date, 'DD.MM.YY') ILIKE %s OR
                            TO_CHAR(e.date, 'DD.MM') ILIKE %s OR
                            TO_CHAR(e.date, 'MM.YYYY') ILIKE %s OR
                            TO_CHAR(e.date, 'YYYY') ILIKE %s OR
                            e.name ILIKE %s
                          )
                        ORDER BY p.photo_id DESC
                    """, (f"%{q}%",) * 6)

            else:
                # ── Умный многокритериальный поиск ──────────────────────────
                # Разбиваем запрос на токены и определяем тип каждого
                MONTH_MAP = {
                    "январ": "01", "феврал": "02", "март": "03", "апрел": "04",
                    "май": "05", "мая": "05", "июн": "06", "июл": "07",
                    "август": "08", "сентябр": "09", "октябр": "10",
                    "ноябр": "11", "декабр": "12"
                }
                SEASON_MAP = {
                    "зим": ["12", "01", "02"],
                    "весн": ["03", "04", "05"],
                    "лет": ["06", "07", "08"],
                    "осен": ["09", "10", "11"],
                }

                tokens = q.strip().split()
                years = [t for t in tokens if re.match(r'^20\d{2}$', t)]
                months = []
                for t in tokens:
                    t_low = t.lower()
                    # Сначала проверяем сезон
                    season_found = False
                    for key, vals in SEASON_MAP.items():
                        if key in t_low:
                            months.extend(vals)
                            season_found = True
                            break
                        if not season_found:
                            for key, val in MONTH_MAP.items():
                                if key in t_low:
                                    months.append(val)
                                    break

                # Получаем реестр известных людей для определения имён в запросе
                registry = get_person_name_registry()
                registry_lower = [r.lower() for r in registry]

                # Ищем имена людей в запросе (по частичному совпадению с реестром)
                person_tokens = []
                other_tokens = []
                for t in tokens:
                    if re.match(r'^20\d{2}$', t):
                        continue  # год — уже обработан
                    t_low = t.lower()
                    is_month = any(key in t_low for key in MONTH_MAP) or any(key in t_low for key in SEASON_MAP)
                    if is_month:
                        continue  # месяц — уже обработан
                    # Проверяем совпадение с реестром людей
                    is_person = any(t_low in r.lower() for r in registry)
                    if is_person:
                        person_tokens.append(t)
                    else:
                        other_tokens.append(t)

                # Строим условия WHERE
                conditions = []
                params = []

                # Условие по году
                if years:
                    year_conds = " OR ".join(["TO_CHAR(e.date, 'YYYY') = %s"] * len(years))
                    conditions.append(f"({year_conds})")
                    params.extend(years)

                # Условие по месяцу
                if months:
                    month_conds = " OR ".join(["EXTRACT(MONTH FROM e.date) = %s"] * len(months))
                    conditions.append(f"({month_conds})")
                    params.extend([int(m) for m in months])

                # Условие по людям
                if person_tokens:
                    person_conds = []
                    for pt_token in person_tokens:
                        patt = f"%{pt_token}%"
                        person_conds.append("""(
                            EXISTS (SELECT 1 FROM face_encodings fe2
                                    WHERE fe2.photo_id = p.photo_id
                                      AND fe2.person_name IS NOT NULL
                                      AND fe2.person_name ILIKE %s)
                            OR p.faces::text ILIKE %s
                        )""")
                        params.extend([patt, patt])
                    conditions.append("(" + " AND ".join(person_conds) + ")")

                # Условие по остальным токенам (теги, объекты, название события)
                if other_tokens:
                    other_conds = []
                    for ot in other_tokens:
                        patt = f"%{ot}%"
                        other_conds.append("""(
                            p.tags ILIKE %s OR e.name ILIKE %s
                            OR EXISTS (SELECT 1 FROM photo_objects po2
                                       JOIN object_categories oc2 ON oc2.category_id = po2.category_id
                                       WHERE po2.photo_id = p.photo_id AND oc2.name ILIKE %s)
                            OR EXISTS (SELECT 1 FROM person_tags pt2
                                       JOIN face_encodings fe3 ON fe3.person_name = pt2.person_name
                                       WHERE fe3.photo_id = p.photo_id AND pt2.tag ILIKE %s)
                        )""")
                        params.extend([patt, patt, patt, patt])
                    conditions.append("(" + " AND ".join(other_conds) + ")")

                # Если ничего не распознано — обычный поиск по всему
                if not conditions:
                    pattern = f"%{q}%"
                    conditions.append("""(
                        p.tags ILIKE %s OR e.name ILIKE %s
                        OR p.faces::text ILIKE %s
                    )""")
                    params.extend([pattern, pattern, pattern])

                where_clause = " AND ".join(conditions)

                cur.execute(
                    f"""
                    SELECT DISTINCT p.photo_id, p.filename, p.file_path,
                           p.tags, p.faces, e.name as event_name, fe.person_name
                    FROM photos p
                    LEFT JOIN events e ON e.event_id = p.event_id
                    LEFT JOIN face_encodings fe ON fe.photo_id = p.photo_id
                    WHERE p.file_path NOT LIKE '%%training%%'
                      AND {where_clause}
                    ORDER BY p.photo_id DESC
                    """,
                    params,
                )

            rows = cur.fetchall()
    return format_results(rows)


# ── Фотографии ────────────────────────────────────────────────────────────────

@app.get("/api/photo/{photo_id}/image")
async def get_image(photo_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT file_path FROM photos WHERE photo_id = %s", (photo_id,))
            row = cur.fetchone()
    path = resolve_photo_file_path(row["file_path"], photo_id) if row else None
    if not path:
        raise HTTPException(status_code=404, detail="Файл не найден")
    return FileResponse(path=path)

@app.get("/api/photo/{photo_id}/download")
async def download(photo_id: int, current_user: dict = Depends(require_user)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT file_path, filename FROM photos WHERE photo_id = %s", (photo_id,))
            row = cur.fetchone()
    path = resolve_photo_file_path(row["file_path"], photo_id) if row else None
    if not path:
        raise HTTPException(status_code=404, detail="Файл не найден")
    return FileResponse(path=path, filename=row["filename"],
                        media_type="application/octet-stream")


# ── Разметка лиц ─────────────────────────────────────────────────────────────

@app.get("/api/admin/photo/{photo_id}")
async def admin_get_photo(photo_id: int, current_user: dict = Depends(require_editor)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT p.photo_id, p.filename, e.name as event_name, e.event_id
                FROM photos p LEFT JOIN events e ON e.event_id = p.event_id
                WHERE p.photo_id = %s
            """, (photo_id,))
            photo = cur.fetchone()
            cur.execute("""
                SELECT face_encoding_id, person_name, face_location
                FROM face_encodings WHERE photo_id = %s ORDER BY face_encoding_id
            """, (photo_id,))
            faces = cur.fetchall()
            cur.execute(
                "SELECT DISTINCT person_name FROM face_encodings WHERE person_name IS NOT NULL ORDER BY person_name"
            )
            known_people = [r["person_name"] for r in cur.fetchall()]

    if not photo:
        raise HTTPException(status_code=404, detail="Фото не найдено")

    faces_data = []
    for face in faces:
        loc = json.loads(face["face_location"]) if isinstance(face["face_location"], str) else face["face_location"]
        faces_data.append({
            "id":          face["face_encoding_id"],
            "person_name": face["person_name"] or "",
            "top":         loc.get("top", 0),
            "right":       loc.get("right", 0),
            "bottom":      loc.get("bottom", 0),
            "left":        loc.get("left", 0),
        })
    return {"photo": dict(photo), "faces": faces_data, "known_people": known_people}

@app.post("/api/admin/label-face")
async def label_face(data: dict, current_user: dict = Depends(require_editor)):
    face_encoding_id = data["face_encoding_id"]
    person_name      = data.get("person_name", "").strip() or None
    photo_id         = data["photo_id"]

    if person_name:
        person_name = canonicalize_person_name(person_name)

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE face_encodings SET person_name = %s WHERE face_encoding_id = %s",
                (person_name, face_encoding_id)
            )
            if person_name:
                cur.execute(
                    "SELECT encoding, face_location FROM face_encodings WHERE face_encoding_id = %s",
                    (face_encoding_id,)
                )
                row = cur.fetchone()
                if row:
                    cur.execute("""
                        INSERT INTO face_encodings (photo_id, encoding, face_location, person_name)
                        VALUES (%s, %s, %s, %s)
                    """, (310, row["encoding"], row["face_location"], person_name))
            cur.execute(
                "SELECT person_name, face_location FROM face_encodings WHERE photo_id = %s",
                (photo_id,)
            )
            rows = cur.fetchall()
            faces_json = []
            for r in rows:
                loc = json.loads(r["face_location"]) if isinstance(r["face_location"], str) else r["face_location"]
                faces_json.append({
                    "person_name":   r["person_name"],
                    "face_location": loc,
                    "confidence":    1.0 if r["person_name"] else 0.0,
                })
            cur.execute(
                "UPDATE photos SET faces = %s WHERE photo_id = %s",
                (json.dumps(faces_json, ensure_ascii=False), photo_id)
            )
        conn.commit()
    return {"ok": True}

@app.post("/api/admin/add-face-manually")
async def add_face_manually(data: dict, current_user: dict = Depends(require_editor)):
    photo_id    = data["photo_id"]
    person_name = data.get("person_name", "").strip()
    box         = data.get("box")

    if not person_name:
        raise HTTPException(status_code=400, detail="Имя не указано")

    person_name = canonicalize_person_name(person_name)

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT file_path FROM photos WHERE photo_id = %s", (photo_id,))
            row = cur.fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Фото не найдено")

    file_path = resolve_photo_file_path(row["file_path"], photo_id)
    if not file_path:
        raise HTTPException(status_code=404, detail="Файл не найден на диске")

    import face_recognition
    import json as json_module

    face_location_dict = box or {"top": 0, "right": 0, "bottom": 0, "left": 0}
    encoding_to_save   = [0.0] * 128
    found_face         = False

    if box:
        try:
            image = face_recognition.load_image_file(file_path)
            loc = (box["top"], box["right"], box["bottom"], box["left"])
            encodings = face_recognition.face_encodings(image, [loc])
            if encodings:
                encoding_to_save = encodings[0].tolist()
                found_face = True
        except Exception:
            pass

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO face_encodings (photo_id, encoding, face_location, person_name)
                VALUES (%s, %s, %s, %s)
            """, (photo_id, json_module.dumps(encoding_to_save), json_module.dumps(face_location_dict), person_name))

            if found_face:
                cur.execute("""
                    INSERT INTO face_encodings (photo_id, encoding, face_location, person_name)
                    VALUES (%s, %s, %s, %s)
                """, (310, json_module.dumps(encoding_to_save), json_module.dumps(face_location_dict), person_name))

            cur.execute(
                "SELECT person_name, face_location FROM face_encodings WHERE photo_id = %s",
                (photo_id,)
            )
            rows = cur.fetchall()
            faces_json = []
            for r in rows:
                loc = json_module.loads(r["face_location"]) if isinstance(r["face_location"], str) else r["face_location"]
                faces_json.append({
                    "person_name":   r["person_name"],
                    "face_location": loc,
                    "confidence":    1.0 if r["person_name"] else 0.0,
                })
            cur.execute(
                "UPDATE photos SET faces = %s WHERE photo_id = %s",
                (json_module.dumps(faces_json, ensure_ascii=False), photo_id)
            )
        conn.commit()

    msg = f"{person_name} добавлен" + (" и вектор лица сохранён" if found_face else "")
    return {"ok": True, "found_face": found_face, "message": msg}


# ── Пользователи ─────────────────────────────────────────────────────────────

@app.get("/api/admin/users")
async def get_users(current_user: dict = Depends(require_admin)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT user_id, username, email, role, is_active, first_name, last_name FROM users ORDER BY user_id")
            return cur.fetchall()

@app.post("/api/admin/users")
async def create_user(data: UserCreate, current_user: dict = Depends(require_admin)):
    if data.role not in ("admin", "editor", "user"):
        raise HTTPException(status_code=400, detail="Неверная роль")
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO users (username, email, hashed_password, role, is_active, first_name, last_name) VALUES (%s, %s, %s, %s, true, %s, %s) RETURNING user_id",
                (data.username, data.email, hash_password(data.password), data.role,
                 getattr(data, 'first_name', None), getattr(data, 'last_name', None))
            )
            user_id = cur.fetchone()["user_id"]
        conn.commit()
    return {"user_id": user_id, "ok": True}

@app.put("/api/admin/users/{user_id}")
async def update_user(user_id: int, data: dict, current_user: dict = Depends(require_admin)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            for field in ["role", "is_active", "first_name", "last_name", "username", "email"]:
                if field in data:
                    cur.execute(f"UPDATE users SET {field} = %s WHERE user_id = %s", (data[field], user_id))
            if "password" in data and data["password"]:
                cur.execute("UPDATE users SET hashed_password = %s WHERE user_id = %s",
                            (hash_password(data["password"]), user_id))
        conn.commit()
    return {"ok": True}

@app.delete("/api/admin/users/{user_id}")
async def delete_user(user_id: int, current_user: dict = Depends(require_admin)):
    if user_id == current_user["user_id"]:
        raise HTTPException(status_code=400, detail="Нельзя удалить себя")
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM users WHERE user_id = %s", (user_id,))
        conn.commit()
    return {"ok": True}


# ── Теги людей ────────────────────────────────────────────────────────────────

@app.get("/api/admin/person-tags")
async def get_person_tags(current_user: dict = Depends(require_admin)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM person_tags ORDER BY person_name, tag")
            return cur.fetchall()

@app.post("/api/admin/person-tags")
async def add_person_tag(data: dict, current_user: dict = Depends(require_admin)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO person_tags (person_name, tag) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                (data["person_name"], data["tag"])
            )
        conn.commit()
    return {"ok": True}

@app.delete("/api/admin/person-tags")
async def delete_person_tag(data: dict, current_user: dict = Depends(require_admin)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM person_tags WHERE person_name = %s AND tag = %s",
                (data["person_name"], data["tag"])
            )
        conn.commit()
    return {"ok": True}

@app.get("/api/admin/known-people")
async def known_people(current_user: dict = Depends(require_editor)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT DISTINCT person_name FROM face_encodings WHERE person_name IS NOT NULL ORDER BY person_name"
            )
            return [r["person_name"] for r in cur.fetchall()]


# ── Загрузка папки ────────────────────────────────────────────────────────────

@app.post("/api/upload-folder")
async def upload_folder(
    folder_name: str = Form(...),
    files: list[UploadFile] = File(...),
    current_user: dict = Depends(require_editor)
):
    if not folder_name.strip():
        raise HTTPException(status_code=400, detail="Название папки не указано")
    inbox_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "inbox")
    dest = os.path.join(inbox_dir, folder_name.strip())
    os.makedirs(dest, exist_ok=True)
    for file in files:
        file_dest = os.path.join(dest, file.filename.split("/")[-1])
        async with aiofiles.open(file_dest, "wb") as f:
            content = await file.read()
            await f.write(content)
    return {"ok": True, "message": f"Папка '{folder_name}' ({len(files)} фото) отправлена на обработку"}


# ── Статус обработки ──────────────────────────────────────────────────────────

@app.get("/api/processing-status")
async def processing_status(current_user: dict = Depends(require_editor)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) as total FROM photos WHERE file_path NOT LIKE '%training%'")
            total = cur.fetchone()["total"]
            cur.execute("SELECT COUNT(*) as pending FROM photos WHERE faces IS NULL AND file_path NOT LIKE '%training%'")
            pending = cur.fetchone()["pending"]
    processed = total - pending
    percent = round(processed / total * 100) if total > 0 else 100
    return {
        "total":         total,
        "pending":       pending,
        "processed":     processed,
        "percent":       percent,
        "is_processing": pending > 0,
    }


# ── Регистрация человека ──────────────────────────────────────────────────────

@app.post("/api/admin/register-person")
async def register_person(
    person_name: str = Form(...),
    position: str    = Form(""),
    photo_id_ref: int = Form(...),
    files: list[UploadFile] = File(...),
    current_user: dict = Depends(require_admin)
):
    import face_recognition
    import json as json_module
    import tempfile as tempfile_module

    if not person_name.strip():
        raise HTTPException(status_code=400, detail="Имя не указано")

    TRAINING_FACES_DIR = "/home/ubuntu/ai_processor/training_faces"
    os.makedirs(TRAINING_FACES_DIR, exist_ok=True)

    registered    = 0
    errors        = []
    portrait_path = None

    for file in files:
        try:
            content = await file.read()
            with tempfile_module.NamedTemporaryFile(suffix=".jpg", delete=False) as tmp:
                tmp.write(content)
                tmp_path = tmp.name

            image          = face_recognition.load_image_file(tmp_path)
            face_locations = face_recognition.face_locations(image, model="hog")
            if not face_locations:
                face_locations = face_recognition.face_locations(image, model="cnn")

            if not face_locations:
                os.unlink(tmp_path)
                errors.append(f"{file.filename}: лицо не найдено")
                continue

            face_encodings = face_recognition.face_encodings(image, face_locations)
            if not face_encodings:
                os.unlink(tmp_path)
                errors.append(f"{file.filename}: не удалось извлечь вектор")
                continue

            safe_name = file.filename.replace("/", "_").replace("\\", "_")
            save_path = os.path.join(TRAINING_FACES_DIR, safe_name)
            with open(save_path, "wb") as f:
                f.write(content)

            if portrait_path is None:
                portrait_path = save_path

            os.unlink(tmp_path)

            top, right, bottom, left = face_locations[0]
            face_location_dict = {"top": top, "right": right, "bottom": bottom, "left": left}

            with get_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("""
                        INSERT INTO face_encodings (photo_id, encoding, face_location, person_name)
                        VALUES (%s, %s, %s, %s)
                    """, (photo_id_ref,
                          json_module.dumps(face_encodings[0].tolist()),
                          json_module.dumps(face_location_dict),
                          person_name.strip()))
                conn.commit()
            registered += 1

        except Exception as e:
            errors.append(f"{file.filename}: {str(e)}")

    if registered > 0:
        tags = [t.strip() for t in position.strip().split(",") if t.strip()]
        with get_connection() as conn:
            with conn.cursor() as cur:
                for tag in tags:
                    cur.execute(
                        "INSERT INTO person_tags (person_name, tag) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                        (person_name.strip(), tag)
                    )
                if portrait_path:
                    cur.execute("""
                        UPDATE person_tags SET portrait_path = %s
                        WHERE person_name = %s AND (portrait_path IS NULL OR portrait_path = '')
                    """, (portrait_path, person_name.strip()))
            conn.commit()

    return {
        "ok": registered > 0,
        "registered": registered,
        "errors": errors,
        "message": f"Зарегистрировано {registered} фото для «{person_name}»"
    }

@app.post("/api/admin/rescan")
async def rescan(current_user: dict = Depends(require_admin)):
    import threading
    def run_rescan():
        from face_recognizer import rescan_all_photos
        rescan_all_photos()
    threading.Thread(target=run_rescan, daemon=True).start()
    return {"ok": True, "message": "Пересканирование запущено"}

@app.get("/api/people")
async def get_people(current_user: dict = Depends(require_user)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT DISTINCT fe.person_name,
                       MIN(fe.photo_id) as photo_id,
                       MAX(pt.portrait_path) as portrait_path
                FROM face_encodings fe
                LEFT JOIN person_tags pt ON pt.person_name = fe.person_name
                WHERE fe.person_name IS NOT NULL
                  AND fe.photo_id != 310
                  AND fe.photo_id NOT IN (
                      SELECT photo_id FROM photos WHERE filename LIKE 'training%'
                  )
                GROUP BY fe.person_name
                ORDER BY fe.person_name
            """)
            people = cur.fetchall()

            result = []
            for p in people:
                cur.execute("SELECT tag FROM person_tags WHERE person_name = %s ORDER BY tag", (p["person_name"],))
                tags = [r["tag"] for r in cur.fetchall()]
                if p["portrait_path"]:
                    img_url = f"/portraits/{p['portrait_path'].split('/')[-1]}"
                else:
                    img_url = f"/api/photo/{p['photo_id']}/image"
                result.append({
                    "person_name": p["person_name"],
                    "photo_id":    p["photo_id"],
                    "img_url":     img_url,
                    "tags":        tags,
                })
    return result


from pydantic import BaseModel as PydanticBase
from typing import List

class TagsUpdateRequest(PydanticBase):
    tags: List[str]

@app.patch("/api/photos/{photo_id}/tags")
async def update_photo_tags(photo_id: int, body: TagsUpdateRequest, current_user: dict = Depends(require_editor)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT photo_id FROM photos WHERE photo_id = %s", (photo_id,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Фотография не найдена")
            cur.execute("UPDATE photos SET tags = %s WHERE photo_id = %s",
                        (json.dumps(body.tags, ensure_ascii=False), photo_id))
        conn.commit()
    return {"success": True, "tags": body.tags}

@app.get("/api/photos/{photo_id}/tags")
async def get_photo_tags(photo_id: int, current_user: dict = Depends(get_current_user)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT tags FROM photos WHERE photo_id = %s", (photo_id,))
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Фотография не найдена")
            tags = json.loads(row["tags"]) if row["tags"] else []
    return {"tags": tags}


# ── Удаление фотографии ───────────────────────────────────────────────────────

@app.delete("/api/photos/{photo_id}")
async def delete_photo(photo_id: int, current_user: dict = Depends(require_editor)):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT p.photo_id, p.file_path, p.thumbnail_path, p.uploaded_by
                FROM photos p WHERE p.photo_id = %s
            """, (photo_id,))
            photo = cur.fetchone()

            if not photo:
                raise HTTPException(status_code=404, detail="Фото не найдено")

            if current_user["role"] != "admin" and photo["uploaded_by"] != current_user["user_id"]:
                raise HTTPException(status_code=403, detail="Нет прав для удаления")

            disk_path = resolve_photo_file_path(photo["file_path"], photo_id)
            if disk_path:
                os.remove(disk_path)
            if photo["thumbnail_path"] and os.path.exists(photo["thumbnail_path"]):
                os.remove(photo["thumbnail_path"])

            cur.execute("DELETE FROM face_encodings WHERE photo_id = %s", (photo_id,))
            cur.execute("DELETE FROM photos WHERE photo_id = %s", (photo_id,))
        conn.commit()

    return {"ok": True, "deleted_photo_id": photo_id}


# ── Совместимость ─────────────────────────────────────────────────────────────

@app.get("/photo/{photo_id}/image")
async def get_image_legacy(photo_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT file_path FROM photos WHERE photo_id = %s", (photo_id,))
            row = cur.fetchone()
    path = resolve_photo_file_path(row["file_path"], photo_id) if row else None
    if not path:
        return JSONResponse({"error": "Файл не найден"}, status_code=404)
    return FileResponse(path=path)

@app.get("/download/{photo_id}")
async def download_legacy(photo_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT file_path, filename FROM photos WHERE photo_id = %s", (photo_id,))
            row = cur.fetchone()
    path = resolve_photo_file_path(row["file_path"], photo_id) if row else None
    if not path:
        return JSONResponse({"error": "Файл не найден"}, status_code=404)
    return FileResponse(path=path, filename=row["filename"],
                        media_type="application/octet-stream")


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)