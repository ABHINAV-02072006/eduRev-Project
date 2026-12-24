import { FeedbackScreen } from "@/components/trust/feedback-screen";

// T1 (docs/modules/trust.md): the client's one-time feedback link. Public; the token is the key, so it is never sent on
// to other sites (no referrer) and the page is never indexed.
export const metadata = { title: "Client feedback", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function FeedbackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FeedbackScreen token={token} />;
}
