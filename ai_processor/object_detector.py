# object_detector.py
# Детекция и классификация объектов с помощью YOLOv8
# Умеет отличать спецтехнику (снегоуборщик) от обычных машин,
# здания, людей и другие объекты.
#
# Два режима:
#   1. Стандартная детекция — используем предобученный YOLOv8 (80 классов COCO)
#   2. Дообучение на своих данных — когда нужно различать, напр. снегоуборщик vs. машина

from pathlib import Path
from ultralytics import YOLO
from database import save_photo_object

# ── Пути к моделям ────────────────────────────────────────────────────────────

# Предобученная модель YOLOv8 (скачивается автоматически при первом запуске)
PRETRAINED_MODEL_PATH = "yolov8n.pt"          # m = medium: баланс точности и скорости на сервере

# Путь к дообученной модели на своих данных (создаётся после train_custom_model)
CUSTOM_MODEL_PATH     = "models/custom_yolo/weights/best.pt"

# Минимальный порог уверенности для сохранения объекта в БД
CONFIDENCE_THRESHOLD  = 0.45

# Русские названия для стандартных COCO-классов, важных для фотоархива
COCO_LABELS_RU = {
    "person":           "человек",
    "bicycle":          "велосипед",
    "car":              "автомобиль",
    "motorcycle":       "мотоцикл",
    "airplane":         "самолёт",
    "bus":              "автобус",
    "train":            "поезд",
    "truck":            "грузовик",
    "boat":             "лодка",
    "traffic light":    "светофор",
    "fire hydrant":     "пожарный гидрант",
    "stop sign":        "знак стоп",
    "parking meter":    "паркомат",
    "bench":            "скамейка",
    "bird":             "птица",
    "cat":              "кошка",
    "dog":              "собака",
    "horse":            "лошадь",
    "sheep":            "овца",
    "cow":              "корова",
    "elephant":         "слон",
    "bear":             "медведь",
    "zebra":            "зебра",
    "giraffe":          "жираф",
    "backpack":         "рюкзак",
    "umbrella":         "зонт",
    "handbag":          "сумка",
    "tie":              "галстук",
    "suitcase":         "чемодан",
    "frisbee":          "фрисби",
    "skis":             "лыжи",
    "snowboard":        "сноуборд",
    "sports ball":      "мяч",
    "kite":             "воздушный змей",
    "baseball bat":     "бейсбольная бита",
    "baseball glove":   "бейсбольная перчатка",
    "skateboard":       "скейтборд",
    "surfboard":        "сёрфборд",
    "tennis racket":    "теннисная ракетка",
    "bottle":           "бутылка",
    "wine glass":       "бокал",
    "cup":              "кружка",
    "fork":             "вилка",
    "knife":            "нож",
    "spoon":            "ложка",
    "bowl":             "миска",
    "banana":           "банан",
    "apple":            "яблоко",
    "sandwich":         "бутерброд",
    "orange":           "апельсин",
    "broccoli":         "брокколи",
    "carrot":           "морковь",
    "hot dog":          "хот-дог",
    "pizza":            "пицца",
    "donut":            "пончик",
    "cake":             "торт",
    "chair":            "стул",
    "couch":            "диван",
    "potted plant":     "растение",
    "bed":              "кровать",
    "dining table":     "стол",
    "toilet":           "унитаз",
    "tv":               "телевизор",
    "laptop":           "ноутбук",
    "mouse":            "мышь",
    "remote":           "пульт",
    "keyboard":         "клавиатура",
    "cell phone":       "телефон",
    "microwave":        "микроволновка",
    "oven":             "духовка",
    "toaster":          "тостер",
    "sink":             "раковина",
    "refrigerator":     "холодильник",
    "book":             "книга",
    "clock":            "часы",
    "vase":             "ваза",
    "scissors":         "ножницы",
    "teddy bear":       "мягкая игрушка",
    "hair drier":       "фен",
    "toothbrush":       "зубная щётка",
}

# Классы нашей кастомной модели (задаёшь сама при обучении)
CUSTOM_CLASS_NAMES = [
    "Снегоуборочная машина",
    "Обычный автомобиль",
    "Трактор",
    "Спецтехника",
    # добавляй свои классы здесь
]


