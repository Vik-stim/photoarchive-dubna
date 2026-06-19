# scheduler.py
# Планировщик автоматической обработки фотографий
#
# Запускается один раз на сервере и работает в фоне постоянно.
# Без участия пользователя:
#   — следит за новыми фото в базе данных
#   — запускает AI-обработку сразу после загрузки
#   — периодически запускает кластеризацию неизвестных лиц
#   — раз в неделю переобучает модель объектов если накопились новые данные

import time
import logging
from datetime import datetime
from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.interval import IntervalTrigger
from apscheduler.triggers.cron import CronTrigger
from database import get_connection
from image_processor import process_photo
from auto_learner import cluster_unknown_faces, _save_candidates_for_review
from psycopg2.extras import RealDictCursor

# Настройка логов
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler("scheduler.log", encoding="utf-8"),
        logging.StreamHandler()
    ]
)
log = logging.getLogger(__name__)


# ── Задачи планировщика ───────────────────────────────────────────────────────

def process_new_photos():
    """
    Задача №1 — запускается каждые 2 минуты.
    Находит все необработанные фото и запускает AI-обработку.

    "Необработанное" = поле faces в таблице photos равно NULL.
    После обработки faces заполняется — и фото больше не трогается.
    """
    unprocessed = _get_unprocessed_photos()

    if not unprocessed:
        return  # нет новых фото — ничего не делаем

    log.info(f"Найдено необработанных фото: {len(unprocessed)}")

    for photo in unprocessed:
        photo_id = photo["photo_id"]
        try:
            log.info(f"  Обрабатывается photo_id={photo_id}: {photo['original_filename']}")
            process_photo(photo_id=photo_id, use_custom_objects=True)
            log.info(f"  ✓ photo_id={photo_id} обработано")
        except Exception as e:
            # Не останавливаем всю очередь из-за одного сломанного файла
            log.error(f"  ✗ photo_id={photo_id} ошибка: {e}")


def run_face_clustering():
    """
    Задача №2 — запускается каждые 6 часов.
    Кластеризует накопленные неизвестные лица.
    Если нашла новые группы — сохраняет для проверки администратором.
    """
    log.info("Запуск кластеризации лиц...")
    try:
        candidates = cluster_unknown_faces()
        if candidates:
            _save_candidates_for_review(candidates)
            log.info(f"  Найдено кандидатов для проверки: {len(candidates)}")
        else:
            log.info("  Новых кандидатов нет")
    except Exception as e:
        log.error(f"  Ошибка кластеризации: {e}")


def retrain_object_model():
    """
    Задача №3 — запускается каждое воскресенье в 03:00.
    Переобучает модель детекции объектов если накопились новые размеченные данные.
    Новые данные = фотографии добавленные в датасет с прошлого обучения.
    """
    import os
    from object_detector import train_custom_model, CUSTOM_MODEL_PATH
    from pathlib import Path

    dataset_yaml = "datasets/spetstekhnika/dataset.yaml"

    if not Path(dataset_yaml).exists():
        log.info("Переобучение пропущено: датасет не найден")
        return

    # Проверяем — есть ли новые данные с момента последнего обучения
    if not _has_new_training_data(dataset_yaml, CUSTOM_MODEL_PATH):
        log.info("Переобучение пропущено: новых данных нет")
        return

    log.info("Запуск переобучения модели объектов...")
    try:
        train_custom_model(dataset_yaml=dataset_yaml, epochs=30)
        log.info("✓ Модель успешно переобучена")
    except Exception as e:
        log.error(f"✗ Ошибка переобучения: {e}")


def daily_report():
    """
    Задача №4 — каждый день в 08:00.
    Выводит в лог статистику за прошедший день.
    """
    stats = _get_daily_stats()
    log.info("=" * 50)
    log.info(f"Отчёт за {datetime.now().strftime('%d.%m.%Y')}:")
    log.info(f"  Обработано фото:        {stats['processed_today']}")
    log.info(f"  Распознано лиц:         {stats['faces_today']}")
    log.info(f"  Обнаружено объектов:    {stats['objects_today']}")
    log.info(f"  Кандидатов на проверку: {stats['pending_candidates']}")
    log.info("=" * 50)


