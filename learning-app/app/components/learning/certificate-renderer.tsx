"use client";
import { careersAbsoluteUrl, getLearningOrigin } from "@/app/lib/site-urls.mjs";

import type { CertificateDesign } from "@/app/lib/learning/certificates";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { ActionButton } from "@/app/components/ui/action-button";
import { VerifiedProviderBadge } from "@/app/components/verified-provider-badge";

type CertificateRendererProps = {
  preview?: boolean;
  certificate: {
    design?: CertificateDesign | null;
    code: string;
    learnerName: string;
    courseTitle: string;
    instructorName?: string | null;
    providerName?: string | null;
    providerVerified?: boolean;
    completedAt: string;
    issuedAt: string;
    status: "issued" | "revoked";
  };
};

const verificationOrigin = getLearningOrigin();

export function CertificateRenderer({ certificate, preview = false }: CertificateRendererProps) {
  const [qrCode, setQrCode] = useState<string | null>(null);
  const verificationUrl = `${verificationOrigin}/verify-certificate/${encodeURIComponent(certificate.code)}`;

  useEffect(() => {
    if (preview) return;
    QRCode.toDataURL(verificationUrl, {
      margin: 1,
      width: 180,
      errorCorrectionLevel: "M",
      color: { dark: "#381562", light: "#ffffff" },
    })
      .then(setQrCode)
      .catch(() => setQrCode(null));
  }, [verificationUrl, preview]);

  const completionDate = new Intl.DateTimeFormat("en-NG", { dateStyle: "long" }).format(
    new Date(certificate.completedAt),
  );
  const issuedDate = new Intl.DateTimeFormat("en-NG", { dateStyle: "long" }).format(new Date(certificate.issuedAt));
  const design = certificate.design;
  const issuer = certificate.providerName || certificate.instructorName || "Growvelt";
  const isRevoked = certificate.status === "revoked";

  return (
    <div className="certificate-renderer">
      <article data-accent={design?.accent} className={`issued-certificate ${design?.artwork ? "custom-artwork" : ""} ${design ? "certificate-edition" : ""} ${isRevoked ? "is-revoked" : ""}`} aria-labelledby="certificate-title">
        {design?.artwork && <img className="edition-frame" src={design.artwork} alt="" />}
        {design?.frame && <img className="edition-frame" alt="" src={design.frame} />}
        <div className="certificate-corner certificate-corner-top" aria-hidden="true" />

        <header className="certificate-brand">
          {design ? <>
            {design.logo && <img className="edition-logo" src={design.logo} alt="" />}
            {!design.artwork && <p>{issuer}</p>}
          </> : <>
          <img src="/logo/growvelt-wordmark-purple-20261019.png" alt="Growvelt" width={720} height={208} />
          <p>GROWVELT &amp; CAREER DEVELOPMENT SERVICES</p></>}
        </header>

        <div className="certificate-main">
          <p className={design?.artwork ? "sr-only" : "certificate-kicker"}>Certificate of Completion</p>
          {!design?.artwork && <p className="certificate-intro">This certificate is proudly presented to</p>}
          <h1 id="certificate-title">{certificate.learnerName}</h1>
          <div className="certificate-rule" aria-hidden="true" />
          <p className="certificate-intro">For successfully completing the course</p>
          <h2>{certificate.courseTitle}</h2>
          <p className="certificate-provider">Issued by {design ? issuer : certificate.providerName || "Growvelt Technologies Limited"}{certificate.providerName && certificate.providerVerified && <VerifiedProviderBadge />}</p>
          {(!design || certificate.providerName) && <p className="certificate-instructor">Course Instructor: {certificate.instructorName || "Growvelt"}</p>}
        </div>

        <footer className="certificate-footer">
          <div className="certificate-dates">
            <p className="certificate-label">Completed</p>
            <strong>{completionDate}</strong>
            <p className="certificate-label certificate-issued-date">Issued</p>
            <strong>{issuedDate}</strong>
            <small className="certificate-tagline">{design ? "Growvelt" : "LEARN. APPLY. SUCCEED."}</small>
          </div>

          <div className="certificate-verification">
            {qrCode ? (
              <img src={qrCode} alt={`QR code for ${verificationUrl}`} />
            ) : (
              <div className="certificate-qr-fallback" aria-hidden="true" />
            )}
            <div>
              <p className="certificate-label">{preview ? "Design preview" : isRevoked ? "Revoked" : "Verify with Growvelt"}</p>
              <strong>Certificate ID: {certificate.code}</strong>
              {!preview && <small>{verificationUrl}</small>}
            </div>
          </div>

          <div className="certificate-signatory">
            {design ? <>
              {design.signature && <img className="edition-signature" src={design.signature} alt="Instructor signature" />}
              <strong>{certificate.instructorName || issuer}</strong>
              <small>Course instructor</small>
            </> : <>
            <img src="/signature/Ndu_Leonard_Signature-removebg-preview.png" alt="Approved signature of Ndu Leonard C." />
            <div className="signature-space" aria-hidden="true" />
            <strong>Ndu Leonard C.</strong>
            <small>
              Founder &amp; CEO
              <br />
              Growvelt Technologies Limited
            </small></>}
          </div>
        </footer>

        {isRevoked && <div className="certificate-revoked" role="status">Revoked certificate, this credential is no longer valid.</div>}
        <div className="certificate-corner certificate-corner-bottom" aria-hidden="true" />
      </article>

      {!preview && !isRevoked && (
        <div className="certificate-actions">
          <ActionButton type="button" className="button button-primary" onClick={() => window.print()}>
            Download / Print Certificate
          </ActionButton>
          <a className="button button-secondary" href={verificationUrl} target="_blank" rel="noreferrer">
            Verify Certificate
          </a>
          <a className="button button-secondary" href={careersAbsoluteUrl("/")} target="_blank" rel="noreferrer">
            Explore Jobs
          </a>
        </div>
      )}
    </div>
  );
}
