import "server-only";
import { learningAbsoluteUrl } from "../site-urls.mjs";
import { renderGrowveltEmail } from "./growvelt-email-template";
import { adminAlertRecipients } from "./admin-submission-worker";
import { hasEmailCenterProviderHeadroom, readEmailCenterProviderUsage } from "./email-center-provider-usage";

type Notice = { version:string; title:string; kind:string; naira:number; recipient:string|null };

export async function notifyResourceReview(event:string, notice:Notice): Promise<boolean> {
  try {
    const { RESEND_API_KEY:key, RESEND_MARKETING_API_KEY:usageKey } = process.env;
    if (!key || !usageKey || !notice?.version) return false;
    const submission = event === "submit";
    const approved = event === "approve";
    if (submission && process.env.LEARNING_ADMIN_ALERTS_ENABLED !== "enabled") return false;
    const recipients = submission ? [...new Set(Object.values(adminAlertRecipients))] : [notice.recipient];
    if (recipients.some(address=>!address)) return false;
    const usage = await readEmailCenterProviderUsage({key:usageKey,request:fetch});
    if (!hasEmailCenterProviderHeadroom(usage) || usage.daily.used + recipients.length > usage.daily.limit - 25 ||
        usage.monthly.used + recipients.length > usage.monthly.limit - 250) return false;
    const title = submission ? "New resource submitted" : approved ? "Your resource is approved and published" : "Your resource was not approved";
    const html = renderGrowveltEmail({
      baseUrl:learningAbsoluteUrl("/"),greeting:"there",title,
      paragraphs:[notice.title,notice.kind+" · PDF · "+(notice.naira?"₦"+notice.naira.toLocaleString("en-NG"):"Free"),
        submission ? "The file will appear in Resource Reviews after a clean security scan. Check that the PDF matches its listing before approving. Approval publishes it immediately." :
        approved ? "Learners can now find your resource in Explore. You can manage it in My Resources." :
        "The file was not published. Check the listing and submit a new draft with the correct PDF."],
      primaryAction:{label:submission?"Open Resource Reviews":"Open My Resources",href:learningAbsoluteUrl("/dashboard/resources/"+(submission?"review":"studio"))},
      reason:submission?"You receive Growvelt admin alerts.":"You submitted this resource for review.",
    });
    const messages=recipients.map(to=>({to:[to],from:"Growvelt <no-reply@growvelt.com>",reply_to:"support@growvelt.com",
      subject:title+" · "+notice.title.replace(/[\r\n]/g," ").slice(0,100),html}));
    const batch=messages.length>1;
    const response=await fetch("https://api.resend.com/emails"+(batch?"/batch":""),{
      method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),
      headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"resource-"+event+"-"+notice.version},
      body:JSON.stringify(batch?messages:messages[0])
    });
    if(!response.ok)return false;
    const result=await response.json();
    return batch ? result?.data?.length===messages.length && result.data.every((row:{id?:string})=>Boolean(row.id)) : Boolean(result?.id);
  } catch { return false; }
}
