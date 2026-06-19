# auto_learner.py
# Автоматическое обучение без участия пользователя
#
# Решает главную проблему: система сама учится узнавать людей
# на новых фотографиях, не требуя ручной регистрации каждый раз.
#
# Принцип работы:
#   1. Обрабатывает новое фото → находит лица
#   2. Неизвестные лица сравнивает с уже накопленными неизвестными
#   3. Если одно лицо встретилось 3+ раза → создаёт кандидата "Неизвестный_1"
#   4. Редактор/администратор может зайти и подтвердить имя одним кликом
#   5. После подтверждения система сразу начинает узнавать человека везде

import json
import numpy as np
import psycopg2
from psycopg2.extras import RealDictCursor
from sklearn.cluster import DBSCAN
from database import get_connection, get_all_known_faces, save_face_encoding
import face_recognition

# ── Настройки ─────────────────────────────────────────────────────────────────

# Порог схожести лиц для кластеризации (меньше = строже)
CLUSTER_DISTANCE    = 0.45

# Сколько раз лицо должно встретиться чтобы создать кандидата
MIN_APPEARANCES     = 3

# Порог для автоматического слияния (если уверенность > этого — можно без подтверждения)
AUTO_MERGE_THRESHOLD = 0.92


# ── Работа с неизвестными лицами ─────────────────────────────────────────────

def save_unknown_face(photo_id: int, encoding: list, face_location: dict):
    """
    Сохраняет неизвестное лицо во временную таблицу unknown_faces.
    Таблица создаётся автоматически при первом вызове.
    """
    _ensure_unknown_faces_table()
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO unknown_faces (photo_id, encoding, face_location)
                VALUES (%s, %s, %s)
                """,
                (photo_id,
                 json.dumps(encoding),
                 json.dumps(face_location))
            )
        conn.commit()


def cluster_unknown_faces() -> list[dict]:
    """
    Группирует накопленные неизвестные лица по схожести (DBSCAN).

    Возвращает список кандидатов — групп похожих лиц:
    [
        {
            "candidate_id":  "Неизвестный_1",
            "appearances":   12,             # сколько раз встретился
            "photo_ids":     [3, 7, 15, ...],# на каких фото
            "encoding":      [...],          # усреднённый вектор лица
        },
        ...
    ]
    """
    _ensure_unknown_faces_table()
    rows = _load_unknown_faces()

    if len(rows) < MIN_APPEARANCES:
        print(f"  Недостаточно данных для кластеризации ({len(rows)} лиц, нужно мин. {MIN_APPEARANCES})")
        return []

    encodings = np.array([r["encoding"] for r in rows])

    # DBSCAN: группирует лица без заданного числа кластеров
    # eps = порог расстояния, min_samples = мин. появлений для кластера
    clustering = DBSCAN(eps=CLUSTER_DISTANCE, min_samples=MIN_APPEARANCES, metric="euclidean")
    labels     = clustering.fit_predict(encodings)

    candidates = []
    unique_labels = set(labels)
    unique_labels.discard(-1)  # -1 = шум (единичные лица, не попавшие в кластер)

    for i, label in enumerate(sorted(unique_labels)):
        mask      = labels == label
        group     = [rows[j] for j in range(len(rows)) if mask[j]]
        photo_ids = list({r["photo_id"] for r in group})

        # Усредняем векторы лиц для более точного представления
        mean_encoding = np.mean([r["encoding"] for r in group], axis=0).tolist()

        candidates.append({
            "candidate_id": f"Неизвестный_{i + 1}",
            "appearances":  len(group),
            "photo_ids":    photo_ids,
            "encoding":     mean_encoding,
            "row_ids":      [r["id"] for r in group],
        })

    print(f"  Кластеризация завершена: найдено {len(candidates)} уникальных людей")
    return candidates


def confirm_candidate(candidate_encoding: list, person_name: str, photo_ids: list[int]):
    """
    Подтверждает кандидата — присваивает имя и переносит в основную базу лиц.

    Вызывается когда редактор/администратор подтвердил имя через интерфейс.
    После этого система начинает автоматически узнавать человека на новых фото.
    """
    # Сохраняем в face_encodings с именем
    # Используем первое фото из списка как "эталонное"
    if not photo_ids:
        return False

    save_face_encoding(
        photo_id=photo_ids[0],
        encoding=candidate_encoding,
        face_location={"confirmed": True},
        person_name=person_name
    )
    print(f"  ✓ Подтверждён: {person_name} (появлений: {len(photo_ids)} фото)")
    return True


def auto_recognize_on_new_photo(photo_id: int, image_path: str) -> list[dict]:
    """
    Полный цикл автоматического распознавания для нового фото:

    1. Находит все лица на фото
    2. Известные — сразу идентифицирует (из face_encodings с именем)
    3. Неизвестные — сохраняет в unknown_faces для накопления
    4. Запускает кластеризацию — вдруг это лицо уже встречалось раньше
    5. Если кластер достиг порога MIN_APPEARANCES — создаёт кандидата

    Возвращает результаты распознавания + список новых кандидатов.
    """
    from face_recognizer import detect_and_recognize_faces

    # Шаг 1-2: стандартное распознавание (известные лица)
    face_results = detect_and_recognize_faces(image_path, photo_id)

    # Шаг 3: неизвестные лица сохраняем отдельно для обучения
    image    = face_recognition.load_image_file(image_path)
    locations = face_recognition.face_locations(image, model="cnn")
    encodings = face_recognition.face_encodings(image, locations)

    new_unknown_count = 0
    for encoding, location in zip(encodings, locations):
        # Проверяем — не является ли уже известным
        known_encodings, known_names = _get_known_encodings()
        is_known = False

        if known_encodings:
            distances = face_recognition.face_distance(known_encodings, encoding)
            if min(distances) <= 0.6:
                is_known = True

        if not is_known:
            top, right, bottom, left = location
            save_unknown_face(
                photo_id=photo_id,
                encoding=encoding.tolist(),
                face_location={"top": top, "right": right, "bottom": bottom, "left": left}
            )
            new_unknown_count += 1

    if new_unknown_count > 0:
        print(f"  Добавлено в базу обучения: {new_unknown_count} неизвестных лиц")

    # Шаг 4: пробуем кластеризовать накопленные данные
    candidates = cluster_unknown_faces()

    # Шаг 5: высокоуверенные кандидаты помечаются для проверки администратором
    if candidates:
        _save_candidates_for_review(candidates)

    return {
        "recognized":  face_results,
        "candidates":  candidates,
    }


def get_candidates_for_review() -> list[dict]:
    """
    Возвращает список кандидатов ожидающих подтверждения имени.
    Вызывается из FastAPI для отображения в интерфейсе администратора.
    """
    _ensure_candidates_table()
    with get_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT candidate_id, appearances, photo_ids, encoding, created_at
                FROM face_candidates
                WHERE confirmed = FALSE
                ORDER BY appearances DESC
                """
            )
            rows = cur.fetchall()

    result = []
    for row in rows:
        result.append({
            "candidate_id": row["candidate_id"],
            "appearances":  row["appearances"],
            "photo_ids":    json.loads(row["photo_ids"]),
            "encoding":     json.loads(row["encoding"]),
            "created_at":   str(row["created_at"]),
        })
    return result


