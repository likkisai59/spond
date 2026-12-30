"""Digital PCMA (AIFF PCMA-3 Annexure I) core domain service."""
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from src.constants.pcma_questions import PCMA_3_QUESTIONS
from src.constants.roles import ADMIN_ROLES, DOCTOR, MEMBER
from src.core.config import get_frontend_url
from src.database.mongo import utc_now
from src.exceptions.handlers import AppException, ForbiddenError, NotFoundError
from src.repositories import UserRepository
from src.repositories.pcma import PCMADisputeRepository, PCMADoctorInviteRepository, PCMAExamRepository
from src.repositories.sports import GroupMemberRepository, GroupRepository
from src.schemas.pcma import (
    PCMADisputeCreateRequest,
    PCMADisputeResolveRequest,
    PCMADoctorApprovalRequest,
    PCMADoctorInviteRequest,
    PCMAExamAssessRequest,
    PCMAQuestionnaireSubmit,
    PCMAReportAttachmentInput,
)
from src.services.audit_service import AuditService
from src.services.email_service import EmailService
from src.services.notification_service import NotificationService
from src.services.pcma_pdf import generate_pcma_certificate_pdf

logger = logging.getLogger("spond.pcma")

CLUB_ADMIN_ROLES = {MEMBER, "sports_admin", *ADMIN_ROLES}


def _to_utc(val) -> datetime | None:
    if not val:
        return None
    if isinstance(val, datetime):
        return val if val.tzinfo else val.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


