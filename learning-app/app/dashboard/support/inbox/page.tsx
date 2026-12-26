import { Inbox } from "../../admin/support/inbox";

export const metadata = { title: "Support inbox" };
export const dynamic = "force-dynamic";

export default function SupportInboxPage() {
  return <Inbox />;
}
