import "server-only";
import { renderGrowveltEmail } from "./growvelt-email-template";
import { renderLegacyEmailCenterMessage } from "./email-center-legacy";
import { learningAbsoluteUrl } from "../site-urls.mjs";
import type { EmailDocument } from "./email-center";

export function renderEmailCenterMessage(document: EmailDocument, firstName = "there", unsubscribeUrl?: string, legacyForComparison = false, beforeSignOff = false) {
  if (legacyForComparison) return renderLegacyEmailCenterMessage(document,firstName,unsubscribeUrl);
  const legacySignOff = !beforeSignOff && !document.signOff && document.buttonText
    ? /\r?\n[ \t]*\r?\n((?:warm regards|kind regards|best regards|regards|sincerely|thank you),[ \t]*\r?\n[^\r\n]+(?:\r?\n[^\r\n]+)?)[ \t]*$/i.exec(document.message)
    : null;
  const message = legacySignOff ? document.message.slice(0, legacySignOff.index) : document.message;
  return renderGrowveltEmail({baseUrl:learningAbsoluteUrl("/"),greeting:document.personalized ? firstName : "there",title:document.headline,
    paragraphs:[],messageMarkdown:message,signOff:beforeSignOff ? undefined : document.signOff || legacySignOff?.[1],
    ...(document.buttonText ? {primaryAction:{label:document.buttonText,href:document.buttonUrl}} : {}),
    reason:document.mode === "marketing" ? "You received this because you opted in to Growvelt updates." : "This message concerns your Growvelt account or support request.",
    ...(document.mode === "marketing" ? {unsubscribeUrl:unsubscribeUrl || "{{{RESEND_UNSUBSCRIBE_URL}}}"} : {}),
  });
}
