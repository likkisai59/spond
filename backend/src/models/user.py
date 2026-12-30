"""User document model + construction helpers."""
from datetime import datetime, timezone

from src.constants.roles import DOCTOR, MEMBER


def new_user_document(
    *,
    full_name: str,
    email: str,
    password_hash: str,
    phone: str | None = None,
    club_name: str | None = None,
    role: str = MEMBER,
    accessible_modules: list[str] | None = None,
    medical_council_id: str | None = None,
    specialization: str | None = None,
    clinic_name: str | None = None,
    invited_by_admin_id: str | None = None,
) -> dict:
    now = datetime.now(timezone.utc)
    is_doc = role == DOCTOR
    return {
        "full_name": full_name.strip(),
        "email": email.strip().lower(),
        "phone": phone,
        "club_name": club_name.strip() if club_name and club_name.strip() else None,
        "doctor_status": "pending" if is_doc else None,
        "medical_council_id": medical_council_id.strip() if medical_council_id and medical_council_id.strip() else None,
        "specialization": specialization.strip() if specialization and specialization.strip() else None,
        "clinic_name": clinic_name.strip() if clinic_name and clinic_name.strip() else None,
        "invited_by_admin_id": invited_by_admin_id.strip() if invited_by_admin_id and invited_by_admin_id.strip() else None,
        "password_hash": password_hash,
        "profile_image": None,
        "role": role,
        "accessible_modules": accessible_modules or ["sports", "band"],
        "is_active": True,
        "is_verified": True,  # email verification service lands in a later phase
        "created_at": now,
        "updated_at": now,
        "created_by": None,
        "updated_by": None,
        "is_deleted": False,
    }


def public_user(document: dict) -> dict:
    """Strip sensitive fields for API responses."""
    return {
        "id": document["id"],
        "full_name": document["full_name"],
        "name": document.get("full_name"),
        "email": document["email"],
        "phone": document.get("phone"),
        "club_name": document.get("club_name"),
        "doctor_status": document.get("doctor_status"),
        "medical_council_id": document.get("medical_council_id"),
        "specialization": document.get("specialization"),
        "clinic_name": document.get("clinic_name"),
        "invited_by_admin_id": document.get("invited_by_admin_id"),
        "profile_image": document.get("profile_image"),
        "role": document["role"],
        "accessible_modules": document.get("accessible_modules", []),
        "is_active": document.get("is_active", True),
        "is_verified": document.get("is_verified", False),
        "notification_preferences": document.get("notification_preferences", {
            "booking_enabled": True,
            "payment_enabled": True,
            "review_enabled": True,
            "message_enabled": True,
            "system_enabled": True,
            "realtime_enabled": True,
        }),
        "created_at": document["created_at"],
        "updated_at": document["updated_at"],
    }
