import { CertificateScreen } from "@/components/trust/certificate-document";

// T2 (docs/modules/trust.md): the printable certificate (Download PDF = the browser's Save as PDF). Public like /verify.
export const metadata = { title: "Certificate of delivery", robots: { index: false, follow: false } };

export default async function CertificatePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <CertificateScreen code={decodeURIComponent(code)} />;
}
