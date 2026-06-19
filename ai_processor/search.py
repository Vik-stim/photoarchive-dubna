# search.py
# Простой поиск по фотоархиву
# Использование:
#   python3 search.py --person "Максим Тихомиров"
#   python3 search.py --tag "праздник"
#   python3 search.py --object "человек"
#   python3 search.py --event "День города"

import sys
from database import get_connection


def search_by_person(name: str):
    """Поиск фото по имени человека."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT p.photo_id, p.filename, p.file_path, e.name as event_name
                FROM photos p
                JOIN face_encodings fe ON fe.photo_id = p.photo_id
                LEFT JOIN events e ON e.event_id = p.event_id
                WHERE fe.person_name ILIKE %s
                ORDER BY p.photo_id
                """,
                (f"%{name}%",)
            )
            return cur.fetchall()


def search_by_tag(tag: str):
    """Поиск фото по тегу."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.photo_id, p.filename, p.file_path, e.name as event_name, p.tags
                FROM photos p
                LEFT JOIN events e ON e.event_id = p.event_id
                WHERE p.tags ILIKE %s
                ORDER BY p.photo_id
                """,
                (f"%{tag}%",)
            )
            return cur.fetchall()


def search_by_object(obj: str):
    """Поиск фото по объекту."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT p.photo_id, p.filename, p.file_path, e.name as event_name,
                       oc.name as object_name, po.confidence
                FROM photos p
                JOIN photo_objects po ON po.photo_id = p.photo_id
                JOIN object_categories oc ON oc.category_id = po.category_id
                LEFT JOIN events e ON e.event_id = p.event_id
                WHERE oc.name ILIKE %s
                ORDER BY po.confidence DESC
                """,
                (f"%{obj}%",)
            )
            return cur.fetchall()


def search_by_event(event_name: str):
    """Поиск фото по названию события."""
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.photo_id, p.filename, p.file_path, e.name as event_name
                FROM photos p
                JOIN events e ON e.event_id = p.event_id
                WHERE e.name ILIKE %s
                ORDER BY p.upload_date DESC
                """,
                (f"%{event_name}%",)
            )
            return cur.fetchall()


def print_results(results: list, search_type: str):
    """Красивый вывод результатов."""
    if not results:
        print(f"\n  Ничего не найдено по запросу '{search_type}'")
        return

    print(f"\n  Найдено фотографий: {len(results)}")
    print("  " + "─" * 50)
    for row in results:
        print(f"  ID:      {row['photo_id']}")
        print(f"  Файл:    {row['filename']}")
        print(f"  Путь:    {row['file_path']}")
        print(f"  Событие: {row.get('event_name', '—')}")
        if 'object_name' in row:
            print(f"  Объект:  {row['object_name']} (уверенность: {row['confidence']:.0%})")
        if 'tags' in row and row['tags']:
            print(f"  Теги:    {row['tags']}")
        print("  " + "─" * 50)


if __name__ == "__main__":
    args = sys.argv[1:]

    if len(args) < 2:
        print("\nИспользование:")
        print("  python3 search.py --person  'Имя Фамилия'")
        print("  python3 search.py --tag     'тег'")
        print("  python3 search.py --object  'объект'")
        print("  python3 search.py --event   'название события'")
        sys.exit(0)

    flag  = args[0]
    query = args[1]

    print(f"\nПоиск: {flag} = '{query}'")

    if flag == "--person":
        results = search_by_person(query)
        print_results(results, query)
    elif flag == "--tag":
        results = search_by_tag(query)
        print_results(results, query)
    elif flag == "--object":
        results = search_by_object(query)
        print_results(results, query)
    elif flag == "--event":
        results = search_by_event(query)
        print_results(results, query)
    else:
        print(f"Неизвестный параметр: {flag}")
        print("Используй: --person, --tag, --object, --event")
