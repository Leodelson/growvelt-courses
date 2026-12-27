import { resourceAccess } from "@/app/lib/resources/access";
import { LearningShellNavigation } from "@/app/components/learning-shell-navigation";
import { cookies } from "next/headers";
import { isLearningAdmin } from "@/app/lib/admin/authorization";
import { isApprovedInstructor } from "@/app/lib/instructor/authorization";
import { createClient } from "@/app/lib/supabase/server";
import { getOwnLearningProfile } from "@/app/lib/learning-profile";
import { getOwnCompanyWorkspaces } from "@/app/lib/company/workspaces";
import { areLearningSubscriptionPlansEnabled } from "@/app/lib/subscriptions/feature";
import { WelcomeEmailTrigger } from "@/app/components/auth/welcome-email-trigger";

export async function LearningShell({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const supabase = await createClient();
  const [{ data: { user } }, isInstructor, isAdmin, profile, companyWorkspaces, staff] = await Promise.all([supabase.auth.getUser(), isApprovedInstructor(), isLearningAdmin(), getOwnLearningProfile(), getOwnCompanyWorkspaces().catch(() => []), supabase.rpc("learning_support_staff")]);
  const email = user?.email ?? "Signed-in Growvelt account";
  const displayName = profile?.fullName ?? (typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null);
  const initialSidebarCollapsed = cookieStore.get("growvelt-learning-sidebar-collapsed")?.value === "true";
  const isCompany = companyWorkspaces.some((workspace) => workspace.membership_status === "active" && workspace.workspace_status === "active");
  return <><WelcomeEmailTrigger /><LearningShellNavigation showResources={Boolean(user?.email_confirmed_at && resourceAccess(user.id))} accountId={user?.id} initialSidebarCollapsed={initialSidebarCollapsed} isInstructor={isInstructor} isAdmin={isAdmin} isSupport={staff.data === true} isCompany={isCompany} showSubscriptionPlans={areLearningSubscriptionPlansEnabled()} userEmail={email} displayName={displayName} avatarUrl={profile?.avatarUrl ?? null}>{children}</LearningShellNavigation></>;
}
