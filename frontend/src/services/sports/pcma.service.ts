import { apiClient } from "@/services/api-client";

export interface PCMAQuestion {
  id: string;
  number: number;
  section: string;
  text: string;
}

export interface PCMAQuestionAnswerInput {
  question_id: string;
  answer: "Yes" | "No";
  explanation?: string;
  occurrence_date?: string;
}

export interface PCMAQuestionAnswer {
  questionId: string;
  answer: "Yes" | "No";
  explanation?: string;
  occurrenceDate?: string;
}

export interface ApprovedDoctor {
  id: string;
  fullName: string;
  email: string;
  medicalCouncilId?: string;
  specialization?: string;
  clinicName?: string;
}

export interface PCMAVitals {
  bpSystolic: number;
  bpDiastolic: number;
  heartRateBpm: number;
  heightCm?: number | null;
  weightKg?: number | null;
}

export interface PCMAVitalsInput {
  bp_systolic: number;
  bp_diastolic: number;
  heart_rate_bpm: number;
  height_cm?: number | null;
  weight_kg?: number | null;
}

export interface PCMAClinicalSection {
  status: "Normal" | "Abnormal" | "Not Done";
  notes?: string;
}

export interface PCMAClinicalSections {
  heent: PCMAClinicalSection;
  skin: PCMAClinicalSection;
  heart: PCMAClinicalSection;
  lungs: PCMAClinicalSection;
  abdomen: PCMAClinicalSection;
  musculoskeletal: PCMAClinicalSection;
  ecg: PCMAClinicalSection;
  echo: PCMAClinicalSection;
}

export interface PCMAReportAttachmentInput {
  title: string;
  category: "ECG" | "Echo" | "Lab" | "Other";
  file_url: string;
  file_id?: string;
}

export interface PCMAReportAttachment {
  title: string;
  category: "ECG" | "Echo" | "Lab" | "Other";
  fileUrl: string;
  fileId?: string;
  uploadedAt?: string;
}

