# api_endpoint.py
# Пример интеграции AI-модуля с FastAPI бэкендом
# Соответствует архитектуре из 3 семестра: FastAPI + RESTful API

from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from pydantic import BaseModel
import shutil
import os
from image_processor import process_photo, process_batch
from face_recognizer import register_new_person
from object_detector import detect_objects

app = FastAPI(
    title="Photo Archive AI API",
    description="Интеллектуальный поисковый движок для фотоархивов г. Дубна",
    version="1.0.0"
)

UPLOAD_DIR = "/uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)


# ── Модели данных (Pydantic) ──────────────────────────────────────────────────

class ProcessPhotoRequest(BaseModel):
    photo_id: int
    use_custom_objects: bool = False

class RegisterPersonRequest(BaseModel):
    photo_id:    int
    person_name: str
    image_path:  str

class BatchProcessRequest(BaseModel):
    photo_ids:          list[int]
    use_custom_objects: bool = False


# ── Эндпоинты ─────────────────────────────────────────────────────────────────

@app.post("/api/photos/process", summary="Обработать фото через AI")
async def process_single_photo(request: ProcessPhotoRequest, background_tasks: BackgroundTasks):
    """
    Запускает AI-обработку фотографии:
    распознавание лиц + детекция объектов + автотеги.
    Обработка идёт в фоне (BackgroundTasks), чтобы не блокировать запрос.
    """
    background_tasks.add_task(
        process_photo,
        request.photo_id,
        request.use_custom_objects
    )
    return {"status": "processing", "photo_id": request.photo_id}


@app.post("/api/photos/process-batch", summary="Пакетная обработка фотографий")
async def process_photos_batch(request: BatchProcessRequest, background_tasks: BackgroundTasks):
    """
    Пакетная AI-обработка (до 200 фото за раз — из функциональных требований).
    """
    if len(request.photo_ids) > 200:
        raise HTTPException(status_code=400, detail="Максимум 200 фотографий за раз")

    background_tasks.add_task(
        process_batch,
        request.photo_ids,
        request.use_custom_objects
    )
    return {"status": "processing", "count": len(request.photo_ids)}


@app.post("/api/faces/register", summary="Зарегистрировать нового человека")
async def register_person(request: RegisterPersonRequest):
    """
    Регистрирует нового человека в системе по его фотографии.
    После регистрации система будет узнавать его на новых фото.
    Доступно только администраторам и редакторам.
    """
    success = register_new_person(
        image_path=request.image_path,
        person_name=request.person_name,
        photo_id=request.photo_id
    )
    if not success:
        raise HTTPException(status_code=400, detail="Лицо не найдено на фотографии")
    return {"status": "registered", "person_name": request.person_name}


@app.post("/api/photos/upload-and-process", summary="Загрузить и обработать фото")
async def upload_and_process(photo_id: int, file: UploadFile = File(...)):
    """
    Принимает файл, сохраняет его и запускает AI-обработку.
    Соответствует эндпоинту /upload из архитектуры 3 семестра.
    """
    file_path = f"{UPLOAD_DIR}/{file.filename}"
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    result = process_photo(photo_id=photo_id)
    return {"status": "ok", "result": result}


@app.get("/api/health", summary="Проверка работоспособности")
async def health_check():
    return {"status": "ok", "service": "AI Photo Processor"}


# ── Запуск (для разработки) ───────────────────────────────────────────────────
# Для сервера используй: uvicorn api_endpoint:app --host 0.0.0.0 --port 8000

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
