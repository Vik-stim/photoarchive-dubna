# image_processor.py
# Главный модуль обработки фотографий
# Объединяет распознавание лиц + детекцию объектов + запись в БД
# Подключается к FastAPI бэкенду (выбор из 3 семестра)

import json
from pathlib import Path
from database import get_photo_by_id, update_photo_ai_results
from face_recognizer import detect_and_recognize_faces
from object_detector import detect_objects
from database import get_photo_by_id, update_photo_ai_results, get_all_known_faces


def process_photo(photo_id: int, use_custom_objects: bool = False) -> dict:
    """
    Полная AI-обработка одной фотографии из базы данных.

    Шаги:
      1. Берёт фото по photo_id из таблицы photos
      2. Запускает распознавание лиц (Dlib HOG+CNN)
      3. Запускает детекцию объектов (YOLOv8)
      4. Собирает теги автоматически
      5. Сохраняет всё обратно в БД

    use_custom_objects — использовать обученную модель для спецтехники
    """
    # Шаг 1: получаем запись из БД
    photo = get_photo_by_id(photo_id)
    if not photo:
        print(f"[!] Фото с ID={photo_id} не найдено в базе данных")
        return {}

    image_path = photo["file_path"]
    if not Path(image_path).exists():
        print(f"[!] Файл не найден: {image_path}")
        return {}

    print(f"\n{'='*55}")
    print(f"Обработка: {photo['original_filename']} (ID={photo_id})")
    print(f"{'='*55}")

    # Шаг 2: распознавание лиц
    print("\n[1/3] Распознавание лиц...")
    faces = detect_and_recognize_faces(image_path, photo_id)

    # Шаг 3: детекция объектов
    print("\n[2/3] Детекция объектов...")
    objects = detect_objects(image_path, photo_id, use_custom=use_custom_objects)

    # Шаг 4: автогенерация тегов
    print("\n[3/3] Генерация тегов...")
    tags = _generate_tags(faces, objects)
    print(f"  Теги: {', '.join(tags)}")

    # Шаг 5: сохранение результатов в таблицу photos
    update_photo_ai_results(
        photo_id=photo_id,
        faces=faces,
        objects=objects,
        tags=tags
    )

    result = {
        "photo_id":      photo_id,
        "faces_found":   len(faces),
        "faces_known":   sum(1 for f in faces if f["person_name"]),
        "objects_found": len(objects),
        "tags":          tags,
    }

    print(f"\n✓ Готово: лиц={result['faces_found']} "
          f"(известных={result['faces_known']}), "
          f"объектов={result['objects_found']}")
    return result


def process_batch(photo_ids: list[int], use_custom_objects: bool = False) -> list[dict]:
    """
    Обрабатывает сразу список фотографий.
    Используется при массовой загрузке (до 200 фото за раз — из функциональных требований).
    """
    results = []
    total   = len(photo_ids)

    for i, photo_id in enumerate(photo_ids, 1):
        print(f"\n[{i}/{total}] Обрабатывается photo_id={photo_id}")
        result = process_photo(photo_id, use_custom_objects)
        results.append(result)

    successful = sum(1 for r in results if r)
    print(f"\n{'='*55}")
    print(f"Пакетная обработка завершена: {successful}/{total} успешно")
    return results


def _generate_tags(faces: list[dict], objects: list[dict]) -> list[str]:
    """
    Автоматически генерирует теги на основе найденных лиц и объектов.
    Теги сохраняются в поле tags таблицы photos.
    """
    tags = set()

    # Теги из лиц
    face_count = len(faces)
    if face_count == 1:
        tags.add("один человек")
    elif 2 <= face_count <= 5:
        tags.add("небольшая группа")
    elif face_count > 5:
        tags.add("группа людей")
        tags.add("массовое мероприятие")

    # Добавляем имена известных людей как теги
    for face in faces:
        if face.get("person_name"):
            tags.add(face["person_name"].lower())

    # Теги из объектов
    for obj in objects:
        label      = obj.get("label", "")
        confidence = obj.get("confidence", 0)

        if confidence >= 0.5:  # берём только уверенные детекции
            tags.add(label.lower())

            # Контекстные теги для спецтехники
            if "снегоуборочн" in label.lower():
                tags.update(["зима", "уборка снега", "спецтехника"])
            if "автомобиль" in label.lower() or "машина" in label.lower():
                tags.add("транспорт")

    # Убираем имена людей из тегов — они отображаются отдельно синим
    known_faces = get_all_known_faces()
    known_names = {r["person_name"].lower() for r in known_faces if r["person_name"]}
    tags = {t for t in tags if t.lower() not in known_names}

    return sorted(tags)
