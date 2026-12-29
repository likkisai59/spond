"use client";

import * as React from "react";
import Link from "next/link";
import { Award, CheckCircle2, Download, ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/shared/card";
import { pcmaService, type PCMAExamRecord } from "@/services/sports/pcma.service";
import { formatDate } from "@/utils/date";

export function PCMAStatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Fit: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    "Fit with restrictions": "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    "Not cleared": "bg-destructive/15 text-destructive border-destructive/30",
    Expired: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    "Awaiting Exam": "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    "Questionnaire Submitted": "bg-muted text-muted-foreground border-border",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${styles[status] || "bg-muted text-muted-foreground border-border"}`}
    >
      {status}
    </span>
  );
}

export function CertificatePreviewCard({ exam }: { exam: PCMAExamRecord }) {
  const [downloading, setDownloading] = React.useState(false);
  const cert = exam.certificate;

  if (exam.status === "Not cleared") {
    return (
      <Card className="border-destructive/30 bg-destructive/5 p-6 text-center space-y-2">
        <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
        <h3 className="text-lg font-extrabold text-destructive">Not Cleared for Competition</h3>
        <p className="text-sm text-muted-foreground">
          Based on the PCMA-3 physical assessment, no medical clearance certificate can be issued. A re-examination is required.
        </p>
        {exam.assessment?.doctorNotes ? (
          <p className="rounded-lg border border-destructive/20 bg-background p-3 text-xs text-left">
            <span className="font-bold">Physician Notes: </span>
            {exam.assessment.doctorNotes}
          </p>
        ) : null}
      </Card>
    );
  }

  if (!cert) return null;

  const isConditional = exam.status === "Fit with restrictions" || cert.isConditional;
  const isExpired = exam.status === "Expired";

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await pcmaService.downloadCertificatePdf(cert.certificateNumber);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Card
      className={`overflow-hidden border-2 p-6 ${isExpired
        ? "border-destructive/30 bg-destructive/5"
        : isConditional
          ? "border-amber-500/40 bg-amber-500/5"
          : "border-emerald-500/40 bg-emerald-500/5"
        }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
            <Award className="h-4 w-4" />
            AIFF PCMA-3 Digital Certificate
          </div>
          <h3 className="text-2xl font-extrabold tracking-tight">{exam.playerName}</h3>
          <p className="font-mono text-xs text-muted-foreground">{cert.certificateNumber}</p>
          <div className="pt-1">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${isExpired
                ? "bg-destructive/15 text-destructive"
                : isConditional
                  ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                  : "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                }`}
            >
              {isExpired ? <ShieldAlert className="h-3.5 w-3.5" /> : isConditional ? <ShieldCheck className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              {isExpired ? "EXPIRED" : isConditional ? "FIT WITH RESTRICTIONS (CONDITIONAL)" : "FIT & CLEARED"}
            </span>
          </div>
          {isConditional && cert.restrictions ? (
            <p className="rounded-lg border border-amber-500/30 bg-background/80 p-2.5 text-xs font-medium">
              <span className="font-bold">Restrictions: </span>
              {cert.restrictions}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-white p-3 text-center shadow-sm">
          <svg className="h-20 w-20 text-black" viewBox="0 0 24 24" fill="currentColor" aria-label="QR code preview">
            <path d="M2 2h8v8H2V2zm2 2v4h4V4H4zm10-2h8v8h-8V2zm2 2v4h4V4h-4zM2 14h8v8H2v-8zm2 2v4h4v-4H4zm8-2h2v2h-2v-2zm4 0h2v2h-2v-2zm-4 4h2v2h-2v-2zm2-2h2v2h-2v-2zm4 0h2v2h-2v-2zm0 4h2v2h-2v-2zm-2-2h2v2h-2v-2zm4-2h2v4h-2v-4z" />
          </svg>
          <span className="font-mono text-[10px] text-neutral-600">QR Verified</span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-b border-border/70 py-3 text-xs sm:grid-cols-3">
        <div>
          <p className="font-semibold text-muted-foreground">Examining Physician</p>
          <p className="mt-0.5 font-bold">{exam.assessment?.doctorName || "Approved Doctor"}</p>
        </div>
        <div>
          <p className="font-semibold text-muted-foreground">Issued Date</p>
          <p className="mt-0.5 font-bold">{formatDate(cert.issuedAt)}</p>
        </div>
        <div>
          <p className="font-semibold text-muted-foreground">Valid Until</p>
          <p className="mt-0.5 font-bold text-emerald-700 dark:text-emerald-400">{formatDate(cert.expiresAt)}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`/verify-certificate/${cert.certificateNumber}`} target="_blank">
            <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
            Open Public QR Portal
          </Link>
        </Button>
        <Button variant="accent" size="sm" onClick={handleDownload} disabled={downloading}>
          <Download className="mr-1.5 h-3.5 w-3.5" />
          {downloading ? "Generating PDF..." : "Download Signed PDF"}
        </Button>
      </div>
    </Card>
  );
}
