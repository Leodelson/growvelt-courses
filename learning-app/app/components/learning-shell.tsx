import { resourceAccess } from "@/app/lib/resources/access";
import { LearningShellNavigation } from "@/app/components/learning-shell-navigation";
import { cookies } from "next/headers";
import { isLearningAdmin } from "@/app/lib/admin/authorization";
import { isApprovedInstructor } from "@/app/lib/instructor/authorization";
import { dashboardClient } from "@/app/lib/supabase/server";

import { getOwnCompanyWorkspaces } from "@/app/lib/company/workspaces";
import { areLearningSubscriptionPlansEnabled } from "@/app/lib/subscriptions/feature";
import { WelcomeEmailTrigger } from "@/app/components/auth/welcome-email-trigger";

export async function LearningShell({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const supabase = await dashboardClient();
  const [{ data: { user } }, isInstructor, isAdmin, companyWorkspaces, staff] = await Promise.all([supabase.auth.getUser(), isApprovedInstructor(), isLearningAdmin(), getOwnCompanyWorkspaces().catch(() => []), supabase.rpc("learning_support_staff")]);
  // Reuse the verified user and avoid signing unused cover media on every route.
  const { data: profile, error } = user
    ? await supabase.from("profiles").select("full_name,avatar_url,avatar_storage_path").eq("id", user.id).maybeSingle()
    : { data: null, error: null };
  if (error) throw new Error("Unable to load your profile.");
  const path = profile?.avatar_storage_path?.trim();
  const avatar = path ? (await supabase.storage.from("learning-profile-media").createSignedUrl(path, 3600)).data?.signedUrl : null;
  const email = user?.email ?? "Signed-in Growvelt account";
  const displayName = profile?.full_name?.trim() || (typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null);
  const initialSidebarCollapsed = cookieStore.get("growvelt-learning-sidebar-collapsed")?.value === "true";
  const isCompany = companyWorkspaces.some((workspace) => workspace.membership_status === "active" && workspace.workspace_status === "active");
  return <><WelcomeEmailTrigger /><LearningShellNavigation showResources={Boolean(user?.email_confirmed_at && resourceAccess(user.id))} accountId={user?.id} initialSidebarCollapsed={initialSidebarCollapsed} isInstructor={isInstructor} isAdmin={isAdmin} isSupport={staff.data === true} isCompany={isCompany} showSubscriptionPlans={areLearningSubscriptionPlansEnabled()} userEmail={email} displayName={displayName} avatarUrl={avatar || profile?.avatar_url?.trim() || null}>{children}</LearningShellNavigation></>;
}
