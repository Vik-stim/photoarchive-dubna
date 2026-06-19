# train.py
# Скрипт для обучения системы:
#   1. Регистрация известных людей (для распознавания лиц)
#   2. Дообучение YOLOv8 на своих классах объектов (снегоуборщики и т.д.)
#   3. Повторная проверка всех фото после добавления нового человека
#
# Запускается один раз (или при добавлении новых людей/объектов)

import sys
from face_recognizer import register_new_person
from object_detector import train_custom_model, evaluate_model


# ── 1. Регистрация людей ──────────────────────────────────────────────────────

def register_people():
    """
    Зарегистрируй всех нужных людей которых система должна узнавать.
    Для каждого человека нужна одна чёткая фотография лица.

    КАК ИСПОЛЬЗОВАТЬ:
      1. Положи фотографию человека в папку training_faces/
      2. Сначала добавь запись в таблицу photos (photo_id узнаешь оттуда)
      3. Добавь строку ниже: register_new_person("путь/к/фото.jpg", "Имя Фамилия", photo_id)
      4. Запусти: python train.py --faces
    """
    print("=" * 50)
    print("Регистрация известных людей")
    print("=" * 50)

    # ── Добавляй своих людей сюда ─────────────────────────────────────────
    # Формат: register_new_person("путь_к_фото", "Имя Фамилия", photo_id_в_БД)

    # Пример — замени на реальные данные:
    # register_new_person("training_faces/ivanov.jpg",    "Иванов Иван",   1)
    # register_new_person("training_faces/petrova.jpg",  "Петрова Мария", 2)
    # register_new_person("training_faces/sidorov.jpg",  "Сидоров Алексей", 3)

    register_new_person(
        "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/ST5_6664.jpg",
        "Максим Тихомиров", 310
    )
    register_new_person(
        "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/00002_дом_ученых_встреча_03.04.26.jpg",
        "Максим Тихомиров", 310
    )
    register_new_person(
        "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/00017_День_Труда_11.04.25_2025.jpg",
        "Максим Тихомиров", 310
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01011.jpg",
    "Дмитрий Утробин", 362
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01033.jpg",
    "Дмитрий Утробин", 362
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01046.jpg",
    "Дмитрий Утробин", 362
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_00619.jpg",
    "Виктория Прох", 363
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_00689.jpg",
    "Виктория Прох", 363
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_00697.jpg",
    "Виктория Прох", 363
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01726.jpg",
    "Виктория Кочан", 364
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01731.jpg",
    "Виктория Кочан", 364
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01767.jpg",
    "Виктория Кочан", 364
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01620.jpg",
    "Михаил Богомолов", 365
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01644.jpg",
    "Михаил Богомолов", 365
    )
    register_new_person(
    "/Users/vikakozyreva/Desktop/диплом/ai_processor/training_faces/Портреты_администрация_2024_01651.jpg",
    "Михаил Богомолов", 365
    )

    print("\nГотово! Зарегистрированные люди будут автоматически")
    print("распознаваться на всех новых загружаемых фотографиях.")


# ── 2. Обучение модели для объектов ──────────────────────────────────────────

def train_objects():
    """
    Дообучает YOLOv8 на своих классах объектов.

    КАК ПОДГОТОВИТЬ ДАННЫЕ:
    ─────────────────────────────────────────────────────────────────
    1. Собери фотографии с нужными объектами (мин. 50–100 фото на класс)
       Пример классов: снегоуборочная машина, обычный автомобиль

    2. Разметь фотографии (нарисуй рамки вокруг объектов):
       → Используй makesense.ai (бесплатно, онлайн)
       → Экспортируй в формате "YOLO"

    3. Разложи по папкам:
       datasets/spetstekhnika/images/train/   (80% фото)
       datasets/spetstekhnika/images/val/     (20% фото)
       datasets/spetstekhnika/labels/train/   (разметка .txt)
       datasets/spetstekhnika/labels/val/

    4. Создай файл datasets/spetstekhnika/dataset.yaml:
       ─────────────────────────────
       path: datasets/spetstekhnika
       train: images/train
       val:   images/val
       nc: 2
       names:
         - Снегоуборочная машина
         - Обычный автомобиль
       ─────────────────────────────

    5. Запусти: python train.py --objects
    ─────────────────────────────────────────────────────────────────
    """
    dataset_yaml = "datasets/spetstekhnika/dataset.yaml"

    print("=" * 50)
    print("Обучение модели детекции объектов (YOLOv8)")
    print("=" * 50)

    # Обучение (50 эпох достаточно для начала, можно увеличить до 100)
    train_custom_model(
        dataset_yaml=dataset_yaml,
        epochs=50,
        image_size=640
    )

    # Оценка качества после обучения
    print("\nОценка качества модели:")
    evaluate_model(dataset_yaml)


# ── 3. Повторная проверка всех фото ──────────────────────────────────────────

def rescan_photos():
    """
    Перепроверяет все уже обработанные фото с актуальным списком лиц.
    Запускается после регистрации нового человека через --faces.
    Только распознавание лиц — YOLO не запускается, работает быстро.
    """
    from face_recognizer import rescan_all_photos

    print("=" * 50)
    print("Повторная проверка фото с новым списком лиц")
    print("=" * 50)
    rescan_all_photos()


# ── Точка входа ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    args = sys.argv[1:]

    if "--faces" in args:
        register_people()
    elif "--objects" in args:
        train_objects()
    elif "--rescan" in args:
        rescan_photos()
    elif "--all" in args:
        register_people()
        train_objects()
    else:
        print("Использование:")
        print("  python train.py --faces    # Зарегистрировать людей")
        print("  python train.py --objects  # Обучить модель объектов")
        print("  python train.py --rescan   # Перепроверить все фото после добавления нового человека")
        print("  python train.py --all      # Зарегистрировать людей + обучить модель объектов")