# ── Вспомогательные функции ───────────────────────────────────────────────────

def _get_known_encodings():
    """Загружает кодировки известных лиц для сравнения."""
    rows = get_all_known_faces()
    if not rows:
        return [], []
    encodings = [np.array(r["encoding"]) for r in rows]
    names     = [r["person_name"] for r in rows]
    return encodings, names


def _load_unknown_faces() -> list[dict]:
    """Загружает все неизвестные лица из временной таблицы."""
    with get_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT id, photo_id, encoding, face_location FROM unknown_faces")
            rows = cur.fetchall()
    return [
        {
            "id":           row["id"],
            "photo_id":     row["photo_id"],
            "encoding":     json.loads(row["encoding"]),
            "face_location": json.loads(row["face_location"]),
        }
        for row in rows
    ]


def _save_candidates_for_review(candidates: list[dict]):
    """Сохраняет кандидатов в таблицу face_candidates для подтверждения."""
    _ensure_candidates_table()
    with get_connection() as conn:
        with conn.cursor() as cur:
            for c in candidates:
                # Обновляем если уже есть, иначе создаём
                cur.execute(
                    """
                    INSERT INTO face_candidates (candidate_id, appearances, photo_ids, encoding)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (candidate_id) DO UPDATE
                    SET appearances = EXCLUDED.appearances,
                        photo_ids   = EXCLUDED.photo_ids,
                        encoding    = EXCLUDED.encoding
                    """,
                    (c["candidate_id"],
                     c["appearances"],
                     json.dumps(c["photo_ids"]),
                     json.dumps(c["encoding"]))
                )
        conn.commit()


def _ensure_unknown_faces_table():
    """Создаёт таблицу unknown_faces если её нет."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS unknown_faces (
                    id           SERIAL    PRIMARY KEY,
                    photo_id     INTEGER   REFERENCES photos(photo_id) ON DELETE CASCADE,
                    encoding     TEXT      NOT NULL,
                    face_location TEXT,
                    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        conn.commit()


def _ensure_candidates_table():
    """Создаёт таблицу face_candidates если её нет."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS face_candidates (
                    candidate_id VARCHAR(50) PRIMARY KEY,
                    appearances  INTEGER     NOT NULL,
                    photo_ids    TEXT        NOT NULL,
                    encoding     TEXT        NOT NULL,
                    confirmed    BOOLEAN     NOT NULL DEFAULT FALSE,
                    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        conn.commit()
