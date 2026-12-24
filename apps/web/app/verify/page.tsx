import { VerifyLookupScreen } from "@/components/trust/verify-screens";

// T2 (docs/modules/trust.md): public, no sign-in. Not indexed by search engines.
export const metadata = { title: "Verify a certificate", robots: { index: false, follow: false } };

export default function VerifyPage() {
  return <VerifyLookupScreen />;
}