export interface PCMAExamRecord {
  id: string;
  playerId: string;
  playerName: string;
  playerEmail?: string;
  playerDob?: string;
  isMinor?: boolean;
  guardian?: {
    name?: string;
    relation?: string;
    phone?: string;
    signature?: string;
  };
  doctorId?: string | null;
  doctorName?: string | null;
  doctorEmail?: string | null;
  status: "Questionnaire Submitted" | "Awaiting Exam" | "Fit" | "Fit with restrictions" | "Not cleared" | "Expired";
  questionnaire?: {
    formRef?: string;
    submittedAt?: string;
    yesFlagCount?: number;
    answers?: PCMAQuestionAnswer[];
  };
  reports?: PCMAReportAttachment[];
  assessment?: {
    doctorName?: string;
    doctorMedicalCouncilId?: string;
    assessedAt?: string;
    vitals?: PCMAVitals;
    clinicalSections?: PCMAClinicalSections;
    signatureDataUrl?: string;
    doctorNotes?: string;
    outcome?: "Fit" | "Fit with restrictions" | "Not cleared";
    restrictions?: string | null;
  } | null;
  certificate?: {
    certificateNumber: string;
    outcome: string;
    restrictions?: string | null;
    isConditional?: boolean;
    issuedAt: string;
    expiresAt: string;
    verificationUrl?: string;
  } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PCMAAdminOverview {
  totalExams?: number;
  fitCount?: number;
  restrictedCount?: number;
  notClearedCount?: number;
  pendingCount?: number;
  expiredCount?: number;
  pendingDoctors?: number;
  approvedDoctors?: number;
  openDisputes?: number;
}

export interface PCMAAdminDoctor {
  id: string;
  fullName: string;
  email?: string;
  phone?: string;
  doctorStatus: "pending" | "approved" | "rejected";
  medicalCouncilId?: string;
  specialization?: string;
  clinicName?: string;
  approvalNotes?: string;
  createdAt?: string;
}

export interface PCMAAdminRecord {
  id: string;
  playerId?: string;
  playerName?: string;
  playerEmail?: string;
  playerDob?: string;
  isMinor?: boolean;
  doctorId?: string | null;
  doctorName?: string | null;
  status: PCMAExamRecord["status"];
  yesFlagCount: number;
  submittedAt?: string;
  assessedAt?: string;
  restrictions?: string | null;
  certificate?: PCMAExamRecord["certificate"];
  reportsCount?: number;
}

export interface PCMADoctorInvite {
  id: string;
  email: string;
  clubName?: string;
  status: string;
  registerUrl: string;
  createdAt?: string;
}

export interface PCMADispute {
  id: string;
  examId: string;
  playerId?: string;
  playerName?: string;
  doctorId?: string;
  doctorName?: string;
  examOutcome?: string;
  reason: string;
  status: string;
  resolutionNotes?: string | null;
  action?: string | null;
  createdAt?: string;
}

export const pcmaService = {
  getQuestions: async (): Promise<PCMAQuestion[]> => {
    const { data } = await apiClient.get("/api/v1/pcma/questions");
    return data?.data?.items || [];
  },

  listApprovedDoctors: async (): Promise<ApprovedDoctor[]> => {
    const { data } = await apiClient.get("/api/v1/pcma/doctors/approved");
    return data?.data?.items || [];
  },

  // Player
  getMyExams: async (): Promise<PCMAExamRecord[]> => {
    const { data } = await apiClient.get("/api/v1/pcma/my-exams");
    return data?.data?.items || [];
  },

  submitQuestionnaire: async (payload: {
    group_id?: string | null;
    doctor_id?: string | null;
    player_dob: string;
    is_minor: boolean;
    guardian_name?: string;
    guardian_relation?: string;
    guardian_phone?: string;
    guardian_signature?: string;
    dpdp_consent: boolean;
    answers: PCMAQuestionAnswerInput[];
  }): Promise<PCMAExamRecord> => {
    const { data } = await apiClient.post("/api/v1/pcma/questionnaire", payload);
    return data?.data;
  },

  createDispute: async (payload: { exam_id: string; reason: string }) => {
    const { data } = await apiClient.post("/api/v1/pcma/disputes", payload);
    return data?.data;
  },

  // Doctor
  getDoctorExams: async (): Promise<{ doctorStatus: string; exams: PCMAExamRecord[] }> => {
    const { data } = await apiClient.get("/api/v1/pcma/doctor/exams");
    return data?.data || { doctorStatus: "pending", exams: [] };
  },

  getExamDetail: async (examId: string): Promise<PCMAExamRecord> => {
    const { data } = await apiClient.get(`/api/v1/pcma/doctor/exams/${examId}`);
    return data?.data;
  },

  attachReport: async (examId: string, payload: PCMAReportAttachmentInput): Promise<PCMAExamRecord> => {
    const { data } = await apiClient.post(`/api/v1/pcma/doctor/exams/${examId}/reports`, payload);
    return data?.data;
  },

  submitAssessment: async (
    examId: string,
    payload: {
      vitals: PCMAVitalsInput;
      clinical_sections: PCMAClinicalSections;
      reports?: PCMAReportAttachmentInput[];
      signature_data_url: string;
      doctor_notes?: string;
      outcome: "Fit" | "Fit with restrictions" | "Not cleared";
      restrictions?: string;
      validity_months: number;
    }
  ): Promise<PCMAExamRecord> => {
    const { data } = await apiClient.post(`/api/v1/pcma/doctor/exams/${examId}/assess`, payload);
    return data?.data;
  },

  // Club Admin (= Federation Admin)
  getAdminOverview: async (): Promise<PCMAAdminOverview> => {
    const { data } = await apiClient.get("/api/v1/pcma/admin/overview");
    return data?.data || {};
  },

  listAdminDoctors: async (): Promise<PCMAAdminDoctor[]> => {
    const { data } = await apiClient.get("/api/v1/pcma/admin/doctors");
    return data?.data?.items || [];
  },

  listDoctorInvites: async (): Promise<PCMADoctorInvite[]> => {
    const { data } = await apiClient.get("/api/v1/pcma/admin/doctors/invites");
    return data?.data?.items || [];
  },

  inviteDoctor: async (email: string, groupName?: string): Promise<PCMADoctorInvite> => {
    const { data } = await apiClient.post("/api/v1/pcma/admin/doctors/invite", {
      email,
      group_name: groupName,
    });
    return data?.data;
  },

  updateDoctorStatus: async (doctorId: string, status: "approved" | "rejected" | "pending", notes?: string) => {
    const { data } = await apiClient.patch(`/api/v1/pcma/admin/doctors/${doctorId}/status`, { status, notes });
    return data?.data;
  },

  listAdminRecords: async (params?: { status?: string; search?: string }): Promise<PCMAAdminRecord[]> => {
    const { data } = await apiClient.get("/api/v1/pcma/admin/records", { params });
    return data?.data?.items || [];
  },

  assignDoctor: async (examId: string, doctorId: string) => {
    const { data } = await apiClient.patch(`/api/v1/pcma/admin/records/${examId}/assign-doctor`, { doctor_id: doctorId });
    return data?.data;
  },

  listDisputes: async (): Promise<PCMADispute[]> => {
    const { data } = await apiClient.get("/api/v1/pcma/admin/disputes");
    return data?.data?.items || [];
  },

  resolveDispute: async (
    disputeId: string,
    payload: { action: "re_eval_requested" | "upheld" | "dismissed"; resolution_notes: string }
  ) => {
    const { data } = await apiClient.patch(`/api/v1/pcma/admin/disputes/${disputeId}`, payload);
    return data?.data;
  },

  // Certificate PDF & Public Verification
  downloadCertificatePdf: async (certificateNumber: string) => {
    const response = await apiClient.get(`/api/v1/pcma/certificates/${certificateNumber}/pdf`, {
      responseType: "blob",
    });
    const blob = new Blob([response.data], { type: "application/pdf" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${certificateNumber}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  verifyPublicCertificate: async (certificateNumber: string) => {
    const { data } = await apiClient.get(`/api/v1/pcma/verify/${certificateNumber}`);
    return data?.data;
  },
};
