# face_recognizer.py
# Распознавание лиц на основе Dlib HOG + CNN
# Алгоритм выбран в 1 семестре: "Dlib с методом HOG как основной алгоритм"

import face_recognition
import numpy as np
from database import get_all_known_faces, save_face_encoding, canonicalize_person_name

# Порог схожести
FACE_MATCH_TOLERANCE = 0.45

# Минимальный размер лица в пикселях (фильтрация ложных срабатываний)
MIN_FACE_SIZE = 60


def load_known_faces() -> tuple[list, list]:
    """
    Загружает из базы данных все известные лица.
    Возвращает (список кодировок, список имён).
    """
    rows = get_all_known_faces()
    if not rows:
        return [], []

    encodings = [np.array(row["encoding"]) for row in rows]
    names     = [row["person_name"] for row in rows]
    return encodings, names


def detect_and_recognize_faces(image_path: str, photo_id: int, scale_factor: float = 1.0) -> list[dict]:
    """
    Основная функция: обнаруживает все лица на фото,
    сравнивает с известными людьми из БД и сохраняет результат.
    scale_factor — коэффициент масштабирования для пересчёта координат
    в оригинальный размер изображения.
    """
    image = face_recognition.load_image_file(image_path)

    # HOG — быстрый, пробуем первым
    face_locations = face_recognition.face_locations(image, model="hog")
    # Если HOG не нашёл — пробуем CNN (точнее, находит профили)
    if not face_locations:
        face_locations = face_recognition.face_locations(image, model="cnn")
    # Фильтруем слишком маленькие лица (ложные срабатывания)
    face_locations = [
        loc for loc in face_locations
        if (loc[2] - loc[0]) >= MIN_FACE_SIZE and (loc[1] - loc[3]) >= MIN_FACE_SIZE
    ]

    # Вычисляем кодировки из отфильтрованных локаций
    face_encodings = face_recognition.face_encodings(image, face_locations)

    if not face_locations:
        print(f"  Лица не найдены на фото ID={photo_id}")
        return []

    # Загружаем известные лица из БД
    known_encodings, known_names = load_known_faces()

    results = []

    for encoding, location in zip(face_encodings, face_locations):
        top, right, bottom, left = location
        # Пересчитываем координаты в оригинальный размер изображения
        top    = int(top    * scale_factor)
        right  = int(right  * scale_factor)
        bottom = int(bottom * scale_factor)
        left   = int(left   * scale_factor)
        face_location_dict = {"top": top, "right": right, "bottom": bottom, "left": left}

        person_name = None
        confidence  = 0.0

        if known_encodings:
            distances      = face_recognition.face_distance(known_encodings, encoding)
            best_match_idx = int(np.argmin(distances))
            best_distance  = distances[best_match_idx]

            if best_distance <= FACE_MATCH_TOLERANCE:
                person_name = canonicalize_person_name(known_names[best_match_idx])
                confidence  = float(round(1 - best_distance, 3))

        save_face_encoding(
            photo_id=photo_id,
            encoding=encoding.tolist(),
            face_location=face_location_dict,
            person_name=person_name
        )

        results.append({
            "person_name":   person_name,
            "face_location": face_location_dict,
            "confidence":    confidence
        })

    print(f"  Найдено лиц: {len(results)} (распознано: {sum(1 for r in results if r['person_name'])})")
    return results


def register_new_person(image_path: str, person_name: str, photo_id: int) -> bool:
    """
    Регистрирует нового человека в системе:
    находит лицо на фото и сохраняет его кодировку с именем в БД.
    """
    image          = face_recognition.load_image_file(image_path)
    face_locations = face_recognition.face_locations(image, model="hog")
    face_encodings = face_recognition.face_encodings(image, face_locations)

    if not face_encodings:
        print(f"  Ошибка: лицо не найдено на фото для '{person_name}'")
        return False

    if len(face_encodings) > 1:
        print(f"  Предупреждение: найдено {len(face_encodings)} лиц. Используется первое.")

    top, right, bottom, left = face_locations[0]
    save_face_encoding(
        photo_id=photo_id,
        encoding=face_encodings[0].tolist(),
        face_location={"top": top, "right": right, "bottom": bottom, "left": left},
        person_name=person_name
    )

    print(f"  ✓ Зарегистрирован: {person_name}")
    return True


def rescan_all_photos():
    """
    Перепроверяет все уже обработанные фото с актуальным списком лиц из БД.
    Запускается после регистрации нового человека.
    Только распознавание лиц — YOLO не запускается.
    """
    from database import get_all_processed_photos, update_photo_faces, delete_face_encodings_for_photo

    photos = get_all_processed_photos()
    if not photos:
        print("Нет обработанных фото в базе данных.")
        return

    print(f"Найдено фото для повторной проверки: {len(photos)}")
    known_encodings, known_names = load_known_faces()

    if not known_encodings:
        print("Нет зарегистрированных людей в базе данных.")
        return

    updated = 0
    for photo in photos:
        photo_id  = photo["photo_id"]
        file_path = photo["file_path"]

        try:
            image = face_recognition.load_image_file(file_path)

            face_locations = face_recognition.face_locations(image, model="hog")
            if not face_locations:
                face_locations = face_recognition.face_locations(image, model="cnn")
            face_locations = [
                loc for loc in face_locations
                if (loc[2] - loc[0]) >= MIN_FACE_SIZE and (loc[1] - loc[3]) >= MIN_FACE_SIZE
            ]

            face_encodings = face_recognition.face_encodings(image, face_locations)

            if not face_locations:
                continue

            delete_face_encodings_for_photo(photo_id)

            faces_result = []
            for encoding, location in zip(face_encodings, face_locations):
                top, right, bottom, left = location
                face_location_dict = {"top": top, "right": right, "bottom": bottom, "left": left}

                person_name = None
                confidence  = 0.0

                distances      = face_recognition.face_distance(known_encodings, encoding)
                best_match_idx = int(np.argmin(distances))
                best_distance  = distances[best_match_idx]

                if best_distance <= FACE_MATCH_TOLERANCE:
                    person_name = known_names[best_match_idx]
                    confidence  = float(round(1 - best_distance, 3))

                save_face_encoding(
                    photo_id=photo_id,
                    encoding=encoding.tolist(),
                    face_location=face_location_dict,
                    person_name=person_name
                )

                faces_result.append({
                    "person_name":   person_name,
                    "face_location": face_location_dict,
                    "confidence":    confidence
                })

            update_photo_faces(photo_id, faces_result)
            updated += 1
            print(f"  ✓ Фото ID={photo_id}: лиц={len(faces_result)}, распознано={sum(1 for f in faces_result if f['person_name'])}")

        except Exception as e:
            print(f"  ✗ Ошибка на фото ID={photo_id}: {e}")

    print(f"\nГотово! Обновлено фото: {updated}/{len(photos)}")