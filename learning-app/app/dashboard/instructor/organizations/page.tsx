import team from "./team.module.css";
import { TeamWorkspace } from "./team-workspace";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OrganizationCreateForm } from "@/app/components/instructor/organization-create-form";
import { OrganizationInvitationAcceptance, OrganizationInvitationCancellation, OrganizationInvitationForm } from "@/app/components/instructor/organization-invitation-controls";
import { VerifiedProviderBadge } from "@/app/components/verified-provider-badge";
import { isApprovedInstructor } from "@/app/lib/instructor/authorization";
import { getInstructorOrganizationManagement, getOwnInstructorOrganizationInvitations, getOwnInstructorOrganizationProfileBranding, getOwnInstructorOrganizationProfiles, getOwnInstructorOrganizations, getOwnInstructorOrganizationVerifications } from "@/app/lib/instructor/organizations";
import { createClient } from "@/app/lib/supabase/server";

import { WorkbenchList } from "@/app/components/instructor/workbench-list";
import { providerDate } from "@/app/lib/instructor/provider-workspaces";
import styles from "@/app/components/instructor/provider-workspaces.module.css";

export const metadata = { title: "Training organizations" };

export default async function InstructorOrganizationsPage() {
  if (!await isApprovedInstructor()) redirect("/teach/application");
  const [organizations, invitations, verifications, profiles] = await Promise.all([getOwnInstructorOrganizations(), getOwnInstructorOrganizationInvitations(), getOwnInstructorOrganizationVerifications(), getOwnInstructorOrganizationProfiles()]);
  const management = await Promise.all(organizations.map(async (organization) => ({ organization, ...(await getInstructorOrganizationManagement(organization)) })));
  const ownedOrganizationIds = organizations.filter((organization) => organization.membership_role === "owner" && organization.membership_status === "active" && organization.organization_status === "active").map((organization) => organization.organization_id);
  const providerBrandings = await Promise.all(ownedOrganizationIds.map(async (organizationId) => ({ organizationId, profile: await getOwnInstructorOrganizationProfileBranding(organizationId).catch(() => null) })));
  const supabase = await createClient();
  const avatars = new Map<string, string>();
  const ids = [...new Set(management.flatMap(team => team.members.filter(m => m.status === "active").map(m => m.member_id)))];
  // Respect the viewer's profile and storage policies. Photos are optional.
  if (ids.length) {
    try {
      const { data } = await supabase.from("profiles").select("id,avatar_storage_path").in("id", ids);
      const photos = (data ?? []).flatMap(({id, avatar_storage_path: path}) =>
        path?.startsWith(id + "/avatars/") && /^[a-z0-9-]+\/avatars\/[a-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(path) ? [{id, path}] : []);
      if (photos.length) {
        const signed = await supabase.storage.from("learning-profile-media").createSignedUrls(photos.map(p => p.path), 3600);
        for (const photo of photos) {
          const url = signed.data?.find(item => item.path === photo.path)?.signedUrl;
          if (url) avatars.set(photo.id, url);
        }
      }
    } catch { /* Keep the roster usable with initials. */ }
  }
  const providerMedia = await Promise.all(providerBrandings.map(async ({ organizationId, profile }) => {
    const paths = [profile?.logo_storage_path, profile?.cover_storage_path].filter((path): path is string => !!path);
    if (!paths.length) return { organizationId };
    const { data } = await supabase.storage.from("learning-provider-media").createSignedUrls(paths, 3600);
    return {
      organizationId,
      logo: data?.find(item => item.path === profile?.logo_storage_path)?.signedUrl,
      cover: data?.find(item => item.path === profile?.cover_storage_path)?.signedUrl,
    };
  }));
  const single = management.length === 1 && ownedOrganizationIds.length === 1;
  return <section className={`instructor-earnings-page section-shell ${styles.page}`}>
    {!single && <><header className="instructor-earnings-hero"><p className="eyebrow">Training organizations</p><h1>Your provider workspaces.</h1><p>Create an organization, collaborate with approved instructors, attribute new course drafts, and manage a complete provider profile. Your provider profile stays private until Growvelt Admin approves verification. Owners can also review aggregate learning, certificate, and commercial reporting without accessing individual instructor earnings.</p></header>
    <dl className={styles.summary} aria-label="Organization overview">{[{label:"Memberships",value:organizations.length},{label:"Active workspaces",value:organizations.filter(item=>item.organization_status==="active").length},{label:"Owned active workspaces",value:ownedOrganizationIds.length},{label:"Invitations received",value:invitations.length}].map(item=><div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
    <nav className={styles.jump} aria-label="Organization sections"><a href="#organization-access">Your organizations</a>{invitations.length>0&&<a href="#organization-invitations">Invitations received ({invitations.length})</a>}{ownedOrganizationIds.length===0&&<a href="#organization-create">Create workspace</a>}</nav></>}
    {single && invitations.length > 0 && <a href="#organization-invitations">Invitations received ({invitations.length})</a>}
    {ownedOrganizationIds.length === 0 && <section className="organization-panel" id="organization-create"><header><p className="eyebrow">Create organization</p><h2>Set up your provider identity</h2><p>Creating an organization makes you its active Owner. It becomes your one provider workspace for its team, profile, branding, verification, and organization-owned courses. Your existing individual courses and earnings stay unchanged.</p></header><OrganizationCreateForm /></section>}
    <section className={single ? undefined : "organization-panel"} id="organization-access">{!single && <header><p className="eyebrow">Your memberships</p><h2>Organization access</h2><p>Your role shows who you are within each provider workspace. Verified providers can create a public profile at their organization URL.</p></header>}{management.length ? <div className="organization-list"><WorkspaceList single={single} metricLabel="Attributed courses, highest first" statuses={{owner:"Owner",admin:"Admin",instructor:"Instructor"}} items={management.map(({ organization, members, courses, invitations: ownerInvitations }) => {
      const ownerCanManage = organization.membership_role === "owner" && organization.membership_status === "active" && organization.organization_status === "active";
      const verification = verifications.find((item) => item.organization_id === organization.organization_id);
      const profile = profiles.find((item) => item.organization_id === organization.organization_id);
      const media = providerMedia.find(item => item.organizationId === organization.organization_id);
      const verified = verification?.status === "verified";
      return {id:String(organization.organization_id),title:organization.name,status:organization.membership_role,keywords:organization.slug,metric:courses.length,content:<article className="organization-management-card">
        <TeamWorkspace name={organization.name} organizationId={organization.organization_id}
          owner={ownerCanManage} pending={ownerInvitations.filter(invite => invite.status === "pending").length}
          members={members.map(m => ({ ...m, photo: m.status === "active" ? avatars.get(m.member_id) : undefined }))}
          logo={media?.logo} cover={media?.cover} badge={verified && <VerifiedProviderBadge />}
          details={<p>@{organization.slug} &middot; {organization.membership_role}{!ownerCanManage && <> &middot; Membership {organization.membership_status} &middot; Organization {organization.organization_status}</>}</p>}
          courses={
        <section className="organization-management-section"><h3>Organization courses</h3>{courses.length ? <ul>{courses.map((course) => <li key={course.course_id}><span><strong>{course.title}</strong><small>Lead instructor: {course.instructor_name}</small></span><span>{course.status}</span></li>)}</ul> : <p>No course drafts have been attributed to this organization yet.</p>}<p className="organization-course-help">To create one, choose <strong>{organization.name}</strong> under Provider organization, then create the draft.</p><div className="organization-action-buttons"><Link className="button button-secondary" href="/dashboard/instructor/courses/new">Create organization course</Link><Link className="button button-secondary" href={`/dashboard/instructor/organizations/${organization.organization_id}/insights`}>Organization insights</Link></div></section>
        } profile={ownerCanManage && <div className={team.profile}>
          <section>
            <p className="eyebrow">Provider profile</p>
            <h2>About {organization.name}</h2>
            {profile?.headline && <strong>{profile.headline}</strong>}
            <p>{profile?.description || "Add a description to introduce your organization to learners."}</p>
            {profile?.website_url && <small>{profile.website_url}</small>}
          </section>
          <section>
            <p className="eyebrow">Public profile</p>
            <h2>{verified ? "Verified provider" : "Private profile"}</h2>
            {!verified && <p>Verification: {verification?.status || "Not started"}</p>}
            <p>{profile ? "Update your logo, cover photo and organization details." : "Save your provider profile first, then upload your logo and cover photo."}</p>
            <Link className="button button-primary" href={`/dashboard/instructor/organizations/${organization.organization_id}/profile`}>Manage provider profile</Link>
          </section>
        </div>} invitations={ownerCanManage && <><section className="organization-management-section"><h3>Sent invitations</h3>{ownerInvitations.length ? <ul>{ownerInvitations.map((invitation) => <li key={invitation.invitation_id}><span><strong>{invitation.invited_email}</strong><small>Sent {providerDate(invitation.created_at)}</small></span><div className="organization-member-actions"><span>{invitation.role} · {invitation.status}</span>{invitation.status === "pending" && <OrganizationInvitationCancellation organizationId={organization.organization_id} invitationId={invitation.invitation_id} />}</div></li>)}</ul> : <p>You have not invited an instructor yet.</p>}</section><section className="organization-management-section"><h3 id={"invite-" + organization.organization_id} tabIndex={-1}>Invite an instructor</h3><OrganizationInvitationForm organizationId={organization.organization_id} /></section></>} />
      </article>};
    })} /></div> : <p className="organization-empty">You have not created or joined a training organization yet. Create one above, or ask an organization owner to invite your approved instructor account.</p>}</section>
    {invitations.length > 0 && <section className="organization-panel" id="organization-invitations"><header><p className="eyebrow">Pending invitations</p><h2>Join a training organization</h2><p>Accepting an invitation adds you as an approved instructor member. It does not transfer course ownership or change earnings.</p></header><div className="organization-list">{invitations.map((invitation) => <article key={invitation.invitation_id}><div><strong>{invitation.organization_name}</strong><span>{invitation.role} invitation · expires {providerDate(invitation.expires_at)}</span></div><OrganizationInvitationAcceptance invitationId={invitation.invitation_id} /></article>)}</div></section>}
  </section>;
}

function WorkspaceList({single, ...props}: React.ComponentProps<typeof WorkbenchList> & {single: boolean}) {
  return single ? props.items[0].content : <WorkbenchList {...props} />;
}
