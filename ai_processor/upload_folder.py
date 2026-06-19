# upload_folder.py
# Загрузка папки с фотографиями в фотоархив
#
# Использование:
#   python3 upload_folder.py "/Volumes/KINGSTON/фото/День работника культуры награждение 27.03.26"
#
# Скрипт автоматически:
#   1. Разбирает название папки → название события + дата
#   2. Создаёт событие в БД
#   3. Добавляет каждое фото в таблицу photos
#   4. Запускает AI-обработку (распознавание лиц и объектов)

import sys
import os
import re
from datetime import datetime
from pathlib import Path
from PIL import Image
from tqdm import tqdm
from database import get_connection
from image_processor import process_photo

# Поддерживаемые форматы фото
PHOTO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".JPG", ".JPEG", ".PNG"}


def parse_folder_name(folder_name: str) -> tuple[str, datetime | None]:
    """
    Разбирает название папки на название события и дату.

    Примеры:
      'День работника культуры награждение 27.03.26' → ('День работника культуры награждение', 2026-03-27)
      'День города 12.07.2024'                       → ('День города', 2024-07-12)
      'Встреча с губернатором'                       → ('Встреча с губернатором', None)
    """
    # Ищем дату в конце названия: ДД.ММ.ГГ или ДД.ММ.ГГГГ
    date_pattern = r'(\d{1,2})\.(\d{2})\.(\d{2,4})\s*$'
    match = re.search(date_pattern, folder_name)

    event_date = None
    event_name = folder_name.strip()

    if match:
        day   = int(match.group(1))
        month = int(match.group(2))
        year  = int(match.group(3))

        # Если год двузначный — добавляем 2000
        if year < 100:
            year += 2000

        try:
            event_date = datetime(year, month, day)
        except ValueError:
            event_date = None

        # Убираем дату из названия
        event_name = folder_name[:match.start()].strip()

    return event_name, event_date


def get_photo_dimensions(file_path: str) -> tuple[int, int]:
    """Возвращает ширину и высоту фотографии."""
    try:
        with Image.open(file_path) as img:
            return img.size  # (width, height)
    except Exception:
        return 0, 0


def get_file_size(file_path: str) -> int:
    """Возвращает размер файла в байтах."""
    try:
        return os.path.getsize(file_path)
    except Exception:
        return 0


def create_event(event_name: str, event_date: datetime | None, user_id: int = 1) -> int:
    """Создаёт событие в БД и возвращает его event_id."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO events (name, created_by, date, description)
                VALUES (%s, %s, %s, %s)
                RETURNING event_id
                """,
                (event_name, user_id, event_date, f"Загружено автоматически из папки")
            )
            event_id = cur.fetchone()["event_id"]
        conn.commit()
    return event_id


def create_photo_record(
    filename: str,
    file_path: str,
    event_id: int,
    user_id: int,
    width: int,
    height: int,
    file_size: int
) -> int:
    """Создаёт запись фотографии в БД и возвращает photo_id."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO photos
                    (filename, original_filename, file_path, event_id, uploaded_by,
                     width, height, file_size)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING photo_id
                """,
                (filename, filename, file_path, event_id, user_id,
                 width, height, file_size)
            )
            photo_id = cur.fetchone()["photo_id"]
        conn.commit()
    return photo_id


def upload_folder(folder_path: str, user_id: int = 1, run_ai: bool = True):
    """
    Главная функция — загружает папку с фотографиями в архив.

    folder_path — полный путь к папке
    user_id     — ID пользователя который загружает (по умолчанию admin = 1)
    run_ai      — запускать ли AI-обработку после загрузки
    """
    folder = Path(folder_path)

    if not folder.exists():
        print(f"Ошибка: папка не найдена — {folder_path}")
        return

    if not folder.is_dir():
        print(f"Ошибка: это не папка — {folder_path}")
        return

    # Разбираем название папки
    folder_name  = folder.name
    event_name, event_date = parse_folder_name(folder_name)

    print(f"\n{'='*55}")
    print(f"Загрузка папки: {folder_name}")
    print(f"Название события: {event_name}")
    print(f"Дата: {event_date.strftime('%d.%m.%Y') if event_date else 'не указана'}")
    print(f"{'='*55}\n")

    # Находим все фотографии в папке
    photos = [
        f for f in folder.iterdir()
        if f.is_file() and f.suffix in PHOTO_EXTENSIONS
    ]

    if not photos:
        print("В папке не найдено фотографий!")
        return

    print(f"Найдено фотографий: {len(photos)}\n")

    # Создаём событие в БД
    event_id = create_event(event_name, event_date, user_id)
    print(f"Создано событие в БД: ID={event_id}, '{event_name}'\n")

    # Загружаем каждое фото
    photo_ids = []
    print("Шаг 1/2 — Добавление фотографий в базу данных...")

    for photo_file in tqdm(photos, desc="Загрузка", unit="фото"):
        file_path = str(photo_file)
        filename  = photo_file.name
        width, height = get_photo_dimensions(file_path)
        file_size     = get_file_size(file_path)

        photo_id = create_photo_record(
            filename=filename,
            file_path=file_path,
            event_id=event_id,
            user_id=user_id,
            width=width,
            height=height,
            file_size=file_size
        )
        photo_ids.append(photo_id)

    print(f"\n✓ Добавлено в БД: {len(photo_ids)} фотографий")

    # Запускаем AI-обработку
    if run_ai:
        print(f"\nШаг 2/2 — AI-обработка (распознавание лиц и объектов)...")
        print("Это может занять несколько минут...\n")

        success = 0
        for photo_id in tqdm(photo_ids, desc="AI-обработка", unit="фото"):
            try:
                process_photo(photo_id=photo_id)
                success += 1
            except Exception as e:
                print(f"\n  Пропущено photo_id={photo_id}: {e}")

        print(f"\n✓ AI-обработка завершена: {success}/{len(photo_ids)} успешно")

    print(f"\n{'='*55}")
    print(f"Загрузка завершена!")
    print(f"  Событие:    {event_name}")
    print(f"  Фотографий: {len(photo_ids)}")
    print(f"  event_id:   {event_id}")
    print(f"{'='*55}\n")
    print("Теперь можно искать фото на сайте по:")
    print(f"  — названию события: '{event_name}'")
    if event_date:
        print(f"  — дате: '{event_date.strftime('%d.%m.%Y')}'")
    print(f"  — именам людей, тегам и объектам на фото")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("\nИспользование:")
        print('  python3 upload_folder.py "/путь/к/папке/с/фото"')
        print("\nПример:")
        print('  python3 upload_folder.py "/Volumes/KINGSTON/фото/День работника культуры награждение 27.03.26"')
        print("\nЕсли хочешь загрузить без AI-обработки (быстрее):")
        print('  python3 upload_folder.py "/путь/к/папке" --no-ai')
        sys.exit(0)

    folder_path = sys.argv[1]
    run_ai      = "--no-ai" not in sys.argv

    upload_folder(folder_path, run_ai=run_ai)
