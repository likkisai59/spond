"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  MessageSquareWarning,
  Search,
  ShieldAlert,
  Stethoscope,
  Users,
  XCircle,
} from "lucide-react";
import { Breadcrumb } from "@/components/layout/breadcrumb";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/shared/card";
import { EmptyCard } from "@/components/cards";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppDispatch } from "@/store/hooks";
import { notificationAdded } from "@/store/slices/notification-slice";
import {
  pcmaService,
  type PCMAAdminDoctor,
  type PCMAAdminOverview,
  type PCMAAdminRecord,
  type PCMADispute,
} from "@/services/sports/pcma.service";
import { ROUTES } from "@/constants";
import { formatDate } from "@/utils/date";
import { PCMAStatusPill } from "../components/pcma/certificate-preview";

export function PCMAAdminPage() {
  const dispatch = useAppDispatch();
  const [overview, setOverview] = React.useState<PCMAAdminOverview>({});
  const [doctors, setDoctors] = React.useState<PCMAAdminDoctor[]>([]);
  const [records, setRecords] = React.useState<PCMAAdminRecord[]>([]);
  const [disputes, setDisputes] = React.useState<PCMADispute[]>([]);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("All");
  const [loading, setLoading] = React.useState(true);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const [ov, docs, recs, disps] = await Promise.all([
        pcmaService.getAdminOverview(),
        pcmaService.listAdminDoctors(),
        pcmaService.listAdminRecords({ status: statusFilter, search }),
        pcmaService.listDisputes(),
      ]);
      setOverview(ov || {});
      setDoctors(docs || []);
      setRecords(recs || []);
      setDisputes(disps || []);
    } catch {
      // keep safe state
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  const approvedDoctors = doctors.filter((d) => d.doctorStatus === "approved");

  const handleDoctorDecision = async (doctorId: string, status: "approved" | "rejected") => {
    try {
      await pcmaService.updateDoctorStatus(doctorId, status);
      dispatch(
        notificationAdded({
          title: status === "approved" ? "Doctor Approved" : "Doctor Rejected",
          message: `Examining physician status updated to ${status}.`,
          variant: status === "approved" ? "success" : "info",
        })
      );
      await loadAll();
    } catch (err: any) {
      dispatch(notificationAdded({ title: "Failed", message: err?.message || "Could not update doctor.", variant: "error" }));
    }
  };

  const handleAssignDoctor = async (examId: string, doctorId: string) => {
    if (!doctorId) return;
    try {
      await pcmaService.assignDoctor(examId, doctorId);
      dispatch(notificationAdded({ title: "Doctor Assigned", message: "Examining physician assigned to athlete.", variant: "success" }));
      await loadAll();
    } catch (err: any) {
      dispatch(notificationAdded({ title: "Failed", message: err?.message || "Could not assign doctor.", variant: "error" }));
    }
  };

  const handleResolveDispute = async (
    disputeId: string,
    action: "re_eval_requested" | "upheld" | "dismissed"
  ) => {
    const notes =
      action === "re_eval_requested"
        ? "Re-evaluation approved by Club Admin."
        : action === "upheld"
          ? "Original physician assessment upheld."
          : "Dispute closed.";
    try {
      await pcmaService.resolveDispute(disputeId, { action, resolution_notes: notes });
      dispatch(notificationAdded({ title: "Dispute Updated", message: notes, variant: "success" }));
      await loadAll();
    } catch (err: any) {
      dispatch(notificationAdded({ title: "Failed", message: err?.message || "Could not resolve dispute.", variant: "error" }));
    }
  };

  return (
    <PageContainer as="main">
      <Breadcrumb
        items={[
          { label: "Home", href: ROUTES.HOME },
          { label: "Sports", href: ROUTES.SPORTS },
          { label: "PCMA Clearance" },
        ]}
        className="mb-4"
      />

      <PageHeader
        title="Club PCMA Clearance & Doctor Oversight"
        description="Approve examining physicians, monitor player AIFF PCMA-3 clearance records, and resolve re-evaluation disputes."
      />

      {/* Summary Stats */}
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted-foreground">Total Exams</p>
          <p className="mt-1 text-2xl font-extrabold">{overview.totalExams ?? 0}</p>
        </Card>
        <Card className="p-4 border-emerald-500/30">
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Fit</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">{overview.fitCount ?? 0}</p>
        </Card>
        <Card className="p-4 border-amber-500/30">
          <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">Fit w/ Restrictions</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">{overview.restrictedCount ?? 0}</p>
        </Card>
        <Card className="p-4 border-destructive/30">
          <p className="text-xs font-semibold text-destructive">Not Cleared</p>
          <p className="mt-1 text-2xl font-extrabold text-destructive">{overview.notClearedCount ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted-foreground">Pending Doctors</p>
          <p className="mt-1 text-2xl font-extrabold">{overview.pendingDoctors ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold text-muted-foreground">Open Disputes</p>
          <p className="mt-1 text-2xl font-extrabold">{overview.openDisputes ?? 0}</p>
        </Card>
      </div>

      <Tabs defaultValue="records" className="mt-8">
        <TabsList className="flex h-auto w-full flex-wrap gap-1 sm:w-auto">
          <TabsTrigger value="records" className="gap-1.5">
            <Users className="h-4 w-4" />
            Player Records ({records.length})
          </TabsTrigger>
          <TabsTrigger value="doctors" className="gap-1.5">
            <Stethoscope className="h-4 w-4" />
            Doctor Approvals & Directory ({doctors.length})
          </TabsTrigger>
          <TabsTrigger value="disputes" className="gap-1.5">
            <MessageSquareWarning className="h-4 w-4" />
            Disputes & Re-evaluations ({disputes.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="records" className="mt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search player, doctor, or cert ID..."
                className="pl-9"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-xl border border-input bg-background px-3 text-sm font-medium"
            >
              <option value="All">All statuses</option>
              <option value="Questionnaire Submitted">Questionnaire Submitted</option>
              <option value="Awaiting Exam">Awaiting Exam</option>
              <option value="Fit">Fit</option>
              <option value="Fit with restrictions">Fit with restrictions</option>
              <option value="Not cleared">Not cleared</option>
              <option value="Expired">Expired</option>
            </select>
          </div>

          {loading ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">Loading clearance records...</Card>
          ) : records.length === 0 ? (
            <EmptyCard
              icon={ClipboardList}
              title="No PCMA clearance records found"
              description="Submitted athlete PCMA-3 questionnaires and exam records will appear here."
            />
          ) : (
            <div className="grid gap-3">
              {records.map((rec) => (
                <Card key={rec.id} className="p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-extrabold">{rec.playerName}</h3>
                      <PCMAStatusPill status={rec.status} />
                      {rec.isMinor ? (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          Minor
                        </span>
                      ) : null}
                      {rec.yesFlagCount > 0 ? (
                        <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-600">
                          {rec.yesFlagCount} Yes flag(s)
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {rec.playerEmail} · Doctor: {rec.doctorName ? `Dr. ${rec.doctorName}` : "Unassigned"} ·{" "}
                      Submitted {rec.submittedAt ? formatDate(rec.submittedAt) : ""}
                    </p>
                    {rec.restrictions ? (
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        Restrictions: {rec.restrictions}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!rec.doctorId || rec.status === "Questionnaire Submitted" || rec.status === "Awaiting Exam" ? (
                      <select
                        value={rec.doctorId || ""}
                        onChange={(e) => handleAssignDoctor(rec.id, e.target.value)}
                        className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-semibold"
                      >
                        <option value="">Assign approved doctor...</option>
                        {approvedDoctors.map((d) => (
                          <option key={d.id} value={d.id}>
                            Dr. {d.fullName}
                          </option>
                        ))}
                      </select>
                    ) : null}

                    {rec.certificate?.certificateNumber ? (
                      <>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/verify-certificate/${rec.certificate.certificateNumber}`} target="_blank">
                            <ExternalLink className="mr-1 h-3.5 w-3.5" />
                            Verify QR
                          </Link>
                        </Button>
                        <Button
                          variant="accent"
                          size="sm"
                          onClick={() => pcmaService.downloadCertificatePdf(rec.certificate!.certificateNumber)}
                        >
                          <Download className="mr-1 h-3.5 w-3.5" />
                          PDF
                        </Button>
                      </>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="doctors" className="mt-6 space-y-4">
          {doctors.length === 0 ? (
            <EmptyCard
              icon={Stethoscope}
              title="No doctors registered yet"
              description="Examining physicians who sign up with the Doctor role will appear here for approval."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {doctors.map((doc) => (
                <Card key={doc.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-extrabold">Dr. {doc.fullName}</h3>
                      <p className="text-xs text-muted-foreground">{doc.email}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                        doc.doctorStatus === "approved"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : doc.doctorStatus === "rejected"
                            ? "bg-destructive/15 text-destructive"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {doc.doctorStatus}
                    </span>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs space-y-1">
                    <p><span className="text-muted-foreground">Medical Council ID:</span> <strong>{doc.medicalCouncilId || "Not provided"}</strong></p>
                    <p><span className="text-muted-foreground">Specialization:</span> <strong>{doc.specialization || "Sports Medicine"}</strong></p>
                    <p><span className="text-muted-foreground">Clinic / Hospital:</span> <strong>{doc.clinicName || "N/A"}</strong></p>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    {doc.doctorStatus !== "rejected" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-destructive"
                        onClick={() => handleDoctorDecision(doc.id, "rejected")}
                      >
                        <XCircle className="mr-1 h-3.5 w-3.5" />
                        Reject
                      </Button>
                    ) : null}
                    {doc.doctorStatus !== "approved" ? (
                      <Button
                        variant="accent"
                        size="sm"
                        onClick={() => handleDoctorDecision(doc.id, "approved")}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                        Approve Doctor
                      </Button>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="disputes" className="mt-6 space-y-4">
          {disputes.length === 0 ? (
            <EmptyCard
              icon={ShieldAlert}
              title="No PCMA disputes"
              description="Player requests for re-evaluation or clearance disputes will appear here."
            />
          ) : (
            <div className="grid gap-3">
              {disputes.map((d) => (
                <Card key={d.id} className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-extrabold">{d.playerName}</h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${d.status === "Open"
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Exam outcome: <strong>{d.examOutcome}</strong> · Doctor: {d.doctorName ? `Dr. ${d.doctorName}` : "N/A"}
                    </p>
                    <p className="text-xs font-medium">{d.reason}</p>
                    {d.resolutionNotes ? (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">Resolution: {d.resolutionNotes}</p>
                    ) : null}
                  </div>

                  {d.status === "Open" ? (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="accent" size="sm" onClick={() => handleResolveDispute(d.id, "re_eval_requested")}>
                        Approve Re-evaluation
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleResolveDispute(d.id, "upheld")}>
                        Uphold Decision
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleResolveDispute(d.id, "dismissed")}>
                        Dismiss
                      </Button>
                    </div>
                  ) : null}
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
