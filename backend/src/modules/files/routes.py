from fastapi import APIRouter, Depends, UploadFile, File, Form, BackgroundTasks
from fastapi.responses import RedirectResponse
from typing import Optional
from src.dependencies.auth import get_current_user
from src.services.file_service import FileService
from src.services.notification_service import send_notification_task
from src.schemas.files import FolderCreateRequest

router = APIRouter(prefix="/files", tags=["Files"])
service = FileService()


async def notify_group_file_uploaded_task(group_id: str, uploader_id: str, filename: str) -> None:
    from src.services.sports_service import SportsService
    sports_svc = SportsService()
    await sports_svc.notify_group_file_uploaded(group_id, uploader_id, filename)

@router.post("/upload")
async def upload_file(
    module: str = Form(...),
    module_id: Optional[str] = Form(None),
    folder: Optional[str] = Form("Training"),
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    user: dict = Depends(get_current_user)
) -> dict:
    uploaded = await service.upload_file(user["id"], file, module, module_id, folder=folder)
    
    background_tasks.add_task(
        send_notification_task,
        user["id"],
        "File Uploaded",
        f"File {file.filename} was uploaded successfully.",
        "FILE_UPLOADED",
        module
    )

    if module == "sports" and module_id and module_id != "all":
        background_tasks.add_task(
            notify_group_file_uploaded_task,
            module_id,
            user["id"],
            file.filename or "file",
        )
    
    return {"status": "success", "data": uploaded}

@router.get("")
async def list_files(
    module: str, 
    module_id: Optional[str] = None, 
    folder: Optional[str] = None, 
    user: dict = Depends(get_current_user)
) -> dict:
    files = await service.list_files(module, module_id, user_id=user["id"], folder=folder)
    return {"status": "success", "data": {"items": files}}

@router.get("/redirect")
async def redirect_file(url: str):
    presigned_url = await service.generate_presigned_url_from_url(url)
    return RedirectResponse(url=presigned_url)

@router.get("/{id}")
async def get_file(id: str, _: dict = Depends(get_current_user)) -> dict:
    f = await service.get_file(id)
    return {"status": "success", "data": f}

@router.delete("/{id}")
async def delete_file(id: str, user: dict = Depends(get_current_user)) -> dict:
    await service.delete_file(id, user["id"])
    return {"status": "success"}

@router.get("/download/{id}")
async def download_file(id: str, _: dict = Depends(get_current_user)) -> dict:
    url = await service.download_file_url(id)
    return {"status": "success", "data": {"download_url": url, "downloadUrl": url}}



@router.post("/folder")
async def create_folder(data: FolderCreateRequest, _: dict = Depends(get_current_user)) -> dict:
    folder = await service.create_folder(data.folder_name, data.module, data.parent_folder_id)
    return {"status": "success", "data": folder}
