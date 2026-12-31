"use client";

import * as React from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardList,
  FileText,
  HeartPulse,
  History,
  Lock,
  MessageSquareWarning,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/shared/card";
import { EmptyCard } from "@/components/cards";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Modal, ModalContent, ModalHeader, ModalTitle } from "@/components/ui/modal";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectAllGroups } from "@/store/sports/selectors";
import { canUserAccessFeatureInGroups } from "../utils/permissions";
import { notificationAdded } from "@/store/slices/notification-slice";
import {
  pcmaService,
  type PCMAExamRecord,
  type PCMAQuestion,
  type PCMAQuestionAnswerInput,
} from "@/services/sports/pcma.service";
import { ROUTES } from "@/constants";
import { formatDate } from "@/utils/date";
import { SignaturePad } from "../components/pcma/signature-pad";
import { CertificatePreviewCard, PCMAStatusPill } from "../components/pcma/certificate-preview";

function isDobUnder18(dob: string): boolean {
  if (!dob) return false;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - parsed.getFullYear();
  const m = today.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < parsed.getDate())) age -= 1;
  return age < 18;
}

export function PCMAPlayerPage() {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.user);
  const groups = useAppSelector(selectAllGroups);
  const canAccessPcma = React.useMemo(
    () => canUserAccessFeatureInGroups(groups, currentUser, "pcma"),
    [groups, currentUser]
  );
  const [questions, setQuestions] = React.useState<PCMAQuestion[]>([]);
  const [exams, setExams] = React.useState<PCMAExamRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [activeTab, setActiveTab] = React.useState("questionnaire");

  // Questionnaire form state
  const [dob, setDob] = React.useState("");
  const [guardianName, setGuardianName] = React.useState("");
  const [guardianRelation, setGuardianRelation] = React.useState("Parent");
  const [guardianPhone, setGuardianPhone] = React.useState("");
  const [guardianSignature, setGuardianSignature] = React.useState("");
  const [dpdpConsent, setDpdpConsent] = React.useState(false);
  const [answersMap, setAnswersMap] = React.useState<Record<string, PCMAQuestionAnswerInput>>({});
  const [submitting, setSubmitting] = React.useState(false);

  // Dispute modal state
  const [disputeExam, setDisputeExam] = React.useState<PCMAExamRecord | null>(null);
  const [disputeReason, setDisputeReason] = React.useState("");
  const [submittingDispute, setSubmittingDispute] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [qs, myExams] = await Promise.all([
        pcmaService.getQuestions(),
        pcmaService.getMyExams(),
      ]);
      setQuestions(qs);
      setExams(myExams);
    } catch {
      // keep empty fallback
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const isMinor = isDobUnder18(dob);
  const answeredCount = Object.keys(answersMap).length;

  const sections = React.useMemo(() => {
    const grouped: Record<string, PCMAQuestion[]> = {};
    for (const q of questions) {
      if (!grouped[q.section]) grouped[q.section] = [];
      grouped[q.section].push(q);
    }
    return Object.entries(grouped);
  }, [questions]);

  const setQuestionAnswer = (qId: string, answer: "Yes" | "No") => {
    setAnswersMap((prev) => ({
      ...prev,
      [qId]: {
        question_id: qId,
        answer,
        explanation: answer === "Yes" ? prev[qId]?.explanation || "" : undefined,
        occurrence_date: answer === "Yes" ? prev[qId]?.occurrence_date || "" : undefined,
      },
    }));
  };

  const setYesDetail = (qId: string, field: "explanation" | "occurrence_date", val: string) => {
    setAnswersMap((prev) => ({
      ...prev,
      [qId]: {
        ...(prev[qId] || { question_id: qId, answer: "Yes" }),
        [field]: val,
      },
    }));
  };

  const handleSubmitQuestionnaire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dob) {
      dispatch(notificationAdded({ title: "Date of birth required", message: "Please enter your date of birth.", variant: "error" }));
      return;
    }
    if (answeredCount < questions.length) {
      dispatch(
        notificationAdded({
          title: "Incomplete questionnaire",
          message: `Please answer all ${questions.length} PCMA-3 questions (${answeredCount}/${questions.length} answered).`,
          variant: "error",
        })
      );
      return;
    }
    for (const q of questions) {
      const a = answersMap[q.id];
      if (a?.answer === "Yes" && (!(a.explanation || "").trim() || !(a.occurrence_date || "").trim())) {
        dispatch(
          notificationAdded({
            title: `Details needed for Q${q.number}`,
            message: "Every question answered 'Yes' requires an explanation and date.",
            variant: "error",
          })
        );
        return;
      }
    }
    if (isMinor && (!guardianName.trim() || !guardianSignature)) {
      dispatch(
        notificationAdded({
          title: "Parent/Guardian consent required",
          message: "Athletes under 18 must provide parent/guardian name and signature.",
          variant: "error",
        })
      );
      return;
    }
    if (!dpdpConsent) {
      dispatch(
        notificationAdded({
          title: "Consent required",
          message: "Please confirm medical data consent (DPDP Act) before submitting.",
          variant: "error",
        })
      );
      return;
    }

    setSubmitting(true);
    try {
      await pcmaService.submitQuestionnaire({
        doctor_id: null,
        player_dob: dob,
        is_minor: isMinor,
        guardian_name: isMinor ? guardianName.trim() : undefined,
        guardian_relation: isMinor ? guardianRelation.trim() : undefined,
        guardian_phone: isMinor ? guardianPhone.trim() : undefined,
        guardian_signature: isMinor ? guardianSignature : undefined,
        dpdp_consent: dpdpConsent,
        answers: questions.map((q) => answersMap[q.id]),
      });
      dispatch(
        notificationAdded({
          title: "PCMA-3 Questionnaire Submitted",
          message: "Submitted. A Club Admin will assign an approved doctor shortly.",
          variant: "success",
        })
      );
      await loadData();
      setActiveTab("history");
    } catch (err: any) {
      dispatch(
        notificationAdded({
          title: "Submission failed",
          message: err?.message || "Could not submit questionnaire.",
          variant: "error",
        })
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeExam || disputeReason.trim().length < 5) return;
    setSubmittingDispute(true);
    try {
      await pcmaService.createDispute({ exam_id: disputeExam.id, reason: disputeReason.trim() });
      dispatch(
        notificationAdded({
          title: "Re-evaluation Request Sent",
          message: "Club Admin has been notified to review your request.",
          variant: "success",
        })
      );
      setDisputeExam(null);
      setDisputeReason("");
    } catch (err: any) {
      dispatch(
        notificationAdded({
          title: "Failed",
          message: err?.message || "Could not submit dispute.",
          variant: "error",
        })
      );
    } finally {
      setSubmittingDispute(false);
    }
  };

  const latestAssignedDoctorName = exams.find((ex) => ex.doctorName)?.doctorName || null;
  const latestCertifiedOrCompleted = exams.find(
    (ex) => ex.status === "Fit" || ex.status === "Fit with restrictions" || ex.status === "Not cleared" || ex.status === "Expired"
  );

  return (
    <PageContainer as="main" className="max-w-5xl">
      <Breadcrumb
        items={[
          { label: "Home", href: ROUTES.HOME },
          { label: "Sports", href: ROUTES.SPORTS },
          { label: "My PCMA Clearance" },
        ]}
        className="mb-4"
      />

      <PageHeader
        title="Digital PCMA Clearance"
        description="Complete your AIFF PCMA-3 pre-exam questionnaire, track your physical checkup, and download your QR certificate."
      />

      {!canAccessPcma ? (
        <div className="mt-8">
          <EmptyCard
            icon={Lock}
            title="Only club admin can see this"
            description="PCMA Clearance has been turned off for your role by the club administrator."
          />
        </div>
      ) : (
        <>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-6">
        <TabsList className="flex h-auto w-full flex-wrap gap-1 sm:w-auto">
          <TabsTrigger value="questionnaire" className="gap-1.5">
            <ClipboardList className="h-4 w-4" />
            PCMA-3 Questionnaire ({answeredCount}/{questions.length || 28})
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-4 w-4" />
            My Exam & History ({exams.length})
          </TabsTrigger>
          <TabsTrigger value="certificate" className="gap-1.5">
            <Award className="h-4 w-4" />
            My Certificate
          </TabsTrigger>
        </TabsList>

        <TabsContent value="questionnaire" className="mt-6">
          <form onSubmit={handleSubmitQuestionnaire} className="space-y-6">
            <Card className="p-6 space-y-5">
              <div className="flex items-center gap-2 border-b border-border pb-3">
                <HeartPulse className="h-5 w-5 text-accent" />
                <div>
                  <h2 className="text-base font-bold">Athlete & Examining Doctor Details</h2>
                  <p className="text-xs text-muted-foreground">Reference Form: AIFF PCMA-3 (Annexure I)</p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Date of Birth *</label>
                  <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} required />
                  {isMinor ? (
                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                      Under 18 detected — Parent/Guardian consent required below.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Assigned Doctor</label>
                  <Input
                    type="text"
                    readOnly
                    value={latestAssignedDoctorName ? `Dr. ${latestAssignedDoctorName}` : "To be assigned by Club Admin"}
                    className="cursor-default bg-muted/40 text-muted-foreground"
                  />
                </div>
              </div>

              {isMinor ? (
                <div className="space-y-4 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-amber-300">
                    <UserCheck className="h-4 w-4" />
                    Parent / Guardian Minor Consent (Required under 18)
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">Guardian Full Name *</label>
                      <Input value={guardianName} onChange={(e) => setGuardianName(e.target.value)} placeholder="Parent / Guardian name" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">Relationship</label>
                      <Input value={guardianRelation} onChange={(e) => setGuardianRelation(e.target.value)} placeholder="Father / Mother / Guardian" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold">Guardian Phone</label>
                      <Input value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} placeholder="9876543210" />
                    </div>
                  </div>
                  <SignaturePad
                    label="Parent / Guardian Consent Signature *"
                    value={guardianSignature}
                    onChange={setGuardianSignature}
                  />
                </div>
              ) : null}
            </Card>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted-foreground">Loading 28 PCMA-3 questions...</Card>
            ) : (
              sections.map(([sectionName, qs]) => (
                <Card key={sectionName} className="p-6 space-y-4">
                  <h3 className="border-b border-border pb-2 text-sm font-extrabold uppercase tracking-wider text-accent">
                    {sectionName}
                  </h3>
                  <div className="divide-y divide-border/60">
                    {qs.map((q) => {
                      const cur = answersMap[q.id];
                      return (
                        <div key={q.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <p className="text-sm font-medium leading-relaxed">
                              <span className="mr-1.5 font-bold text-muted-foreground">{q.number}.</span>
                              {q.text}
                            </p>
                            <div className="flex shrink-0 items-center gap-2">
                              {(["No", "Yes"] as const).map((choice) => {
                                const selected = cur?.answer === choice;
                                return (
                                  <button
                                    key={choice}
                                    type="button"
                                    onClick={() => setQuestionAnswer(q.id, choice)}
                                    className={`rounded-full px-4 py-1.5 text-xs font-bold border transition-colors ${selected
                                      ? choice === "Yes"
                                        ? "border-amber-500 bg-amber-500 text-white"
                                        : "border-emerald-600 bg-emerald-600 text-white"
                                      : "border-border bg-background text-muted-foreground hover:bg-muted"
                                      }`}
                                  >
                                    {choice}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {cur?.answer === "Yes" ? (
                            <div className="grid gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 sm:grid-cols-3">
                              <div className="sm:col-span-2 space-y-1">
                                <label className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                  Explanation required *
                                </label>
                                <Input
                                  value={cur.explanation || ""}
                                  onChange={(e) => setYesDetail(q.id, "explanation", e.target.value)}
                                  placeholder="Describe symptoms, diagnosis, or treatment..."
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                  Date occurred / diagnosed *
                                </label>
                                <Input
                                  type="date"
                                  value={cur.occurrence_date || ""}
                                  onChange={(e) => setYesDetail(q.id, "occurrence_date", e.target.value)}
                                />
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              ))
            )}

            <Card className="p-6 space-y-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dpdpConsent}
                  onChange={(e) => setDpdpConsent(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-accent"
                />
                <span className="text-xs leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Medical Data Privacy Consent (DPDP Act):</strong> I confirm all 28 answers above are true and accurate, and consent to my examining physician and authorized Club Admin viewing my PCMA clearance status and medical assessment solely for competition eligibility.
                </span>
              </label>

              <div className="flex items-center justify-between pt-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  Progress: {answeredCount} / {questions.length || 28} questions completed
                </p>
                <Button type="submit" variant="accent" disabled={submitting}>
                  {submitting ? "Submitting..." : "Submit PCMA-3 Questionnaire"}
                </Button>
              </div>
            </Card>
          </form>
        </TabsContent>

        <TabsContent value="history" className="mt-6 space-y-4">
          {exams.length === 0 ? (
            <EmptyCard
              icon={ClipboardList}
              title="No PCMA exams submitted yet"
              description="Fill out the 28-question AIFF PCMA-3 questionnaire first to begin your medical clearance."
              action={
                <Button variant="accent" onClick={() => setActiveTab("questionnaire")}>
                  Start Questionnaire
                </Button>
              }
            />
          ) : (
            exams.map((ex) => (
              <Card key={ex.id} className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold">
                        PCMA-3 Assessment · {formatDate(ex.createdAt || new Date().toISOString())}
                      </h3>
                      <PCMAStatusPill status={ex.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Doctor: {ex.doctorName ? `Dr. ${ex.doctorName}` : "Pending assignment by Club Admin"} ·{" "}
                      Yes flags: {ex.questionnaire?.yesFlagCount ?? 0}
                    </p>
                  </div>

                  {ex.assessment ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDisputeExam(ex);
                        setDisputeReason("");
                      }}
                    >
                      <MessageSquareWarning className="mr-1.5 h-3.5 w-3.5" />
                      Request Re-evaluation
                    </Button>
                  ) : null}
                </div>

                {ex.assessment ? (
                  <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs space-y-2">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div>
                        <span className="text-muted-foreground">BP:</span>{" "}
                        <strong>
                          {ex.assessment.vitals?.bpSystolic}/{ex.assessment.vitals?.bpDiastolic}
                        </strong>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Heart Rate:</span>{" "}
                        <strong>{ex.assessment.vitals?.heartRateBpm} bpm</strong>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Assessed On:</span>{" "}
                        <strong>{ex.assessment.assessedAt ? formatDate(ex.assessment.assessedAt) : "Recorded"}</strong>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Outcome:</span>{" "}
                        <strong>{ex.assessment.outcome}</strong>
                      </div>
                    </div>
                    {ex.assessment.restrictions ? (
                      <p className="text-amber-700 dark:text-amber-300 font-semibold">
                        Restrictions: {ex.assessment.restrictions}
                      </p>
                    ) : null}
                    {ex.assessment.doctorNotes ? (
                      <p className="text-muted-foreground">Notes: {ex.assessment.doctorNotes}</p>
                    ) : null}
                  </div>
                ) : null}

                {ex.reports && ex.reports.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-muted-foreground">Uploaded Medical Reports (ECG / Echo / Labs)</p>
                    <div className="flex flex-wrap gap-2">
                      {ex.reports.map((rep, idx) => (
                        <a
                          key={`${rep.fileUrl}-${idx}`}
                          href={rep.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                        >
                          <FileText className="h-3.5 w-3.5 text-accent" />
                          <span>[{rep.category}] {rep.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                ) : null}
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="certificate" className="mt-6">
          {latestCertifiedOrCompleted ? (
            <CertificatePreviewCard exam={latestCertifiedOrCompleted} />
          ) : (
            <EmptyCard
              icon={ShieldCheck}
              title="No clearance certificate yet"
              description="Once an approved examining doctor completes your physical PCMA-3 checkup, your QR certificate will appear here."
            />
          )}
        </TabsContent>
      </Tabs>

      <Modal open={Boolean(disputeExam)} onOpenChange={(o) => !o && setDisputeExam(null)}>
        <ModalContent>
          <ModalHeader>
            <ModalTitle>Request PCMA Re-evaluation / Dispute</ModalTitle>
          </ModalHeader>
          <form onSubmit={handleSubmitDispute} className="space-y-4 pt-2">
            <p className="text-xs text-muted-foreground">
              Explain why you are requesting a re-evaluation for your exam ({disputeExam?.status}). Club Admin will review your request.
            </p>
            <textarea
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              rows={4}
              required
              placeholder="e.g. Attached updated ECG report from cardiologist; requesting re-assessment."
              className="w-full rounded-xl border border-input bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDisputeExam(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" disabled={submittingDispute}>
                {submittingDispute ? "Sending..." : "Submit Request"}
              </Button>
            </div>
          </form>
        </ModalContent>
      </Modal>
        </>
      )}
    </PageContainer>
  );
}