# ── Запуск планировщика ───────────────────────────────────────────────────────

def start_scheduler():
    """
    Запускает все задачи. Вызывается один раз при старте сервера.

    На сервере добавь в systemd или supervisor чтобы процесс
    автоматически перезапускался при сбое:

    [Unit]
    Description=Photo Archive Scheduler
    After=network.target

    [Service]
    ExecStart=/usr/bin/python3 /app/scheduler.py
    Restart=always
    RestartSec=10

    [Install]
    WantedBy=multi-user.target
    """
    scheduler = BlockingScheduler(timezone="Europe/Moscow")

    # Каждые 2 минуты — проверка новых фото
    scheduler.add_job(
        process_new_photos,
        trigger=IntervalTrigger(minutes=2),
        id="process_new_photos",
        name="Обработка новых фото",
        max_instances=1,        # не запускать параллельно если предыдущий ещё идёт
        misfire_grace_time=60
    )

    # Каждые 6 часов — кластеризация лиц
    scheduler.add_job(
        run_face_clustering,
        trigger=IntervalTrigger(hours=6),
        id="face_clustering",
        name="Кластеризация лиц"
    )

    # Каждое воскресенье в 03:00 — переобучение модели
    scheduler.add_job(
        retrain_object_model,
        trigger=CronTrigger(day_of_week="sun", hour=3, minute=0),
        id="retrain_model",
        name="Переобучение модели объектов"
    )

    # Каждый день в 08:00 — дневной отчёт
    scheduler.add_job(
        daily_report,
        trigger=CronTrigger(hour=8, minute=0),
        id="daily_report",
        name="Дневной отчёт"
    )

    log.info("Планировщик запущен. Активные задачи:")
    for job in scheduler.get_jobs():
        log.info(f"  — {job.name}")

    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        log.info("Планировщик остановлен")


# ── Вспомогательные функции ───────────────────────────────────────────────────

def _get_unprocessed_photos() -> list[dict]:
    """Возвращает фото у которых faces = NULL (ещё не обрабатывались)."""
    with get_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                """
                SELECT photo_id, original_filename, file_path
                FROM photos
                WHERE faces IS NULL
                ORDER BY upload_date ASC
                LIMIT 50
                """
            )
            return cur.fetchall() or []


def _has_new_training_data(dataset_yaml: str, model_path: str) -> bool:
    """Проверяет — появились ли новые файлы разметки с момента последнего обучения."""
    import os
    from pathlib import Path

    model = Path(model_path)
    if not model.exists():
        return True  # модели нет вообще — нужно обучить

    model_mtime  = model.stat().st_mtime
    labels_dir   = Path(dataset_yaml).parent / "labels" / "train"

    if not labels_dir.exists():
        return False

    for label_file in labels_dir.glob("*.txt"):
        if label_file.stat().st_mtime > model_mtime:
            return True  # есть файл новее модели

    return False


def _get_daily_stats() -> dict:
    """Собирает статистику за последние 24 часа."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM photos WHERE upload_date >= NOW() - INTERVAL '24 hours' AND faces IS NOT NULL"
            )
            processed_today = cur.fetchone()[0]

            cur.execute(
                "SELECT COUNT(*) FROM face_encodings WHERE created_at >= NOW() - INTERVAL '24 hours'"
            )
            faces_today = cur.fetchone()[0]

            cur.execute(
                "SELECT COUNT(*) FROM photo_objects WHERE created_at >= NOW() - INTERVAL '24 hours'"
            )
            objects_today = cur.fetchone()[0]

            # Кандидаты ожидающие проверки (если таблица существует)
            pending = 0
            try:
                cur.execute("SELECT COUNT(*) FROM face_candidates WHERE confirmed = FALSE")
                pending = cur.fetchone()[0]
            except Exception:
                pass

    return {
        "processed_today":   processed_today,
        "faces_today":       faces_today,
        "objects_today":     objects_today,
        "pending_candidates": pending,
    }


# ── Точка входа ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    log.info("Запуск планировщика автообработки фотоархива г. Дубна")
    start_scheduler()
