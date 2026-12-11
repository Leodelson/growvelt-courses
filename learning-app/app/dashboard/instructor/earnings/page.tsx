import { redirect } from "next/navigation";
import { getOwnInstructorEarnings, getOwnInstructorPayoutRequests } from "@/app/lib/instructor/earnings";
import { isApprovedInstructor } from "@/app/lib/instructor/authorization";
import { EarningsOverview } from "./earnings-overview";

export const metadata = { title: "Instructor earnings" };

export default async function InstructorEarningsPage() {
  if (!await isApprovedInstructor()) redirect("/teach/application");
  const [{ earnings, events }, payoutRequests] = await Promise.all([
    getOwnInstructorEarnings(), getOwnInstructorPayoutRequests(),
  ]);
  const requestsEnabled = process.env.LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED === "true";
  return <EarningsOverview earnings={earnings} events={events} payoutRequestState={payoutRequests.state}
    payoutRequests={payoutRequests.requests} payoutRequestsEnabled={requestsEnabled} />;
}
