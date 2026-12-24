"use client";

import { useState } from "react";
import type { StudentCertificateItem } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";
import { IconFileText, IconShield } from "@/components/ui/icons";
import { useAuth } from "@/lib/auth-context";
import { celebrate } from "@/lib/celebrate";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import { useResource } from "@/lib/use-resource";

/**
 * T2 (docs/modules/trust.md) on the portfolio: every confirmed delivery and its certificate. The student gets a missing
 * certificate in one click; staff see the list. Hidden when the portfolio is printed.
 */
export function CertificatesCard({ studentId }: { studentId: string }) {
  const { user } = useAuth();
  const isOwner = user?.studentId === studentId;
  const list = useResource<StudentCertificateItem[]>(`/students/${studentId}/certificates`);
  const { run, busy } = useAction();
  const [issued, setIssued] = useState<Record<string, StudentCertificateItem["certificate"]>>({});

  const issue = async (opportunityId: string) => {
    const json = await run<{ data: NonNullable<StudentCertificateItem["certificate"]> }>(opportunityId, `/opportunities/${opportunityId}/certificate`, { quiet: true });
    if (json?.data) {
      setIssued((prev) => ({ ...prev, [opportunityId]: json.data }));
      celebrate();
    }
  };

  return (
    <Card className="p-6 print:hidden">
      <h2 className="flex items-center gap-2 font-bold text-brand-text">
        <IconShield className="text-brand-blue" size={18} /> Certificates
      </h2>
      <p className="mt-1 text-xs text-brand-text-muted">Each confirmed delivery can have a certificate with a QR code that anyone can scan to check it.</p>
      {list.loading ? (
        <SkeletonRows rows={2} />
      ) : list.error ? (
        <div className="mt-3 flex items-center justify-between gap-3 text-sm text-rose-700">
          <span>{list.error}</span>
          <Button onClick={list.retry} variant="secondary">
            Try again
          </Button>
        </div>
      ) : !list.data || list.data.length === 0 ? (
        <p className="mt-3 text-sm text-brand-text-muted">No confirmed deliveries yet. Certificates become available when staff confirm completed client work.</p>
      ) : (
        <ul className="mt-4 divide-y divide-brand-border">
          {list.data.map((item) => {
            const cert = issued[item.opportunityId] ?? item.certificate;
            return (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={item.opportunityId}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-brand-text">{item.projectTitle}</p>
                  <p className="text-xs text-brand-text-muted">
                    {[item.client, item.deliveredAt ? formatDate(item.deliveredAt) : null].filter(Boolean).join(" · ")}
                    {cert && (
                      <>
                        {" · "}
                        <span className="num font-semibold text-brand-text">{cert.code}</span>
                        {cert.revokedAt && <span className="ml-1 font-bold text-rose-700">(revoked)</span>}
                      </>
                    )}
                  </p>
                </div>
                {cert ? (
                  <a className="inline-flex items-center gap-1 text-xs font-bold text-brand-blue hover:underline" href={`/certificate/${cert.code}`} rel="noopener" target="_blank">
                    <IconFileText size={14} /> View / download
                  </a>
                ) : isOwner ? (
                  <Button className="text-xs" disabled={busy === item.opportunityId} onClick={() => issue(item.opportunityId)}>
                    Get certificate
                  </Button>
                ) : (
                  <span className="text-xs text-brand-text-muted">Not issued yet</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