def _load_model(use_custom: bool) -> YOLO:
    """Загружает нужную модель: стандартную или кастомную."""
    if use_custom and Path(CUSTOM_MODEL_PATH).exists():
        print(f"  Используется кастомная модель: {CUSTOM_MODEL_PATH}")
        return YOLO(CUSTOM_MODEL_PATH)
    print(f"  Используется стандартная модель: {PRETRAINED_MODEL_PATH}")
    return YOLO(PRETRAINED_MODEL_PATH)


def detect_objects(image_path: str, photo_id: int, use_custom: bool = False) -> list[dict]:
    """
    Обнаруживает объекты на фотографии и сохраняет их в таблицу photo_objects.

    image_path  — путь к файлу изображения
    photo_id    — ID фотографии в таблице photos
    use_custom  — True: использовать дообученную модель (снегоуборщики и т.д.)
                  False: стандартная YOLOv8 (80 общих классов)

    Возвращает список обнаруженных объектов:
    {
        "label":       str,    # название объекта
        "confidence":  float,  # уверенность 0.0–1.0
        "bounding_box": dict   # координаты {x1, y1, x2, y2}
    }
    """
    model   = _load_model(use_custom)
    results = model(image_path, conf=CONFIDENCE_THRESHOLD, verbose=False)

    detected = []

    for result in results:
        for box in result.boxes:
            confidence = float(box.conf[0])
            class_id   = int(box.cls[0])

            # Название класса: русское если есть в словаре, иначе оригинальное
            raw_label = result.names[class_id]
            label     = COCO_LABELS_RU.get(raw_label, COCO_LABELS_RU.get(raw_label.lower(), raw_label))

            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            bounding_box    = {"x1": x1, "y1": y1, "x2": x2, "y2": y2}

            # Сохраняем в таблицу photo_objects через database.py
            save_photo_object(
                photo_id=photo_id,
                category_name=label,
                confidence=confidence,
                bounding_box=bounding_box
            )

            detected.append({
                "label":        label,
                "confidence":   round(confidence, 3),
                "bounding_box": bounding_box
            })

    print(f"  Найдено объектов: {len(detected)}")
    return detected


# ── Обучение кастомной модели ─────────────────────────────────────────────────

def train_custom_model(dataset_yaml: str, epochs: int = 50, image_size: int = 640):
    print("=" * 50)
    print("Начало обучения кастомной модели YOLOv8")
    print(f"  Датасет: {dataset_yaml}")
    print(f"  Эпох: {epochs}, Размер: {image_size}px")
    print("=" * 50)

    # Загружаем предобученную модель как точку старта (transfer learning)
    model = YOLO(PRETRAINED_MODEL_PATH)

    # Запуск обучения
    results = model.train(
        data=dataset_yaml,
        epochs=epochs,
        imgsz=image_size,
        project="models",          # папка для сохранения
        name="custom_yolo",        # имя эксперимента
        patience=15,               # ранняя остановка если нет улучшений 15 эпох
        batch=16,                  # размер батча (уменьши до 8 если мало памяти)
        device="cpu",              # "cpu" или "0" если есть GPU
        workers=2,
        verbose=True
    )

    print("\n✓ Обучение завершено!")
    print(f"  Лучшая модель сохранена: {CUSTOM_MODEL_PATH}")
    print(f"  mAP50: {results.results_dict.get('metrics/mAP50(B)', 'N/A'):.3f}")
    return results


def evaluate_model(dataset_yaml: str):
    """
    Оценивает точность кастомной модели на валидационных данных.
    Запускай после обучения чтобы проверить качество.
    """
    if not Path(CUSTOM_MODEL_PATH).exists():
        print("Ошибка: кастомная модель не найдена. Сначала запусти train_custom_model()")
        return

    model   = YOLO(CUSTOM_MODEL_PATH)
    metrics = model.val(data=dataset_yaml, verbose=True)

    print("\n── Результаты оценки ──────────────────────────")
    print(f"  mAP50:    {metrics.box.map50:.3f}")
    print(f"  mAP50-95: {metrics.box.map:.3f}")
    print(f"  Precision: {metrics.box.mp:.3f}")
    print(f"  Recall:    {metrics.box.mr:.3f}")
