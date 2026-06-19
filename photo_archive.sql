-- Удаляем дубли тегов
DELETE FROM person_tags
WHERE ctid NOT IN (
    SELECT MIN(ctid)
    FROM person_tags
    GROUP BY person_name, tag
);