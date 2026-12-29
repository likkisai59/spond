"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileText,
  Stethoscope,
  Upload,
} from "lucide-react";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/shared/card";
import { EmptyCard } from "@/components/cards";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks";
import { apiClient } from "@/services/api-client";
import { useAppDispatch } from "@/store/hooks";
import { notificationAdded } from "@/store/slices/notification-slice";
import {
  pcmaService,
  type PCMAClinicalSections,
  type PCMAExamRecord,
  type PCMAQuestion,
  type PCMAReportAttachment,
  type PCMAReportAttachmentInput,
} from "@/services/sports/pcma.service";
import { ROUTES } from "@/constants";
import { formatDate } from "@/utils/date";
import { SignaturePad } from "../components/pcma/signature-pad";
import { PCMAStatusPill } from "../components/pcma/certificate-preview";

const CLINICAL_SYSTEMS: { key: keyof PCMAClinicalSections; label: string }[] = [
  { key: "heent", label: "HEENT (Head, Eyes, Ears, Nose, Throat)" },
  { key: "skin", label: "Skin" },
  { key: "heart", label: "Heart / Cardiovascular Auscultation" },
  { key: "lungs", label: "Lungs / Respiratory" },
  { key: "abdomen", label: "Abdomen" },
  { key: "musculoskeletal", label: "Musculoskeletal" },
  { key: "ecg", label: "12-Lead ECG" },
  { key: "echo", label: "Echocardiogram (Echo)" },
];

const DEFAULT_CLINICAL_SECTIONS = (): PCMAClinicalSections => ({
  heent: { status: "Normal", notes: "" },
  skin: { status: "Normal", notes: "" },
  heart: { status: "Normal", notes: "" },
  lungs: { status: "Normal", notes: "" },
  abdomen: { status: "Normal", notes: "" },
  musculoskeletal: { status: "Normal", notes: "" },
  ecg: { status: "Normal", notes: "" },
  echo: { status: "Not Done", notes: "" },
});

