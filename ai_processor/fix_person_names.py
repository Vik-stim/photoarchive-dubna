#!/usr/bin/env python3
"""
Приводит все person_name в face_encodings к полному ФИО из реестра.
Запуск на сервере:
  cd /home/ubuntu/ai_processor && source venv/bin/activate && python3 fix_person_names.py
"""
import json
from database import get_connection, get_person_name_registry, canonicalize_person_name


def main():
    registry = get_person_name_registry()
    print(f"Реестр ФИО: {len(registry)} человек")
    for name in registry:
        print(f"  · {name}")

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT face_encoding_id, photo_id, person_name
                FROM face_encodings
                WHERE person_name IS NOT NULL
                """
            )
            rows = cur.fetchall()

    updated = 0
    photos_to_refresh: set[int] = set()

    with get_connection() as conn:
        with conn.cursor() as cur:
            for row in rows:
                old = row["person_name"]
                new = canonicalize_person_name(old, registry)
                if new == old:
                    continue
                cur.execute(
                    "UPDATE face_encodings SET person_name = %s WHERE face_encoding_id = %s",
                    (new, row["face_encoding_id"]),
                )
                photos_to_refresh.add(row["photo_id"])
                print(f"  {old} → {new}")
                updated += 1

            for photo_id in photos_to_refresh:
                cur.execute(
                    "SELECT person_name, face_location FROM face_encodings WHERE photo_id = %s",
                    (photo_id,),
                )
                face_rows = cur.fetchall()
                faces_json = []
                for r in face_rows:
                    loc = r["face_location"]
                    if isinstance(loc, str):
                        loc = json.loads(loc)
                    faces_json.append({
                        "person_name": r["person_name"],
                        "face_location": loc,
                        "confidence": 1.0 if r["person_name"] else 0.0,
                    })
                cur.execute(
                    "UPDATE photos SET faces = %s WHERE photo_id = %s",
                    (json.dumps(faces_json, ensure_ascii=False), photo_id),
                )

        conn.commit()

    print(f"\nОбновлено записей лиц: {updated}")
    print(f"Обновлено фото (faces JSON): {len(photos_to_refresh)}")


if __name__ == "__main__":
    main()
