import { VerifyResultScreen } from "@/components/trust/verify-screens";

// T2 (docs/modules/trust.md): where a certificate's QR code lands. Public, no sign-in, not indexed.
export const metadata = { title: "Certificate check", robots: { index: false, follow: false } };

export default async function VerifyCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <VerifyResultScreen code={decodeURIComponent(code)} />;
}