export function PCMADoctorPage() {
  const { user } = useAuth();
  const dispatch = useAppDispatch();

  const [doctorStatus, setDoctorStatus] = React.useState<string>(user?.doctorStatus || user?.doctor_status || "pending");
  const [exams, setExams] = React.useState<PCMAExamRecord[]>([]);
  const [questions, setQuestions] = React.useState<PCMAQuestion[]>([]);
  const [loading, setLoading] = React.useState(true);

  // Active exam modal state
  const [activeExam, setActiveExam] = React.useState<PCMAExamRecord | null>(null);
  const [bpSystolic, setBpSystolic] = React.useState(120);
  const [bpDiastolic, setBpDiastolic] = React.useState(80);
  const [heartRate, setHeartRate] = React.useState(68);
  const [heightCm, setHeightCm] = React.useState("175");
  const [weightKg, setWeightKg] = React.useState("70");
  const [sections, setSections] = React.useState<PCMAClinicalSections>(DEFAULT_CLINICAL_SECTIONS());
  const [reports, setReports] = React.useState<PCMAReportAttachment[]>([]);
  const [reportCategory, setReportCategory] = React.useState<"ECG" | "Echo" | "Lab" | "Other">("ECG");
  const [uploadingReport, setUploadingReport] = React.useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = React.useState("");
  const [outcome, setOutcome] = React.useState<"Fit" | "Fit with restrictions" | "Not cleared">("Fit");
  const [restrictions, setRestrictions] = React.useState("");
  const [doctorNotes, setDoctorNotes] = React.useState("");
  const [validityMonths, setValidityMonths] = React.useState(12);
  const [saving, setSaving] = React.useState(false);

  const loadWorkspace = React.useCallback(async () => {
    setLoading(true);
    try {
      const [res, qs] = await Promise.all([
        pcmaService.getDoctorExams(),
        pcmaService.getQuestions(),
      ]);
      setDoctorStatus(res.doctorStatus);
      setExams(res.exams || []);
      setQuestions(qs);
    } catch {
      // handled cleanly in UI
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const openExamModal = async (exam: PCMAExamRecord) => {
    try {
      const detail = await pcmaService.getExamDetail(exam.id);
      setActiveExam(detail);
      setReports(detail.reports || []);
      const existing = detail.assessment;
      setBpSystolic(existing?.vitals?.bpSystolic ?? 120);
      setBpDiastolic(existing?.vitals?.bpDiastolic ?? 80);
      setHeartRate(existing?.vitals?.heartRateBpm ?? 68);
      setHeightCm(existing?.vitals?.heightCm != null ? String(existing.vitals.heightCm) : "175");
      setWeightKg(existing?.vitals?.weightKg != null ? String(existing.vitals.weightKg) : "70");
      setSections(existing?.clinicalSections ?? DEFAULT_CLINICAL_SECTIONS());
      setSignatureDataUrl("");
      setOutcome(existing?.outcome ?? "Fit");
      setRestrictions(existing?.restrictions ?? "");
      setDoctorNotes(existing?.doctorNotes ?? "");
      setValidityMonths(12);
      if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      dispatch(notificationAdded({ title: "Error", message: err?.message || "Could not load exam record.", variant: "error" }));
    }
  };

  const handleUploadReport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeExam) return;

    setUploadingReport(true);
    try {
      const formData = new FormData();
      formData.append("module", "pcma");
      formData.append("module_id", activeExam.id);
      formData.append("folder", "PCMA Reports");
      formData.append("file", file);

      const uploadRes = await apiClient.post("/api/v1/files/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const uploaded = uploadRes?.data?.data || {};
      const newRepInput: PCMAReportAttachmentInput = {
        title: file.name,
        category: reportCategory,
        file_url: uploaded.fileUrl || uploaded.file_url || "",
        file_id: uploaded.id,
      };
      const updated = await pcmaService.attachReport(activeExam.id, newRepInput);
      setReports(
        updated.reports || [
          ...reports,
          { title: file.name, category: reportCategory, fileUrl: newRepInput.file_url, fileId: newRepInput.file_id },
        ]
      );
      dispatch(notificationAdded({ title: "Report Uploaded", message: `${file.name} attached (${reportCategory}).`, variant: "success" }));
    } catch (err: any) {
      dispatch(notificationAdded({ title: "Upload Failed", message: err?.message || "Could not upload medical report.", variant: "error" }));
    } finally {
      setUploadingReport(false);
    }
  };

  const handleSubmitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam) return;
    if (!signatureDataUrl) {
      dispatch(notificationAdded({ title: "Signature Required", message: "Please draw your digital signature before certifying.", variant: "error" }));
      return;
    }
    if (outcome === "Fit with restrictions" && !restrictions.trim()) {
      dispatch(notificationAdded({ title: "Restrictions Required", message: "Specify the play restrictions for 'Fit with restrictions'.", variant: "error" }));
      return;
    }

    setSaving(true);
    try {
      await pcmaService.submitAssessment(activeExam.id, {
        vitals: {
          bp_systolic: Number(bpSystolic),
          bp_diastolic: Number(bpDiastolic),
          heart_rate_bpm: Number(heartRate),
          height_cm: heightCm ? Number(heightCm) : null,
          weight_kg: weightKg ? Number(weightKg) : null,
        },
        clinical_sections: sections,
        reports: reports.map((r) => ({
          title: r.title,
          category: r.category,
          file_url: r.fileUrl,
          file_id: r.fileId,
        })),
        signature_data_url: signatureDataUrl,
        doctor_notes: doctorNotes.trim() || undefined,
        outcome,
        restrictions: outcome === "Fit with restrictions" ? restrictions.trim() : undefined,
        validity_months: Number(validityMonths),
      });
      dispatch(
        notificationAdded({
          title: "PCMA-3 Assessment Signed",
          message: `${activeExam.playerName} marked as '${outcome}'.`,
          variant: "success",
        })
      );
      setActiveExam(null);
      await loadWorkspace();
    } catch (err: any) {
      dispatch(notificationAdded({ title: "Assessment Failed", message: err?.message || "Could not submit clinical assessment.", variant: "error" }));
    } finally {
      setSaving(false);
    }
  };

  const questionMap = React.useMemo(
    () => Object.fromEntries(questions.map((q) => [q.id, q])),
    [questions]
  );

  if (activeExam) {
    const yesFlags = (activeExam.questionnaire?.answers || []).filter((a) => a.answer === "Yes");

    return (
      <PageContainer as="main" className="max-w-6xl">
        <Breadcrumb
          items={[
            { label: "Home", href: ROUTES.HOME },
            { label: "Sports", href: ROUTES.SPORTS },
            { label: "Doctor PCMA Portal", href: ROUTES.SPORTS_PCMA_DOCTOR },
            { label: `Exam — ${activeExam.playerName}` },
          ]}
          className="mb-4"
        />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight">
                Digital PCMA-3 Exam — {activeExam.playerName}
              </h1>
              <PCMAStatusPill status={activeExam.status} />
            </div>
            <p className="text-xs text-muted-foreground">
              DOB: {activeExam.playerDob || "N/A"} {activeExam.isMinor ? "(Minor)" : ""} · Submitted{" "}
              {activeExam.createdAt ? formatDate(activeExam.createdAt) : ""} · AIFF PCMA-3 (Annexure I)
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setActiveExam(null)}>
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Back to Athlete Queue
          </Button>
        </div>

        <form onSubmit={handleSubmitExam} className="mt-6 space-y-6">
          {/* 1. Questionnaire Flags Summary */}
          <Card className="p-6 space-y-4">
            <h2 className="border-b border-border pb-3 text-xs font-extrabold uppercase tracking-wider text-accent">
              Pre-Exam 28-Question Summary ({activeExam.questionnaire?.yesFlagCount ?? 0} Yes Flags)
            </h2>
            {yesFlags.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> All 28 AIFF PCMA-3 screening questions answered &quot;No&quot;.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {yesFlags.map((flag) => (
                  <div key={flag.questionId} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1">
                    <p className="font-bold leading-snug">
                      Q{questionMap[flag.questionId]?.number}: {questionMap[flag.questionId]?.text || flag.questionId}
                    </p>
                    <p className="text-muted-foreground">
                      <strong>Explanation:</strong> {flag.explanation} · <strong>Date:</strong> {flag.occurrenceDate}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {activeExam.isMinor && activeExam.guardian ? (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                Minor Consent Recorded: {activeExam.guardian.name} ({activeExam.guardian.relation})
              </p>
            ) : null}
          </Card>

          {/* 2. Physical Vitals */}
          <Card className="p-6 space-y-4">
            <h2 className="border-b border-border pb-3 text-xs font-extrabold uppercase tracking-wider text-accent">
              Physical Vitals
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">BP Systolic (mmHg)</label>
                <Input type="number" className="h-10" value={bpSystolic} onChange={(e) => setBpSystolic(Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">BP Diastolic (mmHg)</label>
                <Input type="number" className="h-10" value={bpDiastolic} onChange={(e) => setBpDiastolic(Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">Heart Rate (bpm)</label>
                <Input type="number" className="h-10" value={heartRate} onChange={(e) => setHeartRate(Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">Height (cm)</label>
                <Input type="number" className="h-10" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">Weight (kg)</label>
                <Input type="number" className="h-10" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
              </div>
            </div>
          </Card>

          {/* 3. 8 Clinical Exam Sections */}
          <Card className="p-6 space-y-4">
            <h2 className="border-b border-border pb-3 text-xs font-extrabold uppercase tracking-wider text-accent">
              Digital PCMA-3 Clinical Examination
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {CLINICAL_SYSTEMS.map((sys) => {
                const finding = sections[sys.key];
                return (
                  <div
                    key={sys.key}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background/60 p-4"
                  >
                    <div className="flex min-h-[36px] items-center justify-between gap-3">
                      <span className="text-xs font-bold leading-snug">{sys.label}</span>
                      <select
                        value={finding.status}
                        onChange={(e) =>
                          setSections((prev) => ({
                            ...prev,
                            [sys.key]: { ...prev[sys.key], status: e.target.value as "Normal" | "Abnormal" | "Not Done" },
                          }))
                        }
                        className="h-9 w-32 shrink-0 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold"
                      >
                        <option value="Normal">Normal</option>
                        <option value="Abnormal">Abnormal</option>
                        <option value="Not Done">Not Done</option>
                      </select>
                    </div>
                    <Input
                      value={finding.notes || ""}
                      onChange={(e) =>
                        setSections((prev) => ({
                          ...prev,
                          [sys.key]: { ...prev[sys.key], notes: e.target.value },
                        }))
                      }
                      placeholder="Clinical findings / notes (optional)"
                      className="h-9 text-xs"
                    />
                  </div>
                );
              })}
            </div>
          </Card>

          {/* 4. Upload ECG / Echo / Lab Reports */}
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-accent">
                Supporting Reports (ECG / Echo / Labs)
              </h2>
              <div className="flex items-center gap-3">
                <select
                  value={reportCategory}
                  onChange={(e) => setReportCategory(e.target.value as "ECG" | "Echo" | "Lab" | "Other")}
                  className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-semibold"
                >
                  <option value="ECG">ECG</option>
                  <option value="Echo">Echo</option>
                  <option value="Lab">Lab</option>
                  <option value="Other">Other</option>
                </select>
                <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-muted px-3.5 text-xs font-bold hover:bg-muted/80">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingReport ? "Uploading..." : "Upload File"}</span>
                  <input type="file" className="hidden" onChange={handleUploadReport} disabled={uploadingReport} />
                </label>
              </div>
            </div>
            {reports.length === 0 ? (
              <p className="text-xs text-muted-foreground">No reports attached yet.</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {reports.map((r, i) => (
                  <a
                    key={`${r.fileUrl}-${i}`}
                    href={r.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    <FileText className="h-3.5 w-3.5 text-accent" />
                    [{r.category}] {r.title}
                  </a>
                ))}
              </div>
            )}
          </Card>

          {/* 5. Outcome, Restrictions, & Digital Signature */}
          <Card className="p-6 space-y-5">
            <h2 className="border-b border-border pb-3 text-xs font-extrabold uppercase tracking-wider text-accent">
              Clearance Outcome & Digital Signature
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {(["Fit", "Fit with restrictions", "Not cleared"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOutcome(opt)}
                  className={`rounded-xl border p-4 text-left text-xs font-bold transition-all ${outcome === opt
                      ? opt === "Not cleared"
                        ? "border-destructive bg-destructive/10 text-destructive"
                        : opt === "Fit with restrictions"
                          ? "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          : "border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "border-border bg-background text-muted-foreground hover:bg-muted"
                    }`}
                >
                  {opt}
                  <span className="block font-normal text-[11px] opacity-80 mt-1">
                    {opt === "Fit"
                      ? "Full clearance PDF + QR"
                      : opt === "Fit with restrictions"
                        ? "Conditional PDF + QR"
                        : "No certificate issued"}
                  </span>
                </button>
              ))}
            </div>

            {outcome === "Fit with restrictions" ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-amber-700 dark:text-amber-300">
                  Restrictions / Conditions *
                </label>
                <Input
                  className="h-10"
                  value={restrictions}
                  onChange={(e) => setRestrictions(e.target.value)}
                  placeholder="e.g. Non-contact training only; follow-up Echo in 4 weeks"
                  required
                />
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">Clinical Summary Notes</label>
                <Input
                  className="h-10"
                  value={doctorNotes}
                  onChange={(e) => setDoctorNotes(e.target.value)}
                  placeholder="Optional clinical remarks"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">Validity Period</label>
                <select
                  value={validityMonths}
                  onChange={(e) => setValidityMonths(Number(e.target.value))}
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value={6}>6 Months</option>
                  <option value={12}>12 Months (Standard)</option>
                  <option value={24}>24 Months</option>
                </select>
              </div>
            </div>

            <SignaturePad
              label="Examining Physician Digital Signature *"
              value={signatureDataUrl}
              onChange={setSignatureDataUrl}
            />

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
              <Button type="button" variant="outline" onClick={() => setActiveExam(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" disabled={saving}>
                {saving ? "Signing & Issuing..." : "Sign & Submit Assessment"}
              </Button>
            </div>
          </Card>
        </form>
      </PageContainer>
    );
  }

  return (
    <PageContainer as="main" className="max-w-6xl">
      <Breadcrumb
        items={[
          { label: "Home", href: ROUTES.HOME },
          { label: "Sports", href: ROUTES.SPORTS },
          { label: "Doctor PCMA Portal" },
        ]}
        className="mb-4"
      />

      <PageHeader
        title="Examining Physician PCMA Portal"
        description="Review athlete PCMA-3 questionnaires, log clinical findings, upload ECG/Echo/lab reports, and digitally sign clearances."
      />

      {loading ? (
        <Card className="mt-6 p-8 text-center text-sm text-muted-foreground">Loading doctor workspace...</Card>
      ) : doctorStatus !== "approved" ? (
        <Card className="mt-6 border-amber-500/40 bg-amber-500/5 p-8 text-center space-y-3">
          <Clock3 className="mx-auto h-12 w-12 text-amber-500" />
          <h2 className="text-xl font-extrabold">
            {doctorStatus === "rejected" ? "Doctor Credentials Rejected" : "Awaiting Club Admin Approval"}
          </h2>
          <p className="mx-auto max-w-lg text-sm text-muted-foreground">
            {doctorStatus === "rejected"
              ? "Your examining physician application was declined by the Club Admin. Contact your administrator for details."
              : "Your Medical Council credentials are under review by the Club Admin. Once approved, assigned athletes will appear here."}
          </p>
          <div className="mx-auto max-w-md rounded-xl border border-border bg-background p-4 text-left text-xs space-y-1">
            <p><span className="text-muted-foreground">Reg. No:</span> <strong>{user?.medicalCouncilId || user?.medical_council_id || "Provided"}</strong></p>
            <p><span className="text-muted-foreground">Specialization:</span> <strong>{user?.specialization || "Sports Medicine"}</strong></p>
            <p><span className="text-muted-foreground">Clinic:</span> <strong>{user?.clinicName || user?.clinic_name || "N/A"}</strong></p>
          </div>
        </Card>
      ) : exams.length === 0 ? (
        <EmptyCard
          icon={Stethoscope}
          title="No athletes assigned yet"
          description="Athletes who select you on their PCMA-3 questionnaire or are assigned by a Club Admin will appear here."
          className="mt-6"
        />
      ) : (
        <div className="mt-6 grid gap-4">
          {exams.map((ex) => (
            <Card key={ex.id} className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-extrabold">{ex.playerName}</h3>
                  <PCMAStatusPill status={ex.status} />
                  {(ex.questionnaire?.yesFlagCount || 0) > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      {ex.questionnaire?.yesFlagCount} Yes flag(s)
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  DOB: {ex.playerDob || "N/A"} {ex.isMinor ? "(Minor)" : ""} · Submitted {ex.createdAt ? formatDate(ex.createdAt) : ""} · Reports: {ex.reports?.length || 0}
                </p>
              </div>
              <Button variant="accent" size="sm" onClick={() => openExamModal(ex)}>
                <ClipboardCheck className="mr-1.5 h-4 w-4" />
                {ex.assessment ? "View / Re-assess Exam" : "Conduct PCMA-3 Exam"}
              </Button>
            </Card>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
