import { TeamSpotlightArt } from "@/app/components/learning/dashboard-spotlight-art";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { redirect } from "next/navigation";
import { CompanyCourseAssignmentForm, CompanyInvitationCancellation, CompanyInvitationForm, CompanyInvitationResponse, CompanyMemberRemoval, CompanyPaidCourseCheckoutResume, CompanyPaidCoursePurchaseForm, CompanyWorkspaceCreateForm } from "@/app/components/company/workspace-controls";
import { getCompanyManagement, getOwnCompanyAssignedCourses, getOwnCompanyInvitations, getOwnCompanyWorkspaces } from "@/app/lib/company/workspaces";
import { createClient } from "@/app/lib/supabase/server";

import { WorkbenchList } from "@/app/components/instructor/workbench-list";
import { MemberAvatar, TeamPanel } from "./team-panel";
import ui from "./training.module.css";
import { assignmentState, companyDate, displayProgress } from "@/app/lib/company/presentation";
import base from "@/app/components/instructor/provider-workspaces.module.css";
import styles from "@/app/components/company/workspaces.module.css";

export const metadata = { title: "Team Training" };

export default async function CompanyLearningPage() {
  if (!(await (await createClient()).auth.getUser()).data.user) redirect("/sign-in");
  const [workspaces, invitations, assignedCourses] = await Promise.all([getOwnCompanyWorkspaces(), getOwnCompanyInvitations(), getOwnCompanyAssignedCourses()]);
  const management = await Promise.all(workspaces.map(async (workspace) => ({ workspace, ...(await getCompanyManagement(workspace)) })));
  const testCheckoutEnabled = process.env.PAYSTACK_MODE === "test" && process.env.PAYMENTS_CHECKOUT_ENABLED === "true";
  // Only sign avatars from active rosters returned by the current viewer's membership RPC.
  const ids = new Set(management.flatMap(({workspace, members}) =>
    workspace.workspace_status === "active" && workspace.membership_status === "active" && (workspace.membership_role === "owner" || workspace.membership_role === "admin")
      ? members.filter(m => m.status === "active").map(m => m.member_id) : []));
  const photos = new Map<string, string>();
  if (ids.size) {
    try {
      const server = createAdminClient();
      const { data } = await server.from("profiles").select("id,avatar_storage_path").in("id", [...ids]);
      const paths = new Map<string, string>();
      for (const { id, avatar_storage_path: path } of data ?? []) {
        if (ids.has(id) && path?.startsWith(id + "/avatars/") &&
            /^[a-f0-9-]+\/avatars\/[a-f0-9-]+\.(png|webp|jpe?g)$/i.test(path)) paths.set(path, id);
      }
      if (paths.size) {
        const signed = await server.storage.from("learning-profile-media").createSignedUrls([...paths.keys()], 3600);
        for (const file of signed.data ?? []) {
          const id = file.path && paths.get(file.path);
          if (id && file.signedUrl) photos.set(id, file.signedUrl);
        }
      }
    } catch { /* Optional photos must never block access to training. */ }
  }
  return <section className={`instructor-earnings-page section-shell ${base.page} ${styles.page}`}>
    {management.length !== 1 && <><header className={styles.teamHero}>
      <div className={styles.teamCopy}><p className="eyebrow">Team Training</p><h1>Bring your team into one learning workspace.</h1><p>Create one private company workspace, invite employees, and manage learning seats together. This is separate from provider organizations, instructor profiles, personal courses, and personal earnings.</p></div>
      <div className={styles.teamArt}><TeamSpotlightArt /></div>
    </header>
    <dl className={styles.summary} aria-label="Company workspace overview">{[{label:"Workspaces",value:workspaces.length},{label:"Managed workspaces",value:management.filter(({workspace})=>workspace.workspace_status==="active"&&workspace.membership_status==="active"&&(workspace.membership_role==="owner"||workspace.membership_role==="admin")).length},{label:"My assigned courses",value:assignedCourses.length},{label:"Invitations received",value:invitations.length}].map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl></>}

    {management.length > 0 && <section id="company-workspaces">
      <WorkspaceList metricLabel="Active members, highest first" statuses={{owner:"Owner",admin:"Company admin",member:"Member"}}
        items={management.map(({ workspace, members, invitations: managerInvitations, assignments, courses, paidCourses, paidPurchases, paidBillingAvailable }) => {
          const canManage = workspace.workspace_status === "active" && workspace.membership_status === "active" && (workspace.membership_role === "owner" || workspace.membership_role === "admin");
          const active = canManage ? assignments.filter(row => row.assignment_status === "active") : [];
          const completed = active.filter(row => assignmentState(row) === "completed").length;
          return {id:String(workspace.workspace_id),title:workspace.name,status:workspace.membership_role,keywords:workspace.slug,metric:workspace.active_member_count,content:
            <TeamPanel name={workspace.name} role={workspace.membership_role} single={management.length === 1}
              employees={workspace.active_member_count} pending={workspace.pending_invitation_count}
              count={canManage ? active.length : null}
              roster={<section className="organization-management-section"><h3>Team members</h3>{members.length ? <ul>{members.map((member) => <li key={`${member.member_id}-${member.granted_at}`}><div className={ui.person}><MemberAvatar src={canManage && member.status === "active" ? photos.get(member.member_id) : undefined}>{(member.full_name?.trim() || member.email).split(/\s+/).slice(0,2).map(part => part[0]).join("").toUpperCase()}</MemberAvatar><span><strong>{member.full_name || member.email}</strong><small>{member.email}</small></span></div><div className="organization-member-actions"><span>{member.role} · {member.status === "removed" ? "removed" : member.status}</span>{canManage && member.role !== "owner" && member.status === "active" && <CompanyMemberRemoval workspaceId={workspace.workspace_id} memberId={member.member_id} memberName={member.full_name || member.email} />}</div></li>)}</ul> : <p>No company members were found.</p>}</section>}
              seats={<section className={styles.seat} aria-label="Seat usage"><div><strong>{workspace.active_member_count} active members</strong><span>{workspace.seat_limit} seats</span></div><div className={styles.progress} role="progressbar" aria-label="Occupied seats" aria-valuenow={workspace.seat_limit>0?displayProgress(workspace.active_member_count/workspace.seat_limit*100):0} aria-valuemin={0} aria-valuemax={100}><span style={{width:`${workspace.seat_limit>0?displayProgress(workspace.active_member_count/workspace.seat_limit*100):0}%`}} /></div><p>{workspace.pending_invitation_count} pending invitation{workspace.pending_invitation_count===1?"":"s"}. Seat limits and invitation eligibility are checked when an action is submitted.</p></section>}
              invitations={canManage && <><section className="organization-management-section"><h3>Invite an employee</h3><CompanyInvitationForm workspaceId={workspace.workspace_id} /></section><section className="organization-management-section"><h3>Invitations</h3>{managerInvitations.length ? <ul>{managerInvitations.map((invitation) => <li key={invitation.invitation_id}><span><strong>{invitation.invited_email}</strong><small>Sent {companyDate(invitation.created_at)}</small></span><div className="organization-member-actions"><span>{invitation.role} · {invitation.status}</span>{invitation.status === "pending" && <CompanyInvitationCancellation workspaceId={workspace.workspace_id} invitationId={invitation.invitation_id} />}</div></li>)}</ul> : <p>No employee invitations yet.</p>}</section></>}
              free={canManage && <section className="organization-management-section"><h3>Assign free courses</h3><p>Assign published free courses to active employees.</p><CompanyCourseAssignmentForm workspaceId={workspace.workspace_id} members={members} courses={courses} /></section>}
              paid={canManage && <section className="organization-management-section"><h3>Buy paid courses</h3>{paidBillingAvailable ? <><p>{testCheckoutEnabled ? "This workspace uses Paystack Test Mode. Select employees and complete a test checkout; no real funds are charged." : "Choose a published paid course and employees who need a company-sponsored seat. Checkout is disabled in this environment."}</p><CompanyPaidCoursePurchaseForm workspaceId={workspace.workspace_id} members={members} courses={paidCourses} checkoutEnabled={testCheckoutEnabled} />{paidPurchases.length > 0 && <ul className="company-purchase-history">{paidPurchases.map((purchase) => <li key={purchase.purchase_id}><span><strong>{purchase.course_title}</strong><small>{purchase.provider_name} · {purchase.seat_count} employee{purchase.seat_count === 1 ? "" : "s"} · {new Intl.NumberFormat("en-NG", { style: "currency", currency: purchase.currency }).format(purchase.total_amount_minor / 100)}</small></span><span className="company-purchase-history-status"><span className="company-assignment-progress">{purchase.status === "checkout_ready" ? "Checkout ready" : purchase.status}</span>{testCheckoutEnabled && (purchase.status === "checkout_pending" || purchase.status === "checkout_ready") && <CompanyPaidCourseCheckoutResume workspaceId={workspace.workspace_id} purchaseId={purchase.purchase_id} />}</span></li>)}</ul>}</> : <p className="company-billing-pending">Company paid-learning setup is being activated. Free-course assignments and all workspace management remain available.</p>}</section>}
              progress={canManage && <section className={ui.progress}>
                <h3>Course completions</h3>
                <p>{completed} of {active.length} assignments completed</p>
                <progress aria-label="Completed assignments" max={active.length || 1} value={completed} />

              </section>}
            />
          };
        })} />
    </section>}
    {(assignedCourses.length > 0 || invitations.length > 0) && <nav className={styles.jump} aria-label="Company sections">{assignedCourses.length>0&&<a href="#company-assigned">My assigned learning</a>}{invitations.length>0&&<a href="#company-invitations">Invitations received</a>}</nav>}
    {assignedCourses.length > 0 && <section className="organization-panel" id="company-assigned"><header><p className="eyebrow">Assigned learning</p><h2>Courses from your companies</h2><p>These assignments are separate from your personal enrollments and remain visible to your company workspace managers for progress reporting.</p></header><ul className="company-assignment-list">{assignedCourses.map((course) => <li key={course.assignment_id}><span><strong>{course.course_title}</strong><small>{course.workspace_name} · assigned {companyDate(course.assigned_at)}</small></span><span className="company-assignment-progress">{course.enrollment_status || "not started"}</span></li>)}</ul></section>}
    {invitations.length > 0 && <section className="organization-panel" id="company-invitations"><header><p className="eyebrow">Pending invitations</p><h2>Join a team training workspace</h2><p>Review invitations here. Joining a company does not transfer ownership of your account, courses, certificates, or personal earnings.</p></header><div className="organization-list">{invitations.map((invitation) => <article key={invitation.invitation_id}><div><strong>{invitation.workspace_name}</strong><span>{invitation.role} invitation · expires {companyDate(invitation.expires_at)}</span></div><CompanyInvitationResponse invitationId={invitation.invitation_id} /></article>)}</div></section>}
    {!workspaces.some((workspace) => workspace.membership_role === "owner" && workspace.membership_status === "active" && workspace.workspace_status === "active") && <section className="organization-panel"><header><p className="eyebrow">Create company workspace</p><h2>Set up your learning customer account</h2><p>Your workspace starts with 25 seats. Employee access and course purchases are managed separately; paid learning still follows this environment’s checkout restrictions.</p></header><CompanyWorkspaceCreateForm /></section>}
    {workspaces.length === 0 && invitations.length === 0 && <section className="organization-panel"><p className="organization-empty">You do not belong to a team training workspace yet. Create one above or wait for an invitation from your company administrator.</p></section>}


  </section>;
}

function WorkspaceList(props: React.ComponentProps<typeof WorkbenchList>) {
  return props.items.length === 1 ? props.items[0].content : <WorkbenchList {...props} />;
}
