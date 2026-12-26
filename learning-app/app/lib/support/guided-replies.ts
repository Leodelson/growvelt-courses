export type Guide = { id: string; title: string; steps: string[]; href: string; action: string };
export type Answer = { body: string; guide?: Guide; support?: boolean };

const rules: [RegExp, string, string][] = [
  [/\b(live sessions?|google meet|live classes?|meeting|webinar)\b/, "live", "In Course Questions, choose your enrolled course. If your instructor scheduled a session, Join live session appears ten minutes before it starts."],
  [/\b(course questions?|ask (my |an |the )?instructor|message (my |an |the )?instructor|student questions?)\b/, "questions", "Choose your course in Course Questions. Open a discussion to reply, or ask a new question. Instructors can respond in Student Questions."],
  [/\b(earnings?|payouts?|withdraw\w*|commission)\b/, "earnings", "Open Earnings in your instructor workspace to check held and available amounts. Review your payout profile before requesting a withdrawal."],
  [/\b(certificates?|credentials?|proof of completion)\b/, "certificates", "Finish the required lessons and activities, then check Certificates in your dashboard. If your course shows completion but the certificate is missing, contact support with the course title."],
  [/\b(refunds?|charged twice|double charge)\b/, "payments", "Open a private support request with the course title and payment reference. The team can review the charge. Never include card details."],
  [/\b(password|sign in|log ?in|account|settings|profile|security)\b/, "account", "If you cannot sign in, use the password reset option or your original sign-in method. Once signed in, manage your account in Settings."],
  [/\b(pay\w*|billing|checkout|subscriptions?|renew\w*|charged?|pricing)\b/, "payments", "Check your plan in My subscriptions. If a payment is pending, wait for confirmation before trying again to avoid a second charge."],
  [/\b(teams?|organizations?|organisations?|company|invite|invitation|provider|workspace)\b/, "organizations", "Open Team Training to see your workspaces. To join a new team, use the invitation from your organization."],
  [/\b(teach\w*|instructors?|application|apply|publish\w*|course creator)\b/, "teaching", "Apply through the teaching page and track your application in your dashboard. Approved instructors can create courses in the instructor workspace."],
  [/\b(my courses?|enrolled|lessons?|progress|resume|continue|access|missing course)\b/, "learning", "Open My Courses with the account you used to enroll. Choose a course to see your progress and continue your lessons."],
  [/\b(explore|catalog|search|enrol\w*|courses?)\b/, "courses", "Search Explore courses by skill or subject. Open the course to review its outline, price and enrollment options."],
];

const extraGuides: Guide[] = [
  { id: "live", title: "Live sessions", steps: ["Select your course in Course Questions and check the scheduled time.", "When the join button appears, open Google Meet and follow the prompts."], href: "/dashboard/course-qa", action: "Open Course Questions" },
  { id: "questions", title: "Course Questions", steps: ["Choose an enrolled course.", "Describe the lesson and the step you need help with. Return to the same conversation for follow-up questions."], href: "/dashboard/course-qa", action: "Open Course Questions" },
  { id: "earnings", title: "Instructor earnings", steps: ["Check your balance and transaction history in Earnings.", "For a missing payout, include the payment reference in a private support request."], href: "/dashboard/instructor/earnings", action: "Open Earnings" },
];

export function guidedReply(message: string, guides: Guide[]): Answer {
  const text = message.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (/^(hi|hello|hey|good (morning|afternoon|evening))( there)?$/.test(text)) {
    return { body: "Hello! What would you like help with on Growvelt Learning?" };
  }
  if (/^(this solved it|thanks|thank you|solved)$/.test(text)) {
    return { body: "Glad that helped! You can ask another question here." };
  }
  if (/\b(human|support|agent|person|didn t help|still stuck)\b/.test(text)) {
    return { body: "Choose “Talk to support team” to review a private request before sending it. Only the details you submit will reach the team.", support: true };
  }
  const match = rules.find(([pattern]) => pattern.test(text));
  if (!match) return { body: "I couldn’t match that to a guide. Try a few words like “course access” or “live session”, or talk to our team.", support: true };
  return { body: match[2], guide: [...guides, ...extraGuides].find(item => item.id === match[1]) };
}
