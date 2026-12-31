"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Mail,
  MessageSquareWarning,
  Phone,
  Search,
  ShieldAlert,
  Stethoscope,
  UserPlus,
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
import { Modal, ModalContent, ModalDescription, ModalHeader, ModalTitle } from "@/components/ui/modal";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectAllGroups } from "@/store/sports/selectors";
import { canUserAccessFeatureInGroups } from "../utils/permissions";
import { notificationAdded } from "@/store/slices/notification-slice";
import {
  pcmaService,
  type PCMAAdminDoctor,
  type PCMAAdminOverview,
  type PCMAAdminRecord,
  type PCMADispute,
  type PCMADoctorInvite,
} from "@/services/sports/pcma.service";
import { ROUTES } from "@/constants";
import { formatDate } from "@/utils/date";
import { PCMAStatusPill } from "../components/pcma/certificate-preview";

export function PCMAAdminPage() {
  const dispatch = useAppDispatch();
  const currentUser = useAppSelector((state) => state.auth.user);
  const groups = useAppSelector(selectAllGroups);
  const canAccessPcma = React.useMemo(
    () => canUserAccessFeatureInGroups(groups, currentUser, "pcma"),
    [groups, currentUser]
  );
  const [overview, setOverview] = React.useState<PCMAAdminOverview>({});
  const [doctors, setDoctors] = React.useState<PCMAAdminDoctor[]>([]);
  const [invites, setInvites] = React.useState<PCMADoctorInvite[]>([]);
  const [records, setRecords] = React.useState<PCMAAdminRecord[]>([]);
  const [disputes, setDisputes] = React.useState<PCMADispute[]>([]);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("All");
  const [loading, setLoading] = React.useState(true);

  // Invite doctor modal state
  const [inviteModalOpen, setInviteModalOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviting, setInviting] = React.useState(false);
  const [lastInviteLink, setLastInviteLink] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [selectedDoctor, setSelectedDoctor] = React.useState<PCMAAdminDoctor | null>(null);
  const [activeTab, setActiveTab] = React.useState("records");

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const [ov, docs, invs, recs, disps] = await Promise.all([
        pcmaService.getAdminOverview(),
        pcmaService.listAdminDoctors(),
        pcmaService.listDoctorInvites().catch(() => []),
        pcmaService.listAdminRecords({ status: statusFilter, search }),
        pcmaService.listDisputes(),
      ]);
      setOverview(ov || {});
      setDoctors(docs || []);
      setInvites(invs || []);
      setRecords(recs || []);
      setDisputes(disps || []);
      setSelectedDoctor((prev) =>
        prev ? (docs || []).find((d) => d.id === prev.id) || prev : null
      );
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
  const pendingInvites = invites.filter(
    (inv) => !doctors.some((d) => (d.email || "").toLowerCase() === (inv.email || "").toLowerCase())
  );

  const handleCopyInviteLink = (key: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(key);
    setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 2000);
  };

  const handleInviteDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim();
    if (!cleanEmail) return;
    setInviting(true);
    try {
      const res = await pcmaService.inviteDoctor(cleanEmail);
      setLastInviteLink(res?.registerUrl || null);
      dispatch(
        notificationAdded({
          title: "Doctor Invite Sent",
          message: `Invitation email sent to ${cleanEmail}. Once they register, they will appear here for your approval.`,
          variant: "success",
        })
      );
      setInviteEmail("");
      await loadAll();
    } catch (err: any) {
      dispatch(
        notificationAdded({
          title: "Invite Failed",
          message: err?.message || "Could not invite doctor.",
          variant: "error",
        })
      );
    } finally {
      setInviting(false);
    }
  };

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

  const openDoctorProfile = (doc: PCMAAdminDoctor) => {
    setSelectedDoctor(doc);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const renderStatusBadge = (status: PCMAAdminDoctor["doctorStatus"]) => (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
        status === "approved"
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : status === "rejected"
            ? "bg-destructive/15 text-destructive"
            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
      }`}
    >
      {status}
    </span>
  );

  if (selectedDoctor) {
    const doctorExams = records.filter((r) => r.doctorId === selectedDoctor.id);
    const fitExams = doctorExams.filter((r) => r.status === "Fit").length;
    const restrictedExams = doctorExams.filter((r) => r.status === "Fit with restrictions").length;
    const awaitingExams = doctorExams.filter(
      (r) => r.status === "Awaiting Exam" || r.status === "Questionnaire Submitted"
    ).length;

    return (
      <PageContainer as="main" className="max-w-5xl">
        <Breadcrumb
          items={[
            { label: "Home", href: ROUTES.HOME },
            { label: "Sports", href: ROUTES.SPORTS },
            { label: "PCMA Clearance", href: ROUTES.SPORTS_PCMA_ADMIN },
            { label: `Dr. ${selectedDoctor.fullName}` },
          ]}
          className="mb-4"
        />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-lg font-extrabold text-accent">
              {selectedDoctor.fullName
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase())
                .join("") || "DR"}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-extrabold tracking-tight">Dr. {selectedDoctor.fullName}</h1>
                {renderStatusBadge(selectedDoctor.doctorStatus)}
              </div>
              <p className="text-xs text-muted-foreground">{selectedDoctor.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedDoctor(null)}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to Doctors List
            </Button>
            {selectedDoctor.doctorStatus !== "rejected" ? (
              <Button
                variant="outline"
                size="sm"
                className="text-destructive"
                onClick={() => handleDoctorDecision(selectedDoctor.id, "rejected")}
              >
                <XCircle className="mr-1.5 h-4 w-4" />
                Reject
              </Button>
            ) : null}
            {selectedDoctor.doctorStatus !== "approved" ? (
              <Button
                variant="accent"
                size="sm"
                onClick={() => handleDoctorDecision(selectedDoctor.id, "approved")}
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                Approve Doctor
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <Card className="p-6 space-y-4 md:col-span-2">
            <h2 className="border-b border-border pb-3 text-xs font-extrabold uppercase tracking-wider text-accent">
              Medical Credentials & Clinic Information
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 text-sm">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Medical Council Registration No.</p>
                <p className="font-bold">{selectedDoctor.medicalCouncilId || "Not provided"}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Specialization</p>
                <p className="font-bold">{selectedDoctor.specialization || "Sports Medicine"}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Clinic / Hospital</p>
                <p className="flex items-center gap-1.5 font-bold">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  {selectedDoctor.clinicName || "N/A"}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Phone</p>
                <p className="flex items-center gap-1.5 font-bold">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  {selectedDoctor.phone || "Not provided"}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Registered On</p>
                <p className="font-bold">
                  {selectedDoctor.createdAt ? formatDate(selectedDoctor.createdAt) : "N/A"}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Approval Status</p>
                <div className="pt-0.5">{renderStatusBadge(selectedDoctor.doctorStatus)}</div>
              </div>
            </div>
            {selectedDoctor.approvalNotes ? (
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs">
                <span className="font-bold">Review Notes: </span>
                <span className="text-muted-foreground">{selectedDoctor.approvalNotes}</span>
              </div>
            ) : null}
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="border-b border-border pb-3 text-xs font-extrabold uppercase tracking-wider text-accent">
              Exam Workload
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Assigned Athletes</span>
                <span className="font-extrabold">{doctorExams.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Awaiting Exam</span>
                <span className="font-extrabold text-sky-600 dark:text-sky-400">{awaitingExams}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Cleared Fit</span>
                <span className="font-extrabold text-emerald-600 dark:text-emerald-400">{fitExams}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Fit w/ Restrictions</span>
                <span className="font-extrabold text-amber-600 dark:text-amber-400">{restrictedExams}</span>
              </div>
            </div>
          </Card>
        </div>

        <Card className="mt-6 overflow-hidden p-0">
          <div className="border-b border-border px-6 py-4">
            <h2 className="text-sm font-extrabold">Assigned Player Examinations ({doctorExams.length})</h2>
          </div>
          {doctorExams.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No athletes assigned to Dr. {selectedDoctor.fullName} yet. Assign athletes from the Player Records tab.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {doctorExams.map((rec) => (
                <div key={rec.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">{rec.playerName}</span>
                      <PCMAStatusPill status={rec.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {rec.playerEmail} · Submitted {rec.submittedAt ? formatDate(rec.submittedAt) : ""}
                    </p>
                  </div>
                  {rec.certificate?.certificateNumber ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => pcmaService.downloadCertificatePdf(rec.certificate!.certificateNumber)}
                    >
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      Certificate PDF
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </PageContainer>
    );
  }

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
        description="Invite examining physicians, approve their credentials, monitor player clearance records, and resolve re-evaluation disputes."
        actions={
          canAccessPcma ? (
            <Button
              variant="accent"
              size="sm"
              onClick={() => {
                setLastInviteLink(null);
                setInviteEmail("");
                setInviteModalOpen(true);
              }}
            >
              <UserPlus className="mr-1.5 h-4 w-4" />
              Invite Doctor
            </Button>
          ) : undefined
        }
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

      <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-8">
        <TabsList className="flex h-auto w-full flex-wrap gap-1 sm:w-auto">
          <TabsTrigger value="records" className="gap-1.5">
            <Users className="h-4 w-4" />
            Player Records ({records.length})
          </TabsTrigger>
          <TabsTrigger value="doctors" className="gap-1.5">
            <Stethoscope className="h-4 w-4" />
            Doctor Approvals ({doctors.length})
          </TabsTrigger>
          <TabsTrigger value="directory" className="gap-1.5">
            <Stethoscope className="h-4 w-4" />
            Doctors List ({doctors.length})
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

        <TabsContent value="doctors" className="mt-6 space-y-5">
          {pendingInvites.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Pending Email Invitations ({pendingInvites.length})
              </h3>
              <Card className="divide-y divide-border overflow-hidden p-0">
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Mail className="h-4 w-4 shrink-0 text-accent" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{inv.email}</p>
                        <p className="text-xs text-muted-foreground">Invited · Awaiting doctor registration</p>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyInviteLink(inv.id, inv.registerUrl)}
                    >
                      {copiedId === inv.id ? (
                        <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="mr-1 h-3.5 w-3.5" />
                      )}
                      {copiedId === inv.id ? "Copied" : "Copy Link"}
                    </Button>
                  </div>
                ))}
              </Card>
            </div>
          ) : null}

          {doctors.length === 0 ? (
            <EmptyCard
              icon={Stethoscope}
              title="No doctors registered for your club yet"
              description="Use the Invite Doctor button above to send a registration link to your club's examining physician."
            />
          ) : (
            <Card className="divide-y divide-border overflow-hidden p-0">
              {doctors.map((doc) => (
                <div
                  key={doc.id}
                  onClick={() => openDoctorProfile(doc)}
                  className="flex cursor-pointer flex-col gap-3 px-5 py-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold">Dr. {doc.fullName}</span>
                      {renderStatusBadge(doc.doctorStatus)}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {doc.email} · Reg No: <strong>{doc.medicalCouncilId || "Not provided"}</strong> ·{" "}
                      {doc.specialization || "Sports Medicine"} · {doc.clinicName || "N/A"}
                    </p>
                  </div>

                  <div
                    className="flex shrink-0 flex-wrap items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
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
                </div>
              ))}
            </Card>
          )}
        </TabsContent>

        <TabsContent value="directory" className="mt-6 space-y-4">
          {doctors.length === 0 ? (
            <EmptyCard
              icon={Stethoscope}
              title="No doctors in directory yet"
              description="Doctors who register from your Invite Doctor link will appear in this list."
            />
          ) : (
            <Card className="divide-y divide-border overflow-hidden p-0">
              {doctors.map((doc) => {
                const assignedCount = records.filter((r) => r.doctorId === doc.id).length;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => openDoctorProfile(doc)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-muted/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-sm font-extrabold">Dr. {doc.fullName}</span>
                        {renderStatusBadge(doc.doctorStatus)}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {doc.email} · {doc.specialization || "Sports Medicine"} ·{" "}
                        {doc.clinicName || "N/A"} · Reg: {doc.medicalCouncilId || "N/A"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                      <span className="hidden sm:inline font-semibold">
                        {assignedCount} {assignedCount === 1 ? "exam" : "exams"}
                      </span>
                      <ChevronRight className="h-4 w-4" />
                    </div>
                  </button>
                );
              })}
            </Card>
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

      <Modal open={inviteModalOpen} onOpenChange={setInviteModalOpen}>
        <ModalContent className="max-w-md" overlayClassName="bg-transparent backdrop-blur-md">
          <ModalHeader>
            <ModalTitle>Invite Club Doctor</ModalTitle>
            <ModalDescription>
              Send an email invitation to your club&apos;s examining physician. Once they register with their Medical Council credentials, they will appear only in your club&apos;s PCMA approval list.
            </ModalDescription>
          </ModalHeader>

          <form onSubmit={handleInviteDoctor} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Doctor Email Address *</label>
              <Input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="doctor@clinic.com"
              />
            </div>

            {lastInviteLink ? (
              <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                <p className="font-bold text-emerald-700 dark:text-emerald-300">
                  Invitation email sent! You can also share this direct link:
                </p>
                <div className="flex items-center gap-2">
                  <Input value={lastInviteLink} readOnly className="h-8 font-mono text-[11px]" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyInviteLink("modal", lastInviteLink)}
                  >
                    {copiedId === "modal" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setInviteModalOpen(false)}>
                Close
              </Button>
              <Button type="submit" variant="accent" disabled={inviting}>
                <Mail className="mr-1.5 h-3.5 w-3.5" />
                {inviting ? "Sending Invite..." : "Send Doctor Invite"}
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
