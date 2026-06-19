# inbox_watcher.py
# Следит за папкой inbox/ и автоматически обрабатывает новые папки с фото
#
# Как использовать:
#   1. Создай папку inbox/ внутри ai_processor/
#   2. Перетащи туда папку с фотографиями
#   3. Запусти: python3 inbox_watcher.py
#      (или это делает scheduler.py автоматически)
#
# Структура:
#   inbox/   ← сюда бросаешь папки с фото
#   done/    ← сюда перемещаются после обработки
#   errors/  ← сюда если что-то пошло не так

import os
import shutil
import logging
from pathlib import Path
from upload_folder import upload_folder
from database import update_photo_paths_after_move

# Настройка логов
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler("inbox.log", encoding="utf-8"),
        logging.StreamHandler()
    ]
)
log = logging.getLogger(__name__)

# Папки
BASE_DIR   = Path(__file__).parent
INBOX_DIR  = BASE_DIR / "inbox"
DONE_DIR   = BASE_DIR / "done"
ERRORS_DIR = BASE_DIR / "errors"

# Поддерживаемые форматы фото
PHOTO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".JPG", ".JPEG", ".PNG"}


def setup_dirs():
    """Создаёт нужные папки если их нет."""
    INBOX_DIR.mkdir(exist_ok=True)
    DONE_DIR.mkdir(exist_ok=True)
    ERRORS_DIR.mkdir(exist_ok=True)


def get_new_folders() -> list[Path]:
    """
    Возвращает список папок в inbox/ которые ещё не обработаны.
    Папка считается готовой если содержит хотя бы одно фото.
    """
    if not INBOX_DIR.exists():
        return []

    folders = []
    for item in INBOX_DIR.iterdir():
        if not item.is_dir():
            continue

        # Проверяем что внутри есть фотографии
        has_photos = any(
            f.suffix.lower() in {".jpg", ".jpeg", ".png"}
            for f in item.iterdir()
            if f.is_file()
        )

        if has_photos:
            folders.append(item)

    return sorted(folders)


def process_inbox():
    """
    Главная функция — проверяет inbox/ и обрабатывает новые папки.
    Вызывается планировщиком каждые 5 минут.
    """
    setup_dirs()
    folders = get_new_folders()

    if not folders:
        return

    log.info(f"Найдено новых папок в inbox/: {len(folders)}")

    for folder in folders:
        log.info(f"Обработка: {folder.name}")
        try:
            # Запускаем загрузку папки
            upload_folder(str(folder), run_ai=True)

            # Перемещаем в done/ после успешной обработки
            dest = DONE_DIR / folder.name
            if dest.exists():
                # Если папка с таким именем уже есть — добавляем суффикс
                from datetime import datetime
                suffix = datetime.now().strftime("_%Y%m%d_%H%M%S")
                dest = DONE_DIR / (folder.name + suffix)

            shutil.move(str(folder), str(dest))
            updated = update_photo_paths_after_move(str(folder), str(dest))
            log.info(f"✓ Перемещено в done/: {folder.name} (путей в БД обновлено: {updated})")

        except Exception as e:
            log.error(f"✗ Ошибка при обработке {folder.name}: {e}")

            # Перемещаем в errors/ чтобы не зацикливаться
            try:
                dest = ERRORS_DIR / folder.name
                shutil.move(str(folder), str(dest))
                log.info(f"  Перемещено в errors/: {folder.name}")
            except Exception as move_err:
                log.error(f"  Не удалось переместить в errors/: {move_err}")


def watch_continuously(interval_seconds: int = 300):
    """
    Запускает непрерывное наблюдение за папкой inbox/.
    interval_seconds — как часто проверять (по умолчанию каждые 5 минут)
    """
    import time

    setup_dirs()

    log.info("=" * 50)
    log.info("Наблюдатель за папкой inbox/ запущен")
    log.info(f"Папка inbox:  {INBOX_DIR}")
    log.info(f"Папка done:   {DONE_DIR}")
    log.info(f"Папка errors: {ERRORS_DIR}")
    log.info(f"Проверка каждые {interval_seconds} секунд")
    log.info("=" * 50)
    log.info("Перетащи папку с фото в inbox/ — она обработается автоматически")
    log.info("Для остановки нажми Ctrl+C")

    while True:
        try:
            process_inbox()
        except Exception as e:
            log.error(f"Ошибка в цикле наблюдения: {e}")

        time.sleep(interval_seconds)


if __name__ == "__main__":
    import sys

    # Если передан аргумент --once — проверяем один раз и выходим
    if "--once" in sys.argv:
        setup_dirs()
        process_inbox()
    else:
        # Иначе запускаем непрерывное наблюдение
        watch_continuously(interval_seconds=300)
