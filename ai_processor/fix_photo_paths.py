#!/usr/bin/env python3
"""
Исправляет file_path для фото, которых нет по пути из БД.
Запуск на сервере:
  cd /home/ubuntu/ai_processor && source venv/bin/activate && python3 fix_photo_paths.py
"""
import os
from database import get_connection, resolve_photo_file_path


def main():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT photo_id, filename, file_path
                FROM photos
                WHERE file_path NOT LIKE '%%training%%'
                ORDER BY photo_id
                """
            )
            rows = cur.fetchall()

    broken = [r for r in rows if not r["file_path"] or not os.path.exists(r["file_path"])]
    if not broken:
        print("Все пути в порядке.")
        return

    print(f"Найдено без файла на диске: {len(broken)}")
    fixed = 0
    for row in broken:
        path = resolve_photo_file_path(
            row["file_path"], row["photo_id"], row["filename"]
        )
        if path:
            fixed += 1
            print(f"  ✓ photo_id={row['photo_id']} → {path}")
        else:
            print(f"  ✗ photo_id={row['photo_id']} {row['filename']}")
            print(f"      путь в БД: {row['file_path']}")

    print(f"\nИсправлено: {fixed}/{len(broken)}")


if __name__ == "__main__":
    main()
