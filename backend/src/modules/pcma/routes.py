"""Digital PCMA (AIFF PCMA-3) API endpoints (/api/v1/pcma/*)."""
from fastapi import APIRouter, Depends, Response

from src.constants.roles import ADMIN_ROLES
from src.dependencies.auth import get_current_user as _get_current_user
from src.exceptions.handlers import ForbiddenError
from src.schemas.pcma import (
    PCMAAssignDoctorRequest,
    PCMADisputeCreateRequest,
    PCMADisputeResolveRequest,
    PCMADoctorApprovalRequest,
    PCMADoctorInviteRequest,
    PCMAExamAssessRequest,
    PCMAQuestionnaireSubmit,
    PCMAReportAttachmentInput,
)
from src.services.pcma_service import PCMAService

router = APIRouter(prefix="/pcma", tags=["Digital PCMA"])
service = PCMAService()


async def get_current_user(user: dict = Depends(_get_current_user)) -> dict:
    if user.get("role") not in ADMIN_ROLES and "sports" not in user.get("accessible_modules", []):
        raise ForbiddenError("Access to PCMA module denied")
    return user


@router.get("/questions")
async def get_pcma_questions() -> dict:
    return {"status": "success", "data": {"items": service.get_questions()}}


@router.get("/doctors/approved")
async def list_approved_doctors(user: dict = Depends(get_current_user)) -> dict:
    items = await service.list_approved_doctors(user)
    return {"status": "success", "data": {"items": items}}


# --- Player Endpoints ---
@router.get("/my-exams")
async def get_my_exams(user: dict = Depends(get_current_user)) -> dict:
    items = await service.get_my_exams(user)
    return {"status": "success", "data": {"items": items}}


@router.post("/questionnaire")
async def submit_questionnaire(
    data: PCMAQuestionnaireSubmit,
    user: dict = Depends(get_current_user),
) -> dict:
    exam = await service.submit_questionnaire(user, data)
    return {"status": "success", "data": exam}


@router.post("/disputes")
async def create_dispute(
    data: PCMADisputeCreateRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    dispute = await service.create_dispute(user, data)
    return {"status": "success", "data": dispute}


# --- Doctor Endpoints ---
@router.get("/doctor/exams")
async def get_doctor_exams(user: dict = Depends(get_current_user)) -> dict:
    res = await service.get_doctor_exams(user)
    return {"status": "success", "data": res}


@router.get("/doctor/exams/{exam_id}")
async def get_exam_detail(exam_id: str, user: dict = Depends(get_current_user)) -> dict:
    exam = await service.get_exam_detail(exam_id, user)
    return {"status": "success", "data": exam}


@router.post("/doctor/exams/{exam_id}/reports")
async def attach_exam_report(
    exam_id: str,
    data: PCMAReportAttachmentInput,
    user: dict = Depends(get_current_user),
) -> dict:
    exam = await service.attach_report(exam_id, user, data)
    return {"status": "success", "data": exam}


@router.post("/doctor/exams/{exam_id}/assess")
async def submit_exam_assessment(
    exam_id: str,
    data: PCMAExamAssessRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    exam = await service.submit_exam_assessment(exam_id, user, data)
    return {"status": "success", "data": exam}


# --- Club Admin (= Federation Admin) Endpoints ---
@router.get("/admin/overview")
async def get_admin_overview(user: dict = Depends(get_current_user)) -> dict:
    overview = await service.get_admin_overview(user)
    return {"status": "success", "data": overview}


@router.get("/admin/doctors")
async def list_doctors(user: dict = Depends(get_current_user)) -> dict:
    items = await service.list_doctors(user)
    return {"status": "success", "data": {"items": items}}


@router.get("/admin/doctors/invites")
async def list_doctor_invites(user: dict = Depends(get_current_user)) -> dict:
    items = await service.list_doctor_invites(user)
    return {"status": "success", "data": {"items": items}}


@router.post("/admin/doctors/invite")
async def invite_doctor(
    data: PCMADoctorInviteRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    invite = await service.invite_doctor(user, data)
    return {"status": "success", "data": invite}


@router.patch("/admin/doctors/{doctor_id}/status")
async def update_doctor_status(
    doctor_id: str,
    data: PCMADoctorApprovalRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    doc = await service.update_doctor_status(user, doctor_id, data)
    return {"status": "success", "data": doc}


@router.get("/admin/records")
async def list_admin_records(
    status: str | None = None,
    search: str | None = None,
    user: dict = Depends(get_current_user),
) -> dict:
    items = await service.list_admin_records(user, status_filter=status, search=search)
    return {"status": "success", "data": {"items": items}}


@router.patch("/admin/records/{exam_id}/assign-doctor")
async def assign_doctor(
    exam_id: str,
    data: PCMAAssignDoctorRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    exam = await service.assign_doctor(user, exam_id, data.doctor_id)
    return {"status": "success", "data": exam}


@router.get("/admin/disputes")
async def list_disputes(user: dict = Depends(get_current_user)) -> dict:
    items = await service.list_disputes(user)
    return {"status": "success", "data": {"items": items}}


@router.patch("/admin/disputes/{dispute_id}")
async def resolve_dispute(
    dispute_id: str,
    data: PCMADisputeResolveRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    dispute = await service.resolve_dispute(user, dispute_id, data)
    return {"status": "success", "data": dispute}


# --- Certificate PDF & Public QR Verifier ---
@router.get("/certificates/{certificate_number}/pdf")
async def download_certificate_pdf(
    certificate_number: str,
    user: dict = Depends(get_current_user),
) -> Response:
    pdf_bytes = await service.get_certificate_pdf_bytes(certificate_number, user)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{certificate_number}.pdf"',
        },
    )


@router.get("/verify/{certificate_number}")
async def verify_public_certificate(certificate_number: str) -> dict:
    data = await service.verify_public_certificate(certificate_number)
    return {"status": "success", "data": data}
