"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Award, CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { Card } from "@/components/shared/card";
import { groupsService } from "@/services/sports/groups.service";
import { pcmaService } from "@/services/sports/pcma.service";
import { formatDate } from "@/utils/date";

export default function VerifyCertificatePage() {
  const params = useParams();
  const certificateId = params.certificateId as string;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!certificateId) return;
    pcmaService
      .verifyPublicCertificate(certificateId)
      .then((res) => setData(res))
      .catch(async () => {
        try {
          const legacy = await groupsService.verifyCertificate(certificateId);
          setData(legacy.data);
        } catch (err: any) {
          setError(err?.message || "Medical certificate not found or invalid");
        }
      })
      .finally(() => setLoading(false));
  }, [certificateId]);

  const outcome = data?.outcome || (data?.isValid ? "Fit" : "Expired");
  const isConditional = Boolean(data?.isConditional || outcome === "Fit with restrictions");
  const isValid = Boolean(data?.isValid);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent mb-1">
            <Award className="h-4 w-4" />
            Official Medical Verification
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">PCMA Clearance Check</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            AIFF PCMA-3 Pre-Competition Clearance Portal
          </p>
        </div>

        {loading ? (
          <Card className="p-8 text-center text-sm text-muted-foreground animate-pulse">
            Verifying digital medical certificate...
          </Card>
        ) : error ? (
          <Card className="p-6 text-center border-destructive/30 bg-destructive/5 space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <XCircle className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-destructive">Certificate Invalid</h3>
            <p className="text-xs text-muted-foreground">{error}</p>
            <p className="text-[11px] text-muted-foreground font-mono">ID: {certificateId}</p>
          </Card>
        ) : data ? (
          <Card
            className={`p-6 bg-card shadow-lg text-center space-y-4 ${!isValid
              ? "border-destructive/30"
              : isConditional
                ? "border-amber-500/40"
                : "border-emerald-500/30"
              }`}
          >
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${!isValid
                ? "bg-destructive/10 text-destructive"
                : isConditional
                  ? "bg-amber-500/15 text-amber-500"
                  : "bg-emerald-500/10 text-emerald-500"
                }`}
            >
              {isValid ? <ShieldCheck className="h-8 w-8" /> : <ShieldAlert className="h-8 w-8" />}
            </div>

            <div>
              <div
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${!isValid
                  ? "bg-destructive/15 text-destructive"
                  : isConditional
                    ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                    : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {!isValid
                  ? "CLEARANCE EXPIRED"
                  : isConditional
                    ? "FIT WITH RESTRICTIONS (CONDITIONAL)"
                    : "VALID & CLEARED TO PLAY"}
              </div>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight">
                {data.playerName || "Athlete"}
              </h2>
              <p className="text-xs font-mono text-muted-foreground mt-0.5">
                {data.certificateNumber}
              </p>
            </div>

            {isConditional && data.restrictions ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-left text-xs">
                <span className="font-bold">Play Condition / Restriction: </span>
                <span>{data.restrictions}</span>
              </div>
            ) : null}

            <div className="divide-y divide-border text-left text-xs border-t border-b border-border py-2">
              <div className="flex justify-between py-2">
                <span className="text-muted-foreground font-medium">Clearance Status</span>
                <span className="font-bold">{data.status || outcome}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-muted-foreground font-medium">Certified Date</span>
                <span>{data.issuedAt ? formatDate(data.issuedAt) : "Verified"}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-muted-foreground font-medium">Valid Until</span>
                <span className={`font-bold ${isValid ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                  {data.expiresAt ? formatDate(data.expiresAt) : "Active"}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground italic">
              Privacy-protected verification via Mukijo Digital PCMA Registry (status and validity only).
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
