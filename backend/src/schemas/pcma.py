"""Pydantic schemas for Digital PCMA (AIFF PCMA-3 Annexure I)."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator
from pydantic.alias_generators import to_camel

from src.constants.pcma_questions import PCMA_3_QUESTION_IDS


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class PCMAQuestionnaireAnswerItem(CamelModel):
    question_id: str
    answer: Literal["Yes", "No"]
    explanation: str | None = None
    occurrence_date: str | None = None

    @model_validator(mode="after")
    def validate_yes_details(self):
        if self.question_id not in PCMA_3_QUESTION_IDS:
            raise ValueError(f"Unknown PCMA-3 question_id: {self.question_id}")
        if self.answer == "Yes":
            if not (self.explanation or "").strip():
                raise ValueError(f"Question {self.question_id} answered 'Yes' requires an explanation.")
            if not (self.occurrence_date or "").strip():
                raise ValueError(f"Question {self.question_id} answered 'Yes' requires a date.")
        return self


class PCMAQuestionnaireSubmit(CamelModel):
    group_id: str | None = None
    doctor_id: str | None = None
    player_dob: str = Field(min_length=4, max_length=32)
    is_minor: bool = False
    guardian_name: str | None = None
    guardian_relation: str | None = None
    guardian_phone: str | None = None
    guardian_signature: str | None = None
    dpdp_consent: bool
    answers: list[PCMAQuestionnaireAnswerItem]

    @model_validator(mode="after")
    def validate_completeness_and_consents(self):
        if not self.dpdp_consent:
            raise ValueError("Explicit medical data consent (DPDP Act) is required to submit.")
        answered_ids = {item.question_id for item in self.answers}
        missing = PCMA_3_QUESTION_IDS - answered_ids
        if missing:
            raise ValueError(f"All 28 PCMA-3 questions must be answered. Missing: {len(missing)} question(s).")
        if self.is_minor:
            if not (self.guardian_name or "").strip():
                raise ValueError("Parent/guardian name is required for athletes under 18.")
            if not (self.guardian_signature or "").strip():
                raise ValueError("Parent/guardian consent signature is required for athletes under 18.")
        return self


class PCMAVitalsInput(CamelModel):
    bp_systolic: int = Field(ge=60, le=260, default=120)
    bp_diastolic: int = Field(ge=30, le=160, default=80)
    heart_rate_bpm: int = Field(ge=30, le=220, default=68)
    height_cm: float | None = Field(default=None, ge=80, le=250)
    weight_kg: float | None = Field(default=None, ge=20, le=250)


class PCMAClinicalSectionFinding(CamelModel):
    status: Literal["Normal", "Abnormal", "Not Done"] = "Normal"
    notes: str | None = None


class PCMAClinicalSectionsInput(CamelModel):
    heent: PCMAClinicalSectionFinding = Field(default_factory=PCMAClinicalSectionFinding)
    skin: PCMAClinicalSectionFinding = Field(default_factory=PCMAClinicalSectionFinding)
    heart: PCMAClinicalSectionFinding = Field(default_factory=PCMAClinicalSectionFinding)
    lungs: PCMAClinicalSectionFinding = Field(default_factory=PCMAClinicalSectionFinding)
    abdomen: PCMAClinicalSectionFinding = Field(default_factory=PCMAClinicalSectionFinding)
    musculoskeletal: PCMAClinicalSectionFinding = Field(default_factory=PCMAClinicalSectionFinding)
    ecg: PCMAClinicalSectionFinding = Field(default_factory=PCMAClinicalSectionFinding)
    echo: PCMAClinicalSectionFinding = Field(default_factory=lambda: PCMAClinicalSectionFinding(status="Not Done"))


class PCMAReportAttachmentInput(CamelModel):
    title: str = Field(min_length=1, max_length=150)
    category: Literal["ECG", "Echo", "Lab", "Other"] = "ECG"
    file_url: str
    file_id: str | None = None


class PCMAExamAssessRequest(CamelModel):
    vitals: PCMAVitalsInput
    clinical_sections: PCMAClinicalSectionsInput
    reports: list[PCMAReportAttachmentInput] = []
    signature_data_url: str = Field(min_length=5)
    doctor_notes: str | None = None
    outcome: Literal["Fit", "Fit with restrictions", "Not cleared"]
    restrictions: str | None = None
    validity_months: int = Field(default=12, ge=1, le=24)

    @model_validator(mode="after")
    def validate_restrictions(self):
        if self.outcome == "Fit with restrictions" and not (self.restrictions or "").strip():
            raise ValueError("Restriction details are required when selecting 'Fit with restrictions'.")
        return self


class PCMADoctorApprovalRequest(CamelModel):
    status: Literal["approved", "rejected", "pending"]
    notes: str | None = None


class PCMADoctorInviteRequest(CamelModel):
    email: EmailStr
    group_name: str | None = None


class PCMAAssignDoctorRequest(CamelModel):
    doctor_id: str


class PCMADisputeCreateRequest(CamelModel):
    exam_id: str
    reason: str = Field(min_length=5, max_length=1000)


class PCMADisputeResolveRequest(CamelModel):
    action: Literal["re_eval_requested", "upheld", "dismissed"]
    resolution_notes: str = Field(min_length=3, max_length=1000)