class PCMAService:
    def __init__(self):
        self.exams = PCMAExamRepository()
        self.disputes = PCMADisputeRepository()
        self.invites = PCMADoctorInviteRepository()
        self.users = UserRepository()
        self.groups = GroupRepository()
        self.members = GroupMemberRepository()
        self.audit = AuditService()
        self.email_service = EmailService()
        self.notifications = NotificationService()

    @staticmethod
    def _is_club_admin(user: dict) -> bool:
        return str(user.get("role") or "").lower() in CLUB_ADMIN_ROLES

    @staticmethod
    def _compute_effective_status(exam: dict) -> str:
        raw_status = exam.get("status") or "Questionnaire Submitted"
        cert = exam.get("certificate") or {}
        if raw_status in ("Fit", "Fit with restrictions"):
            exp = _to_utc(cert.get("expires_at"))
            if exp and exp < utc_now():
                return "Expired"
        return raw_status

    async def _notify(self, user_id: str | None, title: str, message: str, notif_type: str) -> None:
        if not user_id:
            return
        try:
            await self.notifications.create_notification(
                user_id=str(user_id),
                title=title,
                message=message,
                notification_type=notif_type,
                module="sports",
            )
        except Exception as exc:
            logger.warning(f"PCMA notification dispatch skipped: {exc}")

    async def _get_club_admin_ids(self, group_id: str | None = None) -> set[str]:
        admin_ids: set[str] = set()
        if group_id:
            try:
                grp = await self.groups.find_by_id(group_id)
                if grp and grp.get("created_by"):
                    admin_ids.add(str(grp["created_by"]))
            except Exception:
                pass
        try:
            admins = await self.users.find_many({"role": {"$in": list(CLUB_ADMIN_ROLES)}, "is_deleted": {"$ne": True}})
            for a in admins:
                if a.get("id"):
                    admin_ids.add(str(a["id"]))
        except Exception:
            pass
        return admin_ids

    # ---- Metadata ----
    def get_questions(self) -> list[dict]:
        return PCMA_3_QUESTIONS

    async def _get_admin_invited_doctor_emails(self, admin_id: str) -> set[str]:
        emails: set[str] = set()
        try:
            invs = await self.invites.find_many({"invited_by_admin_id": str(admin_id)})
            for inv in invs:
                if inv.get("email"):
                    emails.add(str(inv["email"]).strip().lower())
        except Exception:
            pass
        try:
            grps = await self.groups.find_many({"created_by": str(admin_id)})
            for g in grps:
                if g.get("assigned_doctor_email"):
                    emails.add(str(g["assigned_doctor_email"]).strip().lower())
        except Exception:
            pass
        return emails

    @staticmethod
    def _doctor_belongs_to_admin(doctor_doc: dict, admin_id: str, invited_emails: set[str]) -> bool:
        if str(doctor_doc.get("invited_by_admin_id") or "") == str(admin_id):
            return True
        doc_email = (doctor_doc.get("email") or "").strip().lower()
        return bool(doc_email and doc_email in invited_emails)

    async def list_approved_doctors(self, player_user: dict | None = None) -> list[dict]:
        docs = await self.users.find_many({
            "role": DOCTOR,
            "doctor_status": "approved",
            "is_deleted": {"$ne": True},
        })
        if player_user:
            admin_ids: set[str] = set()
            invited_emails: set[str] = set()
            try:
                memberships = await self.members.find_many({"user_id": player_user["id"], "status": "Active"})
                for m in memberships:
                    grp = await self.groups.find_by_id(m["group_id"])
                    if grp:
                        if grp.get("created_by"):
                            admin_ids.add(str(grp["created_by"]))
                        if grp.get("assigned_doctor_email"):
                            invited_emails.add(str(grp["assigned_doctor_email"]).strip().lower())
                for aid in admin_ids:
                    invited_emails.update(await self._get_admin_invited_doctor_emails(aid))
            except Exception:
                pass
            if admin_ids or invited_emails:
                docs = [
                    d for d in docs
                    if any(self._doctor_belongs_to_admin(d, aid, invited_emails) for aid in admin_ids)
                    or ((d.get("email") or "").strip().lower() in invited_emails)
                ]
        return [
            {
                "id": d["id"],
                "full_name": d.get("full_name") or "Examining Physician",
                "email": d.get("email"),
                "medical_council_id": d.get("medical_council_id"),
                "specialization": d.get("specialization") or "Sports Medicine",
                "clinic_name": d.get("clinic_name"),
            }
            for d in docs
        ]

    # ---- Player Flow ----
    async def get_my_exams(self, user: dict) -> list[dict]:
        exams = await self.exams.find_many(
            {"player_id": user["id"]},
            sort=[("created_at", -1)],
        )
        for ex in exams:
            ex["status"] = self._compute_effective_status(ex)
        return exams

    async def submit_questionnaire(self, user: dict, data: PCMAQuestionnaireSubmit) -> dict:
        if user.get("role") == DOCTOR:
            raise ForbiddenError("Doctors cannot submit athlete questionnaires.")

        doctor_doc = None
        if data.doctor_id:
            doctor_doc = await self.users.find_by_id(data.doctor_id)
            if not doctor_doc or doctor_doc.get("role") != DOCTOR or doctor_doc.get("doctor_status") != "approved":
                raise AppException(400, "Selected doctor is not approved for PCMA examinations.")

        yes_count = sum(1 for a in data.answers if a.answer == "Yes")
        now = utc_now()
        player_name = user.get("full_name") or user.get("name") or "Athlete"

        exam_doc = {
            "player_id": user["id"],
            "player_name": player_name,
            "player_email": user.get("email"),
            "player_dob": data.player_dob,
            "is_minor": data.is_minor,
            "guardian": {
                "name": data.guardian_name,
                "relation": data.guardian_relation,
                "phone": data.guardian_phone,
                "signature": data.guardian_signature,
                "consented_at": now.isoformat() if data.is_minor else None,
            } if data.is_minor else None,
            "dpdp_consent": True,
            "dpdp_consented_at": now,
            "group_id": data.group_id,
            "doctor_id": doctor_doc["id"] if doctor_doc else None,
            "doctor_name": doctor_doc.get("full_name") if doctor_doc else None,
            "doctor_email": doctor_doc.get("email") if doctor_doc else None,
            "status": "Awaiting Exam" if doctor_doc else "Questionnaire Submitted",
            "questionnaire": {
                "form_ref": "AIFF PCMA-3 (Annexure I)",
                "submitted_at": now,
                "yes_flag_count": yes_count,
                "answers": [a.model_dump() for a in data.answers],
            },
            "reports": [],
            "assessment": None,
            "certificate": None,
            "created_at": now,
            "updated_at": now,
        }
        created = await self.exams.insert(exam_doc)

        await self.audit.log(
            user_id=user["id"],
            action="pcma_questionnaire_submitted",
            module="pcma",
            detail=json.dumps({"exam_id": created["id"], "is_minor": data.is_minor, "yes_flags": yes_count}),
        )

        if doctor_doc:
            await self._notify(
                doctor_doc["id"],
                "New PCMA-3 Exam Assigned",
                f"{player_name} submitted their PCMA-3 medical questionnaire and selected you for examination.",
                "SYSTEM",
            )
        else:
            for admin_id in await self._get_club_admin_ids(data.group_id):
                if admin_id != str(user["id"]):
                    await self._notify(
                        admin_id,
                        "PCMA Questionnaire Submitted",
                        f"{player_name} submitted a PCMA-3 questionnaire and needs an approved doctor assigned.",
                        "SYSTEM",
                    )

        return created

    # ---- Doctor Flow ----
    def _ensure_approved_doctor(self, doctor_user: dict) -> None:
        if doctor_user.get("role") != DOCTOR:
            raise ForbiddenError("Only registered doctors can access the Doctor PCMA portal.")
        if doctor_user.get("doctor_status") != "approved":
            status_val = doctor_user.get("doctor_status") or "pending"
            raise ForbiddenError(
                f"Your doctor account is currently '{status_val}'. A Club Admin must approve your credentials first."
            )

    async def get_doctor_exams(self, doctor_user: dict) -> dict:
        if doctor_user.get("role") != DOCTOR:
            raise ForbiddenError("Only registered doctors can access this workspace.")

        doc_status = doctor_user.get("doctor_status") or "pending"
        if doc_status != "approved":
            return {
                "doctor_status": doc_status,
                "exams": [],
            }

        exams = await self.exams.find_many(
            {"doctor_id": doctor_user["id"]},
            sort=[("updated_at", -1)],
        )
        for ex in exams:
            ex["status"] = self._compute_effective_status(ex)
        return {
            "doctor_status": "approved",
            "exams": exams,
        }

    async def get_exam_detail(self, exam_id: str, actor: dict) -> dict:
        exam = await self.exams.find_by_id(exam_id)
        if not exam:
            raise NotFoundError("PCMA exam record not found")

        is_owner_player = str(exam.get("player_id")) == str(actor["id"])
        is_assigned_doctor = actor.get("role") == DOCTOR and str(exam.get("doctor_id")) == str(actor["id"])
        is_admin = self._is_club_admin(actor)

        if not (is_owner_player or is_assigned_doctor or is_admin):
            raise ForbiddenError("You are not authorized to access this PCMA record.")
        if actor.get("role") == DOCTOR and not is_admin:
            self._ensure_approved_doctor(actor)

        await self.audit.log(
            user_id=actor["id"],
            action="pcma_record_viewed",
            module="pcma",
            detail=json.dumps({"exam_id": exam_id, "actor_role": actor.get("role")}),
        )
        exam["status"] = self._compute_effective_status(exam)
        return exam

    async def attach_report(self, exam_id: str, doctor_user: dict, report: PCMAReportAttachmentInput) -> dict:
        self._ensure_approved_doctor(doctor_user)
        exam = await self.exams.find_by_id(exam_id)
        if not exam:
            raise NotFoundError("PCMA exam record not found")
        if str(exam.get("doctor_id")) != str(doctor_user["id"]):
            raise ForbiddenError("You can only upload reports to players assigned to you.")

        reports = list(exam.get("reports") or [])
        reports.append({
            **report.model_dump(),
            "uploaded_by": doctor_user["id"],
            "uploaded_at": utc_now().isoformat(),
        })
        await self.exams.update_by_id(exam_id, {"reports": reports, "updated_at": utc_now()})
        return await self.exams.find_by_id(exam_id)

    async def submit_exam_assessment(self, exam_id: str, doctor_user: dict, data: PCMAExamAssessRequest) -> dict:
        self._ensure_approved_doctor(doctor_user)
        exam = await self.exams.find_by_id(exam_id)
        if not exam:
            raise NotFoundError("PCMA exam record not found")
        if str(exam.get("doctor_id")) != str(doctor_user["id"]):
            raise ForbiddenError("Only the assigned examining doctor can submit this PCMA-3 exam.")

        now = utc_now()
        doctor_name = doctor_user.get("full_name") or doctor_user.get("name") or "Examining Physician"

        existing_reports = list(exam.get("reports") or [])
        new_reports = [
            {**r.model_dump(), "uploaded_by": doctor_user["id"], "uploaded_at": now.isoformat()}
            for r in data.reports
        ]
        merged_reports = existing_reports + new_reports if new_reports else existing_reports

        assessment_payload = {
            "doctor_id": doctor_user["id"],
            "doctor_name": doctor_name,
            "doctor_email": doctor_user.get("email"),
            "doctor_medical_council_id": doctor_user.get("medical_council_id"),
            "doctor_clinic_name": doctor_user.get("clinic_name"),
            "assessed_at": now,
            "vitals": data.vitals.model_dump(),
            "clinical_sections": data.clinical_sections.model_dump(),
            "signature_data_url": data.signature_data_url,
            "doctor_notes": data.doctor_notes,
            "outcome": data.outcome,
            "restrictions": data.restrictions.strip() if data.restrictions else None,
        }

        certificate_payload = None
        if data.outcome in ("Fit", "Fit with restrictions"):
            cert_number = f"PCMA-{now.year}-{uuid.uuid4().hex[:8].upper()}"
            expires_at = now + timedelta(days=data.validity_months * 30)
            certificate_payload = {
                "certificate_number": cert_number,
                "outcome": data.outcome,
                "restrictions": data.restrictions.strip() if data.outcome == "Fit with restrictions" and data.restrictions else None,
                "is_conditional": data.outcome == "Fit with restrictions",
                "issued_at": now,
                "expires_at": expires_at,
                "verification_url": f"/verify-certificate/{cert_number}",
            }

        await self.exams.update_by_id(exam_id, {
            "status": data.outcome,
            "reports": merged_reports,
            "assessment": assessment_payload,
            "certificate": certificate_payload,
            "updated_at": now,
        })

        await self.audit.log(
            user_id=doctor_user["id"],
            action="pcma_exam_certified",
            module="pcma",
            detail=json.dumps({"exam_id": exam_id, "outcome": data.outcome, "certificate_number": certificate_payload["certificate_number"] if certificate_payload else None}),
        )

        # Notify Athlete + Club Admin
        player_id = exam.get("player_id")
        player_name = exam.get("player_name") or "Player"
        if data.outcome == "Not cleared":
            await self._notify(
                player_id,
                "PCMA Result: Not Cleared",
                f"Dr. {doctor_name} marked your PCMA-3 exam as 'Not cleared'. A re-examination is required before competition.",
                "SYSTEM",
            )
        else:
            cert_txt = f" Certificate {certificate_payload['certificate_number']} is ready." if certificate_payload else ""
            await self._notify(
                player_id,
                f"PCMA Cleared: {data.outcome}",
                f"Dr. {doctor_name} completed your PCMA-3 exam ({data.outcome}).{cert_txt}",
                "SYSTEM",
            )

        for admin_id in await self._get_club_admin_ids(exam.get("group_id")):
            if admin_id != str(doctor_user["id"]):
                await self._notify(
                    admin_id,
                    "Player PCMA Exam Completed",
                    f"{player_name} was assessed as '{data.outcome}' by Dr. {doctor_name}.",
                    "SYSTEM",
                )

        updated = await self.exams.find_by_id(exam_id)
        updated["status"] = self._compute_effective_status(updated)
        return updated

    # ---- Club Admin (= Federation Admin) Flow ----
    def _require_club_admin(self, user: dict) -> None:
        if not self._is_club_admin(user):
            raise ForbiddenError("Only Club / Federation Administrators can perform this action.")

    async def get_admin_overview(self, admin_user: dict) -> dict:
        self._require_club_admin(admin_user)
        exams = await self.exams.find_many({})
        all_doctors = await self.users.find_many({"role": DOCTOR, "is_deleted": {"$ne": True}})
        invited_emails = await self._get_admin_invited_doctor_emails(admin_user["id"])
        doctors = [d for d in all_doctors if self._doctor_belongs_to_admin(d, admin_user["id"], invited_emails)]
        disputes = await self.disputes.find_many({"status": "Open"})

        counts = {
            "total_exams": len(exams),
            "fit_count": 0,
            "restricted_count": 0,
            "not_cleared_count": 0,
            "pending_count": 0,
            "expired_count": 0,
            "pending_doctors": sum(1 for d in doctors if (d.get("doctor_status") or "pending") == "pending"),
            "approved_doctors": sum(1 for d in doctors if d.get("doctor_status") == "approved"),
            "open_disputes": len(disputes),
        }
        for ex in exams:
            eff = self._compute_effective_status(ex)
            if eff == "Fit":
                counts["fit_count"] += 1
            elif eff == "Fit with restrictions":
                counts["restricted_count"] += 1
            elif eff == "Not cleared":
                counts["not_cleared_count"] += 1
            elif eff == "Expired":
                counts["expired_count"] += 1
            else:
                counts["pending_count"] += 1
        return counts

    async def invite_doctor(self, admin_user: dict, data: PCMADoctorInviteRequest) -> dict:
        """Invite a doctor by email using the shared doctor assignment email workflow."""
        self._require_club_admin(admin_user)
        email = data.email.strip().lower()
        admin_id = str(admin_user["id"])
        admin_name = admin_user.get("full_name") or admin_user.get("name") or "Club Admin"
        club_label = (data.group_name or admin_user.get("club_name") or "Your Club").strip()
        register_url = f"{get_frontend_url().rstrip('/')}/register?role=doctor&email={quote(email)}&invitedBy={admin_id}"
        now = utc_now()

        existing_user = await self.users.find_active_by_email(email)
        status_val = "invited"
        doctor_id = None
        if existing_user and existing_user.get("role") == DOCTOR:
            status_val = "registered"
            doctor_id = existing_user["id"]
            if not existing_user.get("invited_by_admin_id"):
                await self.users.update_by_id(
                    existing_user["id"],
                    {"invited_by_admin_id": admin_id, "club_name": existing_user.get("club_name") or club_label, "updated_at": now},
                )

        existing_inv = await self.invites.find_one({"email": email, "invited_by_admin_id": admin_id})
        if existing_inv:
            await self.invites.update_by_id(
                existing_inv["id"],
                {"club_name": club_label, "status": status_val, "doctor_id": doctor_id, "updated_at": now},
            )
            inv_id = existing_inv["id"]
        else:
            created = await self.invites.insert({
                "email": email,
                "invited_by_admin_id": admin_id,
                "club_name": club_label,
                "status": status_val,
                "doctor_id": doctor_id,
                "created_at": now,
                "updated_at": now,
            })
            inv_id = created["id"]

        await self.email_service.send_doctor_assignment_email(
            to_email=email,
            group_name=club_label,
            admin_name=admin_name,
            register_url=register_url,
        )
        await self.audit.log(
            user_id=admin_id,
            action="pcma_doctor_invited",
            module="pcma",
            detail=json.dumps({"email": email, "club_name": club_label}),
        )
        return {
            "id": inv_id,
            "email": email,
            "club_name": club_label,
            "status": status_val,
            "register_url": register_url,
            "created_at": now,
        }

    async def list_doctor_invites(self, admin_user: dict) -> list[dict]:
        self._require_club_admin(admin_user)
        admin_id = str(admin_user["id"])
        invs = await self.invites.find_many({"invited_by_admin_id": admin_id}, sort=[("created_at", -1)])
        base_url = get_frontend_url().rstrip("/")
        return [
            {
                "id": inv["id"],
                "email": inv.get("email"),
                "club_name": inv.get("club_name"),
                "status": inv.get("status") or "invited",
                "register_url": f"{base_url}/register?role=doctor&email={quote(inv.get('email') or '')}&invitedBy={admin_id}",
                "created_at": inv.get("created_at"),
            }
            for inv in invs
        ]

    async def list_doctors(self, admin_user: dict) -> list[dict]:
        self._require_club_admin(admin_user)
        docs = await self.users.find_many({"role": DOCTOR, "is_deleted": {"$ne": True}}, sort=[("created_at", -1)])
        invited_emails = await self._get_admin_invited_doctor_emails(admin_user["id"])
        scoped_docs = [d for d in docs if self._doctor_belongs_to_admin(d, admin_user["id"], invited_emails)]
        return [
            {
                "id": d["id"],
                "full_name": d.get("full_name") or "Doctor",
                "email": d.get("email"),
                "phone": d.get("phone"),
                "doctor_status": d.get("doctor_status") or "pending",
                "medical_council_id": d.get("medical_council_id"),
                "specialization": d.get("specialization") or "Sports Medicine",
                "clinic_name": d.get("clinic_name"),
                "approval_notes": d.get("doctor_approval_notes"),
                "created_at": d.get("created_at"),
            }
            for d in scoped_docs
        ]

    async def update_doctor_status(
        self, admin_user: dict, doctor_id: str, data: PCMADoctorApprovalRequest
    ) -> dict:
        self._require_club_admin(admin_user)
        doc = await self.users.find_by_id(doctor_id)
        if not doc or doc.get("role") != DOCTOR:
            raise NotFoundError("Doctor account not found")
        invited_emails = await self._get_admin_invited_doctor_emails(admin_user["id"])
        if not self._doctor_belongs_to_admin(doc, admin_user["id"], invited_emails):
            raise ForbiddenError("You can only approve or reject doctors invited by your club.")

        await self.users.update_by_id(doctor_id, {
            "doctor_status": data.status,
            "doctor_approval_notes": data.notes,
            "doctor_reviewed_by": admin_user["id"],
            "doctor_reviewed_at": utc_now(),
            "updated_at": utc_now(),
        })

        await self.audit.log(
            user_id=admin_user["id"],
            action="pcma_doctor_approval_updated",
            module="pcma",
            detail=json.dumps({"doctor_id": doctor_id, "status": data.status}),
        )

        title = "Doctor Account Approved" if data.status == "approved" else "Doctor Application Updated"
        msg = (
            "Your examining physician credentials have been approved by the Club Admin. You can now conduct digital PCMA-3 exams."
            if data.status == "approved"
            else f"Your doctor registration status was updated to '{data.status}'."
        )
        await self._notify(doctor_id, title, msg, "SYSTEM")

        updated = await self.users.find_by_id(doctor_id)
        return {
            "id": updated["id"],
            "full_name": updated.get("full_name"),
            "email": updated.get("email"),
            "doctor_status": updated.get("doctor_status"),
            "medical_council_id": updated.get("medical_council_id"),
            "specialization": updated.get("specialization"),
            "clinic_name": updated.get("clinic_name"),
        }

    async def list_admin_records(
        self, admin_user: dict, status_filter: str | None = None, search: str | None = None
    ) -> list[dict]:
        self._require_club_admin(admin_user)
        exams = await self.exams.find_many({}, sort=[("created_at", -1)])
        results = []
        q = (search or "").strip().lower()
        for ex in exams:
            eff = self._compute_effective_status(ex)
            ex["status"] = eff
            if status_filter and status_filter != "All" and eff.lower() != status_filter.lower():
                continue
            if q:
                hay = f"{ex.get('player_name','')} {ex.get('player_email','')} {ex.get('doctor_name','')} {(ex.get('certificate') or {}).get('certificate_number','')}".lower()
                if q not in hay:
                    continue
            # Keep admin list summary clean; full clinical notes are read via get_exam_detail
            results.append({
                "id": ex["id"],
                "player_id": ex.get("player_id"),
                "player_name": ex.get("player_name"),
                "player_email": ex.get("player_email"),
                "player_dob": ex.get("player_dob"),
                "is_minor": ex.get("is_minor", False),
                "doctor_id": ex.get("doctor_id"),
                "doctor_name": ex.get("doctor_name"),
                "status": eff,
                "yes_flag_count": (ex.get("questionnaire") or {}).get("yes_flag_count", 0),
                "submitted_at": (ex.get("questionnaire") or {}).get("submitted_at") or ex.get("created_at"),
                "assessed_at": (ex.get("assessment") or {}).get("assessed_at"),
                "restrictions": (ex.get("assessment") or {}).get("restrictions"),
                "certificate": ex.get("certificate"),
                "reports_count": len(ex.get("reports") or []),
            })
        return results

    async def assign_doctor(self, admin_user: dict, exam_id: str, doctor_id: str) -> dict:
        self._require_club_admin(admin_user)
        exam = await self.exams.find_by_id(exam_id)
        if not exam:
            raise NotFoundError("PCMA exam record not found")
        doctor = await self.users.find_by_id(doctor_id)
        if not doctor or doctor.get("role") != DOCTOR or doctor.get("doctor_status") != "approved":
            raise AppException(400, "Doctor must be an approved examining physician.")
        invited_emails = await self._get_admin_invited_doctor_emails(admin_user["id"])
        if not self._doctor_belongs_to_admin(doctor, admin_user["id"], invited_emails):
            raise ForbiddenError("You can only assign doctors invited by your club.")

        await self.exams.update_by_id(exam_id, {
            "doctor_id": doctor["id"],
            "doctor_name": doctor.get("full_name"),
            "doctor_email": doctor.get("email"),
            "status": "Awaiting Exam" if exam.get("status") == "Questionnaire Submitted" else exam.get("status"),
            "updated_at": utc_now(),
        })

        await self._notify(
            doctor["id"],
            "PCMA Exam Assigned",
            f"Club Admin assigned {exam.get('player_name', 'an athlete')} to you for a PCMA-3 examination.",
            "SYSTEM",
        )
        await self._notify(
            exam.get("player_id"),
            "Examining Doctor Assigned",
            f"Dr. {doctor.get('full_name', 'Medical Officer')} has been assigned for your PCMA-3 medical checkup.",
            "SYSTEM",
        )
        return await self.exams.find_by_id(exam_id)

    # ---- Disputes ----
    async def create_dispute(self, player_user: dict, data: PCMADisputeCreateRequest) -> dict:
        exam = await self.exams.find_by_id(data.exam_id)
        if not exam:
            raise NotFoundError("PCMA exam record not found")
        if str(exam.get("player_id")) != str(player_user["id"]) and not self._is_club_admin(player_user):
            raise ForbiddenError("You can only raise a dispute for your own exam.")

        doc = {
            "exam_id": data.exam_id,
            "player_id": exam.get("player_id"),
            "player_name": exam.get("player_name"),
            "doctor_id": exam.get("doctor_id"),
            "doctor_name": exam.get("doctor_name"),
            "exam_outcome": exam.get("status"),
            "reason": data.reason.strip(),
            "status": "Open",
            "resolution_notes": None,
            "action": None,
            "created_at": utc_now(),
            "updated_at": utc_now(),
        }
        created = await self.disputes.insert(doc)
        for admin_id in await self._get_club_admin_ids(exam.get("group_id")):
            await self._notify(
                admin_id,
                "PCMA Re-Evaluation Requested",
                f"{exam.get('player_name', 'An athlete')} raised a PCMA dispute: {data.reason[:80]}",
                "SYSTEM",
            )
        return created

    async def list_disputes(self, admin_user: dict) -> list[dict]:
        self._require_club_admin(admin_user)
        return await self.disputes.find_many({}, sort=[("created_at", -1)])

    async def resolve_dispute(
        self, admin_user: dict, dispute_id: str, data: PCMADisputeResolveRequest
    ) -> dict:
        self._require_club_admin(admin_user)
        dispute = await self.disputes.find_by_id(dispute_id)
        if not dispute:
            raise NotFoundError("Dispute not found")

        await self.disputes.update_by_id(dispute_id, {
            "status": "Resolved",
            "action": data.action,
            "resolution_notes": data.resolution_notes.strip(),
            "resolved_by": admin_user["id"],
            "resolved_at": utc_now(),
            "updated_at": utc_now(),
        })
        if data.action == "re_eval_requested" and dispute.get("exam_id"):
            await self.exams.update_by_id(dispute["exam_id"], {
                "status": "Awaiting Exam",
                "updated_at": utc_now(),
            })

        await self._notify(
            dispute.get("player_id"),
            "PCMA Dispute Resolved",
            f"Club Admin reviewed your PCMA request ({data.action.replace('_', ' ')}): {data.resolution_notes}",
            "SYSTEM",
        )
        return await self.disputes.find_by_id(dispute_id)

    # ---- Certificates & Public Verification (Privacy Strict) ----
    async def get_certificate_pdf_bytes(self, certificate_number: str, actor: dict) -> bytes:
        exam = await self.exams.find_one({"certificate.certificate_number": certificate_number})
        if not exam:
            raise NotFoundError("Certificate not found")

        is_owner = str(exam.get("player_id")) == str(actor["id"])
        is_doc = actor.get("role") == DOCTOR and str(exam.get("doctor_id")) == str(actor["id"])
        if not (is_owner or is_doc or self._is_club_admin(actor)):
            raise ForbiddenError("You are not authorized to download this medical certificate.")

        verify_url = f"{get_frontend_url().rstrip('/')}/verify-certificate/{certificate_number}"
        return generate_pcma_certificate_pdf(exam, verify_url)

    async def verify_public_certificate(self, certificate_number: str) -> dict:
        """Public read-only verifier (N6): status + validity ONLY, never clinical answers/reports."""
        exam = await self.exams.find_one({"certificate.certificate_number": certificate_number})
        if not exam:
            raise NotFoundError("Medical clearance certificate not found or invalid")

        cert = exam.get("certificate") or {}
        outcome = cert.get("outcome") or exam.get("status") or "Fit"
        expires_at = _to_utc(cert.get("expires_at"))
        is_expired = bool(expires_at and expires_at < utc_now())
        is_valid = (outcome in ("Fit", "Fit with restrictions")) and not is_expired

        await self.audit.log(
            user_id="public_qr_verifier",
            action="pcma_qr_verified",
            module="pcma",
            detail=json.dumps({"certificate_number": certificate_number, "is_valid": is_valid}),
        )

        return {
            "certificate_number": cert.get("certificate_number") or certificate_number,
            "player_name": exam.get("player_name") or "Athlete",
            "outcome": outcome,
            "is_conditional": outcome == "Fit with restrictions",
            "restrictions": cert.get("restrictions") if outcome == "Fit with restrictions" else None,
            "status": "Expired" if is_expired else outcome,
            "is_valid": is_valid,
            "issued_at": cert.get("issued_at"),
            "expires_at": cert.get("expires_at"),
            "verification_url": cert.get("verification_url"),
        }
