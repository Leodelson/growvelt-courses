"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, BookOpen, BriefcaseBusiness, LifeBuoy, MessageCircle, Search, X } from "lucide-react";
import { useLanguage } from "@/app/components/language-provider";
import styles from "./faq-page-content.module.css";

import { resourceTopic } from "../lib/resource-faqs";

const additionalLearningGroups = [
  ["Accounts and access", [
    ["Why should I create a Growvelt account?", "An account lets you enroll in courses, save courses, track lesson progress, access eligible certificates, manage preferences, and use approved teaching or company features."],
    ["Can I browse courses before signing up?", "You can explore public course pages and catalog details without an account. Sign in when you are ready to enroll, save a course, or use account features."],
    ["Which sign-in methods can I use?", "Use the sign-in options currently shown on the Growvelt sign-in page. Google sign-in is available; provider options can vary by configuration."],
    ["What should I do if I forget my password?", "Choose the password-reset option on the sign-in page and follow the email link. Check spam or junk folders if it does not arrive, and request a fresh link if the earlier one has expired."],
    ["Is my Growvelt Careers account the same as my Growvelt account?", "No. Growvelt Careers and Growvelt are separate products with separate authentication, sessions, and user data. Using the same email address does not automatically link the accounts or share course history."],
    ["Can I move from learning to teaching with the same account?", "You can apply to teach from the Growvelt experience. Instructor access is reviewed and must be approved before you can create courses for publication."],
    ["What is the new sign-in alert?", "Growvelt may show a security notification and send an email after a successful sign-in. It can include the sign-in time and available browser, device, or country details. If you do not recognize it, secure your account and contact support."],
    ["Why am I asked whether I want to learn or teach?", "That choice helps direct your account setup. Choosing to teach does not itself approve instructor access; the teaching application and course review still apply."],
  ]],
  ["Courses, prices and payments", [
    ["How much does a course cost?", "Some courses are free and others are paid. The course page shows the current price and access details; review the final amount shown at checkout before you confirm a purchase."],
    ["How much does Growvelt charge per course?", "The standard commercial terms allocate 25% of a verified gross course sale to Growvelt and 75% gross to the instructor. A course- or instructor-specific agreement may set different terms. Refunds, reversals, discounts, and applicable processing adjustments can affect the final accounting."],
    ["What currency will I pay in?", "Growvelt currently accepts Nigerian naira (NGN) where paid checkout is enabled. US dollar (USD) payments are planned and currently display Coming soon. Confirm the currency and final total at checkout before paying."],
    ["How do I pay for a course?", "Complete payment only through the checkout opened by Growvelt. Paystack processes supported course payments. Never send card details or a transfer to a personal account in response to an unofficial message."],
    ["When will a paid course appear in My Courses?", "Access is granted after Growvelt verifies the payment with the payment provider. A return from the payment page or a bank alert alone is not final confirmation."],
    ["I was charged but cannot open the course. What should I do?", "Do not pay again. Check My Courses and the order status after a short wait, then contact support@growvelt.com with your order reference so the team can verify the payment."],
    ["My payment is pending. Should I try again?", "No, avoid repeating a payment while the first attempt is pending. Wait for the status to update or ask support to check the order reference."],
    ["What is the refund policy for a course?", "A routine full-refund request may be made within 14 calendar days of successful payment if less than 20% of the course is complete. Completed courses and courses with an issued certificate are not eligible for a routine refund. See the Refund Policy for details and exceptional review."],
    ["What happens to my course access after a refund?", "After a full refund is processed, future access to that course ends. The purchase and learning-history records may be retained for security, financial integrity, and dispute handling. See the Refund Policy."],
    ["Can I share or transfer a course purchase?", "A purchase is associated with the account used at checkout and is not a license to share login credentials. Contact support if you used the wrong account; do not create a second payment while the team checks the order."],
    ["Are recurring course subscriptions available?", "Only use a subscription option when the course page or checkout clearly offers one and shows its renewal terms. Availability can depend on the current plan and payment configuration; do not assume every course is a subscription."],
  ]],
  ["Course Questions and materials", [
    ["How do I report a problem with a lesson?", "Select Report an issue below the lesson, choose a reason and submit your report. It goes to Growvelt support for review. For a question about the lesson content, use Ask your instructor instead."],
    ["How will I know if Growvelt received my report?", "You’ll see a confirmation in the classroom. We also send a receipt to your account email. When support replies, open the notification bell on your dashboard and select View details to read and respond privately. Follow-up replies appear in Growvelt without a separate email."],
    ["Does rating a lesson send a report?", "No. Yes, it helped and Not really record your feedback without opening a support request or sending a receipt."],
    ["Where can I ask a question about a course?", "After enrolling, open that published course’s Course Questions to start a private discussion with its instructor. Your discussions also appear together on the Course Questions page in your dashboard. Draft courses do not have learner discussions."],
    ["Who can see my course question and the instructor’s reply?", "The learner who started a thread and the instructor who owns that course can see it. Other learners and unrelated instructors cannot read the thread."],
    ["Where do instructors answer learner questions?", "Instructors open Student Questions from the Instructor Workspace navigation. It lists questions for their own published courses, and each instructor can reply only to discussions for courses they own."],
    ["How do I reply to my instructor, and who gets notified?", "After your instructor answers, open Course Questions and choose the course. Type your follow-up under Reply to your instructor and select Post reply. It stays in the same private conversation. Growvelt notifies the other person by email and in the app."],
    ["Where can I find course PDFs?", "Open the course classroom and look for Course materials alongside the lessons. Instructors can share PDF handouts there; the instructor and learners enrolled in that course can access them."],
  ]],
  ["Teaching and instructor earnings", [
    ["Who can teach on Growvelt?", "People with practical knowledge can apply to teach. Growvelt reviews the application, and instructor access must be approved before course creation and publication features are available."],
    ["Can I publish a course as soon as I sign up?", "No. Instructor approval is required, and each course must be completed and submitted for review before it can be published."],
    ["What should I include in a course?", "Create an original, focused course with clear learning outcomes, an organized curriculum, useful lessons, and any required assessments. Follow the course editor’s current requirements."],
    ["Who owns the lessons and materials I upload?", "Only submit material you created or have permission to use. Your rights and Growvelt’s limited rights to host and display submitted course content are described in the applicable terms and instructor agreement."],
    ["What share of a course sale goes to an instructor?", "The standard platform allocation is 75% gross to the instructor and 25% to Growvelt. A specific course or instructor agreement can override the standard split. This allocation is not a promise that the same amount is immediately withdrawable."],
    ["How are instructor earnings calculated?", "The earnings record is based on verified paid sales and the commercial terms recorded for that sale. Discounts, refunds, chargebacks, reversals, or other adjustments may change the resulting amount or status."],
    ["When will my earnings be available?", "The standard terms include a 14-day protection hold after a verified sale, and earnings may also require review. An amount marked available is an accounting status, not proof that a transfer has been sent."],
    ["How do I request an instructor withdrawal?", "If you are an approved instructor, open Earnings and select Request withdrawal. You need at least ₦100 in eligible earnings and a verified Paystack Live bank destination. The Paystack transfer fee and ₦50 stamp duty on bank transfers of ₦10,000 or more are deducted from your earnings, and the request screen shows the fee and estimated bank payout before you submit. Growvelt reviews each request before any transfer is approved."],
    ["Does a withdrawal request send money immediately?", "No. A request does not reserve earnings or contact Paystack. If an administrator approves it, the eligible earnings are reserved for a payout batch. A separate Live transfer must then be submitted and confirmed; an approved or processing status is not proof that the bank has received the money."],
    ["Why did bank account validation fail?", "A real bank account cannot be checked with Paystack Test Mode. On the production site, use the Live payout destination form and the bank code from Paystack’s Live bank list. A validation error by itself does not prove the account number is wrong; contact Growvelt support if the Live check still fails."],
    ["Does setting up a payout profile send me money?", "No. Saving a verified Live destination and releasing earnings are separate steps. After you save a destination, you can request eligible earnings from the Earnings page. Growvelt reviews your request, and a separate transfer must be approved and confirmed before the money is considered paid. Never send bank information by email or chat."],
  ]],
  ["Team Training and organizations", [
    ["What is a team training workspace?", "It is a private workspace where an organization can invite employees, manage learning seats, assign courses, and review progress for those assignments."],
    ["How many seats does a new company workspace include?", "The current workspace setup starts with a 25-seat limit. The workspace shows its seat limit and active-member count before you manage invitations."],
    ["How do I invite employees?", "A workspace owner or authorized company admin can invite employees by email from the company workspace. The invited person must accept the invitation to join."],
    ["Can I assign free courses to my team?", "Company admins can assign published free courses to active employees when the course is eligible for company assignment."],
    ["Can my company buy paid course seats?", "Paid-course checkout is available only when it is explicitly enabled for your workspace and environment. Some flows may be Test Mode; the page identifies that, and Test Mode does not charge real funds. Live availability is not guaranteed."],
    ["What can company admins see about an employee’s learning?", "Authorized company owners and admins can see records for company assignments, such as the assigned course, assignment status, and recorded progress. They do not receive the employee’s full personal learning history or individual quiz answers through the company report."],
    ["Does a company assignment reveal my personal courses?", "No. Company reporting is limited to the company-sponsored assignment records available to authorized workspace managers; personal courses and personal learning history remain separate."],
    ["How is a training provider organization different from a company workspace?", "A company workspace is for assigning learning to employees. A provider organization is an instructor-side workspace for course ownership, approved collaborators, and a provider profile. They have different roles and controls."],
  ]],
  ["Course progress and certificates", [
    ["How does Growvelt record course progress?", "Progress is recorded from course activities. Eligible text and video lessons must be completed, and required quizzes must be passed for the course’s completion rules."],
    ["What do I need to earn a certificate?", "Complete the eligible course and satisfy its required lesson and assessment rules. A certificate is issued only when the completed course record qualifies."],
    ["Can employers or other people verify my certificate?", "Yes. Issued certificates have a unique public verification page. Sharing that page makes the certificate record and its validity visible to anyone with the link."],
    ["Does a Growvelt certificate guarantee a job?", "No. A course or certificate records learning; it does not guarantee a job, interview, salary, visa, admission, or other outcome."],
    ["Where can I continue a course I already started?", "Open My Courses while signed in and select the course. Your recorded progress will be shown when the course is available to your account."],
    ["Can I print or save my certificate?", "Open the certificate page and use its print view. Your browser’s print dialog may let you save a PDF; keep the public verification link if you need someone to confirm validity."],
    ["What if my name or certificate details are wrong?", "Contact support@growvelt.com from the email on your Growvelt account and include the course or certificate reference. The team can review corrections against the learning record."],
  ]],
  ["Privacy, email and support", [
    ["What information does Growvelt use?", "Depending on the features you use, this can include account and profile details, course enrollments and progress, assessment and certificate records, payment references, support messages, preferences, and basic sign-in details such as time, browser, device, or country when available."],
    ["Will I receive marketing emails automatically?", "No. Optional Growvelt news and offers are sent only when you opt in. You can review or change that choice in Account Settings."],
    ["Can I turn off marketing without losing course messages?", "Yes. Turning off marketing stops optional news and offers. Essential account, security, payment, and course-service messages are separate and may still be sent when needed."],
    ["How long does a login alert stay in my notification bell?", "Only the latest sign-in appears in your bell. Mark it as read to dismiss it immediately. Each new sign-in replaces the previous alert, even if unread. The security email is separate and your email provider controls how long it remains in your mailbox."],
    ["Can I control cookies and browser storage?", "Essential storage supports sign-in and core features. Where Cookie Settings are available, you can review or change optional choices. Blocking essential cookies or storage may prevent parts of Growvelt from working."],
    ["How can I ask for a copy, correction, or deletion of my data?", "Contact support@growvelt.com from the email on your account and describe your request. The team may need to verify your identity, and some records may need to be retained for legal, payment, security, or dispute reasons."],
    ["Who can I contact for help?", "Use the Growvelt Help Assistant or Contact page for account, course, billing, teaching, or company-workspace questions. For a privacy request, write to support@growvelt.com."],
  ]],
] as const;

const content = {
  en: { eyebrow: "Growvelt help centre", title: "Questions about learning, careers, or working with Growvelt?", intro: "Start here for direct answers across Growvelt and Growvelt Careers. If your question is not covered, the team is ready to help.", contact: "Contact us", explore: "Explore courses", label: "Frequently asked questions", groups: [["Courses and certificates", [["How do I find a course?", "Use the published course catalog to search current courses by title, topic, category, level, and access details."], ["What does it take to earn a certificate?", "Certificates are issued from an eligible completed course record. Text and video activities must be completed, and required quizzes must be passed."], ["Can I verify a Growvelt certificate?", "Yes. Each issued certificate has a unique public verification code and a verification page."], ["Can I teach on Growvelt?", "You can apply to teach, then create a draft course for review once your Instructor access is approved."]]], ["Jobs and careers", [["Where do I apply for jobs?", "Growvelt Careers is the jobs experience. Use it to explore current opportunities and follow the application route for the role."], ["Does completing a course guarantee a job?", "No. Courses and certificates demonstrate completed learning, but no course or certificate guarantees an interview, offer, salary, visa, or employment outcome."], ["Can an employer work with Growvelt?", "Yes. Employers can visit Growvelt Careers for job and hiring tools, or contact us about an employer or workforce partnership."]]], ["Support and partnerships", [["How do I contact Growvelt?", "Use the Contact page for course support, account questions, jobs, career tools, teaching enquiries, or a general message."], ["What kinds of partnerships does Growvelt consider?", "Growvelt considers practical learning, workforce development, jobs and employer access, academic, nonprofit, community, and career-development initiatives."], ["Where can I get WhatsApp support?", "The Contact page and the site footer include Growvelt’s current WhatsApp support channel."]]]], },
  fr: { eyebrow: "Centre d’aide Growvelt", title: "Des questions sur l’apprentissage, la carrière ou la collaboration avec Growvelt ?", intro: "Trouvez ici des réponses directes sur Growvelt et Growvelt Careers. Si votre question n’est pas traitée, l’équipe est prête à vous aider.", contact: "Nous contacter", explore: "Explorer les cours", label: "Questions fréquentes", groups: [["Apprentissage et certificats", [["Comment trouver un cours ?", "Utilisez le catalogue de cours publiés pour rechercher les cours actuels par titre, sujet, catégorie, niveau et modalités d’accès."], ["Que faut-il pour obtenir un certificat ?", "Les certificats sont délivrés à partir d’un dossier de cours éligible et terminé. Les activités texte et vidéo doivent être achevées, et les quiz requis réussis."], ["Puis-je vérifier un certificat Growvelt ?", "Oui. Chaque certificat délivré possède un code public de vérification unique et une page de vérification."], ["Puis-je enseigner sur Growvelt ?", "Vous pouvez postuler pour enseigner, puis créer un brouillon de cours à examiner une fois votre accès formateur approuvé."]]], ["Emploi et carrière", [["Où postuler à des emplois ?", "Growvelt Careers est l’expérience emploi. Utilisez-la pour explorer les opportunités actuelles et suivre la procédure de candidature du poste."], ["Terminer un cours garantit-il un emploi ?", "Non. L’apprentissage et les certificats démontrent une formation achevée, mais aucun cours ou certificat ne garantit un entretien, une offre, un salaire, un visa ou un emploi."], ["Un employeur peut-il travailler avec Growvelt ?", "Oui. Les employeurs peuvent visiter Growvelt Careers pour les outils d’emploi et de recrutement, ou nous contacter pour un partenariat employeur ou de main-d’œuvre."]]], ["Assistance et partenariats", [["Comment contacter Growvelt ?", "Utilisez la page Contact pour l’aide aux cours, les questions de compte, l’emploi, les outils de carrière, les demandes d’enseignement ou un message général."], ["Quels types de partenariats Growvelt considère-t-il ?", "Growvelt considère les initiatives d’apprentissage pratique, de développement de la main-d’œuvre, d’accès à l’emploi et aux employeurs, académiques, associatives, communautaires et de développement de carrière."], ["Où obtenir l’assistance WhatsApp ?", "La page Contact et le pied de page du site indiquent le canal d’assistance WhatsApp actuel de Growvelt."]]]], },
  es: { eyebrow: "Centro de ayuda de Growvelt", title: "¿Preguntas sobre aprendizaje, carreras o cómo trabajar con Growvelt?", intro: "Comienza aquí para obtener respuestas directas sobre Growvelt y Growvelt Careers. Si tu pregunta no aparece, el equipo está listo para ayudarte.", contact: "Contáctanos", explore: "Explorar cursos", label: "Preguntas frecuentes", groups: [["Aprendizaje y certificados", [["¿Cómo encuentro un curso?", "Usa el catálogo de cursos publicados para buscar cursos actuales por título, tema, categoría, nivel y detalles de acceso."], ["¿Qué se necesita para obtener un certificado?", "Los certificados se emiten a partir de un registro de curso elegible y completado. Las actividades de texto y video deben completarse y los cuestionarios requeridos deben aprobarse."], ["¿Puedo verificar un certificado de Growvelt?", "Sí. Cada certificado emitido tiene un código público de verificación único y una página de verificación."], ["¿Puedo enseñar en Growvelt?", "Puedes solicitar enseñar y luego crear un borrador de curso para revisión una vez que se apruebe tu acceso de instructor."]]], ["Empleos y carreras", [["¿Dónde solicito empleos?", "Growvelt Careers es la experiencia de empleos. Úsala para explorar oportunidades actuales y seguir la ruta de solicitud para el puesto."], ["¿Completar un curso garantiza un empleo?", "No. El aprendizaje y los certificados demuestran formación completada, pero ningún curso o certificado garantiza una entrevista, oferta, salario, visa o resultado laboral."], ["¿Puede un empleador trabajar con Growvelt?", "Sí. Los empleadores pueden visitar Growvelt Careers para herramientas de empleo y contratación, o contactarnos sobre una colaboración de empleador o fuerza laboral."]]], ["Soporte y colaboraciones", [["¿Cómo contacto a Growvelt?", "Usa la página de contacto para soporte de cursos, preguntas de cuenta, empleos, herramientas de carrera, consultas de enseñanza o un mensaje general."], ["¿Qué tipos de colaboraciones considera Growvelt?", "Growvelt considera iniciativas de aprendizaje práctico, desarrollo de fuerza laboral, empleos y acceso de empleadores, académicas, sin fines de lucro, comunitarias y de desarrollo profesional."], ["¿Dónde obtengo soporte por WhatsApp?", "La página de contacto y el pie de página incluyen el canal actual de soporte por WhatsApp de Growvelt."]]]], },
} as const;

const partnershipAnswers = [
  [
    "Teaching, hiring and partnerships",
    [
      [
        "Can I apply again after my instructor application was declined?",
        "Sign in with the account you used to apply. Open your application, choose Edit and reapply, update your answers and submit them for another review."
      ],
      [
        "What should I do while my instructor application is under review?",
        "Check the application status in your account. You can prepare an outline and sample lesson while you wait. You only need to submit once."
      ],
      [
        "Where can I post a job for learners or graduates?",
        "Open Growvelt Careers and choose Post a job from the employer options. Include the location, responsibilities and how to apply. Manage applications in Careers."
      ],
      [
        "Does completing a course submit a job application?",
        "No. Find a vacancy on Growvelt Careers, read the requirements and apply separately. You can include a relevant project or certificate with your application."
      ],
      [
        "Can my organization propose a workshop?",
        "Open Partner with Growvelt and describe the audience, skills, timing and support you need. For staff access to courses, explore Team Training."
      ]
    ]
  ],
  [
    "Enseignement, recrutement et partenariats",
    [
      [
        "Puis-je postuler à nouveau après un refus ?",
        "Ouvrez votre candidature avec le même compte. Modifiez vos réponses et soumettez à nouveau la candidature."
      ],
      [
        "Que faire pendant l’examen de ma candidature ?",
        "Consultez son statut dans votre compte et préparez votre plan de cours. Un seul envoi suffit."
      ],
      [
        "Où publier une offre d’emploi ?",
        "Sur Growvelt Careers, choisissez la publication d’une offre dans les options employeur. Précisez le lieu et les missions."
      ],
      [
        "Terminer un cours envoie-t-il une candidature ?",
        "Non. Choisissez une offre sur Growvelt Careers et postulez séparément."
      ],
      [
        "Comment proposer un atelier ?",
        "Sur la page des partenariats, décrivez le public, les compétences et les dates souhaitées."
      ]
    ]
  ],
  [
    "Enseñanza, contratación y alianzas",
    [
      [
        "¿Puedo volver a solicitar ser instructor tras un rechazo?",
        "Abre la solicitud con la misma cuenta, edita las respuestas y vuelve a enviarla para su revisión."
      ],
      [
        "¿Qué hago mientras revisan mi solicitud?",
        "Consulta el estado en tu cuenta y prepara el temario. Basta con enviarla una vez."
      ],
      [
        "¿Dónde publico una vacante?",
        "En Growvelt Careers elige publicar una oferta en las opciones para empresas. Indica la ubicación y las funciones."
      ],
      [
        "¿Terminar un curso envía una solicitud de empleo?",
        "No. Busca una vacante en Growvelt Careers y postúlate por separado."
      ],
      [
        "¿Cómo propongo un taller?",
        "En la página de alianzas indica el público, las competencias y las fechas previstas."
      ]
    ]
  ]
] as const;

const certificateDesignAnswers = [
  [
    "Certificate design",
    [
      [
        "Where do I design a certificate for my course?",
        "In your Instructor Workspace, open My Courses and edit a course. For a draft, go to Cover and find Certificate design. You can also edit the design on a published course. The standard template works without any uploads."
      ],
      [
        "What does Upload frame image do?",
        "It adds a decorative border to the standard template. For example, upload a landscape image with a gold pattern around the edges. Growvelt keeps only the outer edge and clears the centre. Skip this step to keep the built-in frame."
      ],
      [
        "How do I use my own certificate design?",
        "Select Use my own design and upload a blank A4 landscape image. Keep your heading near the top and leave the centre and bottom clear for learner details and verification. Check the sample preview for overlaps, then select Save certificate design."
      ],
      [
        "Which files can I upload for the design, logo or signature?",
        "Use PNG, JPEG or WebP images up to 4 MB each. If your design is a PDF, export it as a PNG first. If the combined design is too large, simplify or compress the images. You can choose an accent color and add a logo or signature. Anyone with a copy of the certificate can see the signature."
      ],
      [
        "Who fills in the learner’s name, and when?",
        "Growvelt uses the name on the learner’s profile once they complete an eligible course and meet its assessment requirements. Growvelt adds the course title, dates and verification code. Learners can open Certificates in their dashboard. The sample preview does not issue a certificate."
      ],
      [
        "Will changing the design update certificates already issued?",
        "No. Each certificate keeps the design it had when issued. A saved change applies only to future certificates for that course. Use the editor preview to check a new design."
      ]
    ]
  ],
  [
    "Création de certificats",
    [
      [
        "Où personnaliser le certificat de mon cours ?",
        "Dans l’espace formateur, ouvrez Mes cours et modifiez le cours. Pour un brouillon, allez à l’étape de couverture et cherchez la section du certificat. Le modèle standard fonctionne sans image."
      ],
      [
        "À quoi sert l’image du cadre ?",
        "Elle décore le bord du modèle standard. Importez une image au format paysage avec un motif sur le pourtour. Seul le bord est conservé. Sans image, le cadre par défaut reste en place."
      ],
      [
        "Comment utiliser ma propre création ?",
        "Choisissez votre propre modèle et importez une image A4 vierge au format paysage. Placez le titre en haut et laissez le centre et le bas libres. Vérifiez l’aperçu et enregistrez le modèle."
      ],
      [
        "Quels fichiers utiliser pour le modèle, le logo ou la signature ?",
        "Utilisez des images PNG, JPEG ou WebP de 4 Mo maximum chacune. Exportez un PDF en PNG. Si l’ensemble est trop volumineux, compressez les images. La couleur est personnalisable. Le logo et la signature sont facultatifs. Toute personne ayant une copie verra la signature."
      ],
      [
        "Qui renseigne le nom de l’apprenant et quand ?",
        "Une fois le cours éligible terminé et les évaluations requises réussies, Growvelt ajoute le nom du profil, le titre du cours, les dates et le code de vérification. Consultez Certificats dans le tableau de bord. L’aperçu ne délivre aucun certificat."
      ],
      [
        "Les certificats déjà délivrés changent-ils ?",
        "Non. Le nouveau modèle s’applique uniquement aux futurs certificats de ce cours. Consultez l’aperçu pour vérifier vos modifications."
      ]
    ]
  ],
  [
    "Diseño de certificados",
    [
      [
        "¿Dónde personalizo el certificado de mi curso?",
        "En el espacio del instructor, abre Mis cursos y edita el curso. Si es un borrador, ve a Portada y busca Diseño de certificados. La plantilla estándar funciona sin subir imágenes."
      ],
      [
        "¿Para qué sirve subir una imagen de marco?",
        "Añade un borde decorativo a la plantilla estándar. Sube una imagen horizontal con un diseño en los bordes. Solo se conserva el borde exterior. Puedes omitir este paso para mantener el marco predeterminado."
      ],
      [
        "¿Cómo uso mi propio diseño?",
        "Elige usar tu propio diseño y sube una plantilla A4 horizontal en blanco. Coloca el título arriba y deja libres el centro y la parte inferior. Revisa la vista previa y guarda el diseño."
      ],
      [
        "¿Qué archivos puedo subir para el diseño, el logotipo o la firma?",
        "Usa imágenes PNG, JPEG o WebP de hasta 4 MB cada una. Exporta los PDF a PNG. Si el conjunto es demasiado grande, comprime las imágenes. Puedes elegir un color y añadir un logotipo o una firma. Cualquier persona con una copia podrá ver la firma."
      ],
      [
        "¿Quién completa el nombre del estudiante y cuándo?",
        "Al completar un curso apto y aprobar las evaluaciones requeridas, Growvelt añade el nombre del perfil, el título del curso, las fechas y el código de verificación. Abre Certificados en tu panel. La vista previa no emite certificados."
      ],
      [
        "¿Cambian los certificados ya emitidos?",
        "No. Los cambios solo se aplican a futuros certificados de ese curso. Usa la vista previa para revisar el diseño nuevo."
      ]
    ]
  ]
] as const;

const currencyAnswers = [
  ["Currencies and international payments", [
    ["When can I pay in US dollars?", "USD checkout is coming soon. Growvelt will enable it after payment provider approval and completion of the checkout, refund and settlement checks. NGN checkout remains available where enabled."],
    ["How will dollar course prices be calculated?", "The planned USD price uses a current exchange rate to convert the course’s Naira price. Before paying, you will see the exact currency and amount of your order. The selected currency is remembered in your browser or installed app."],
    ["Can instructors earn and withdraw in US dollars?", "Growvelt plans to record USD and NGN earnings separately using the commercial terms for each verified sale, including the standard earnings protection period. USD withdrawals are coming soon and will depend on verified payout methods and country eligibility."],
    ["Can I convert or combine my balances?", "Currency selection changes the payment or earnings view. It does not convert existing earnings or combine USD and NGN balances. Supported withdrawal destinations and currencies will be confirmed before USD payouts launch."],
  ]],
  ["Devises et paiements internationaux", [
    ["Quand pourrai-je payer en dollars américains ?", "Les paiements en USD seront disponibles après l’approbation du prestataire et les vérifications du paiement, des remboursements et des versements. Le paiement en NGN reste disponible lorsqu’il est activé."],
    ["Comment le prix en dollars sera-t-il calculé ?", "Le prix en USD sera calculé à partir du prix en nairas et d’un taux de change actualisé. La devise et le montant final seront affichés avant le paiement. Votre préférence est mémorisée dans votre navigateur ou application installée."],
    ["Les formateurs pourront-ils gagner et retirer des dollars ?", "Les gains en USD et NGN seront comptabilisés séparément selon les conditions de chaque vente vérifiée, avec la période de protection habituelle. Les retraits en USD seront disponibles selon les moyens de versement vérifiés et les pays pris en charge."],
    ["Puis-je convertir ou combiner mes soldes ?", "Le sélecteur change l’affichage de la devise. Il ne convertit pas les gains existants et ne combine pas les soldes en USD et NGN."],
  ]],
  ["Monedas y pagos internacionales", [
    ["¿Cuándo podré pagar en dólares estadounidenses?", "Los pagos en USD estarán disponibles tras la aprobación del proveedor y las comprobaciones de pagos, reembolsos y liquidaciones. El pago en NGN sigue disponible donde está habilitado."],
    ["¿Cómo se calculará el precio en dólares?", "El precio en USD se calculará a partir del precio en nairas con un tipo de cambio actualizado. Verás la moneda y el importe final antes de pagar. Tu preferencia se guarda en tu navegador o aplicación instalada."],
    ["¿Podrán los instructores ganar y retirar dólares?", "Los ingresos en USD y NGN se contabilizarán por separado según las condiciones de cada venta verificada, incluido el período habitual de protección. Los retiros en USD dependerán de métodos verificados y de los países admitidos."],
    ["¿Puedo convertir o combinar mis saldos?", "El selector cambia la vista de moneda. No convierte ingresos existentes ni combina los saldos en USD y NGN."],
  ]],
] as const;

const liveSessionAnswers = [
  ["Live sessions", [
    ["Does every course have live sessions?", "Live sessions are optional group Q&As. Instructors decide when to offer them. If you miss one, you can still ask your instructor privately in Course Questions."],
    ["How do I join a live session?", "Open your enrolled course overview or select the course in Course Questions. Check the date and time in your time zone. Select Join live session to open Google Meet in a separate tab or app. The host may need to admit you."],
    ["Why can’t I see the join button?", "The learner link appears 10 minutes before the start and disappears at the scheduled end. Check that you’re signed in with the enrolled account and viewing the right course. Refresh the page and ask your instructor if the schedule is missing."],
    ["How do I schedule a session as an instructor?", "In Student Questions, choose a published course you teach and select Schedule session. Paste a new Google Meet link, choose a future start time in your time zone and a duration, then select Save session. Each course can have one session at a time. Enrolled learners get a bell alert when you schedule, change or cancel a session. Email depends on available sending capacity. Check Course Questions for the latest details."],
    ["How do I change or cancel a live session?", "Select the course in Student Questions. Use Edit to change the details, or select Cancel session and check the course name and time. Choose Keep session to go back or Cancel session to remove it from Growvelt. The Google Meet link remains active. Manage it separately in Google."],
  ]],
  ["Sessions en direct", [
    ["Tous les cours proposent-ils des sessions en direct ?", "Ces échanges en groupe sont facultatifs. Chaque formateur choisit quand les proposer. En cas d’absence, vous pouvez poser votre question en privé dans les questions du cours."],
    ["Comment rejoindre une session ?", "Ouvrez la présentation du cours auquel vous êtes inscrit ou sélectionnez-le dans les questions du cours. Vérifiez l’heure locale puis choisissez Rejoindre la session. Google Meet s’ouvre dans un autre onglet ou dans l’application. L’hôte peut devoir vous accepter."],
    ["Pourquoi le bouton est-il absent ?", "Le lien apparaît 10 minutes avant le début et disparaît à la fin prévue. Vérifiez le compte utilisé pour votre inscription et le cours sélectionné. Actualisez la page puis contactez le formateur si la session reste introuvable."],
    ["Comment planifier une session en tant que formateur ?", "Dans les questions des apprenants, choisissez un cours publié que vous enseignez puis Planifier une session. Collez un nouveau lien Google Meet, choisissez une date et une heure à venir dans votre fuseau horaire et une durée, puis cliquez sur Enregistrer. Une seule session est possible à la fois par cours. Les inscrits reçoivent une notification à chaque création, modification ou annulation. L’envoi du courriel dépend du quota disponible. Consultez les questions du cours pour les dernières informations."],
    ["Comment modifier ou annuler une session ?", "Sélectionnez le cours puis Modifier ou Annuler la session. Vérifiez le titre du cours et l’heure avant de confirmer. Vous pouvez revenir en arrière pour conserver la session. L’annulation la retire de Growvelt. Le lien Google Meet reste actif et se gère séparément dans Google."],
  ]],
  ["Sesiones en vivo", [
    ["¿Todos los cursos tienen sesiones en vivo?", "Son encuentros opcionales de preguntas en grupo. Cada instructor decide cuándo ofrecerlos. Si no puedes asistir, puedes preguntar en privado en las preguntas del curso."],
    ["¿Cómo me uno a una sesión?", "Abre el resumen del curso en el que estás inscrito o selecciónalo en las preguntas del curso. Comprueba la hora local y pulsa Unirse a la sesión. Google Meet se abre en otra pestaña o en la aplicación. Es posible que el anfitrión deba admitirte."],
    ["¿Por qué no veo el botón para unirme?", "El enlace aparece 10 minutos antes del inicio y desaparece a la hora de finalización prevista. Comprueba la cuenta con la que te inscribiste y el curso elegido. Actualiza la página y consulta al instructor si la sesión sigue sin aparecer."],
    ["¿Cómo programo una sesión como instructor?", "En las preguntas de los estudiantes, elige un curso publicado que impartes y pulsa Programar sesión. Pega un enlace nuevo de Google Meet, elige una fecha y hora futuras en tu zona horaria y una duración, y pulsa Guardar sesión. Solo puedes tener una sesión por curso a la vez. Los inscritos reciben una notificación al programar, cambiar o cancelar una sesión. El correo depende del cupo disponible. Consulta las preguntas del curso para ver los últimos detalles."],
    ["¿Cómo modifico o cancelo una sesión?", "Selecciona el curso y pulsa Editar o Cancelar sesión. Revisa el título del curso y la hora antes de confirmar. Puedes volver atrás para conservar la sesión. Al cancelar, se elimina de Growvelt. El enlace de Google Meet sigue activo y se gestiona por separado en Google."],
  ]],
] as const;

const localizedContent = {
  ...content,
  en: { ...content.en, groups: [...content.en.groups, ...additionalLearningGroups, partnershipAnswers[0], certificateDesignAnswers[0], currencyAnswers[0], liveSessionAnswers[0], resourceTopic("en")] },
  fr: { ...content.fr, groups: [...content.fr.groups, partnershipAnswers[1], certificateDesignAnswers[1], currencyAnswers[1], liveSessionAnswers[1], resourceTopic("fr")] },
  es: { ...content.es, groups: [...content.es.groups, partnershipAnswers[2], certificateDesignAnswers[2], currencyAnswers[2], liveSessionAnswers[2], resourceTopic("es")] },
};

const discoveryCopy = {
  en: { title: "Answers that help.", accent: "Confident next steps.", search: "Search help answers", placeholder: "Search a question or topic…", topics: "Browse by topic", all: "All questions", result: "answer", results: "answers", clear: "Reset search and topic", help: "Still need a hand?", helpCopy: "For a question about your own account or course, speak with the Growvelt team.", empty: "Let’s try another question.", emptyCopy: "Try a shorter phrase or reset your search and topic to browse every answer.", reading: "Helpful answers, all in one place" },
  fr: { title: "Des réponses claires.", accent: "Pour avancer sereinement.", search: "Rechercher dans l’aide", placeholder: "Rechercher une question ou un sujet…", topics: "Parcourir par thème", all: "Toutes les questions", result: "réponse", results: "réponses", clear: "Réinitialiser la recherche et le thème", help: "Besoin d’un coup de main ?", helpCopy: "Pour une question sur votre compte ou votre cours, contactez l’équipe Growvelt.", empty: "Essayons une autre question.", emptyCopy: "Essayez une expression plus courte ou réinitialisez la recherche et le thème pour voir toutes les réponses.", reading: "Des réponses utiles au même endroit" },
  es: { title: "Respuestas claras.", accent: "Próximos pasos con confianza.", search: "Buscar respuestas de ayuda", placeholder: "Buscar una pregunta o un tema…", topics: "Explorar por tema", all: "Todas las preguntas", result: "respuesta", results: "respuestas", clear: "Restablecer búsqueda y tema", help: "¿Necesitas una mano?", helpCopy: "Si tienes una pregunta sobre tu cuenta o curso, habla con el equipo Growvelt.", empty: "Probemos otra pregunta.", emptyCopy: "Prueba una frase más corta o restablece la búsqueda y el tema para ver todas las respuestas.", reading: "Respuestas útiles en un solo lugar" },
};

const topicIcons = [BookOpen, BriefcaseBusiness, LifeBuoy, MessageCircle, BookOpen, BriefcaseBusiness, BookOpen, LifeBuoy, MessageCircle];
function normalizeAnswerSearch(value: string) { return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim(); }

export function FaqPageContent() {
  const { locale } = useLanguage();
  const text = localizedContent[locale];
  const copy = discoveryCopy[locale];
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<number | null>(null);
  const term = normalizeAnswerSearch(query);
  const groups = text.groups.map(([title, items], index) => ({ title, index, items: items.filter(([question, answer]) => normalizeAnswerSearch(`${question} ${answer}`).includes(term)) })).filter((group) => (topic === null || topic === group.index) && group.items.length > 0);
  const resultCount = groups.reduce((total, group) => total + group.items.length, 0);
  const hasFilters = Boolean(query || topic !== null);
  const reset = () => { setQuery(""); setTopic(null); };

  return <main id="public-main" className={styles.page}>
    <section className={styles.hero} aria-labelledby="faq-title"><div className={styles.heroInner}><p className={styles.eyebrow}><LifeBuoy aria-hidden="true" size={17} />{text.eyebrow}</p><h1 id="faq-title">{copy.title}<span>{copy.accent}</span></h1><p className={styles.intro}>{text.intro}</p><div className={styles.search}><Search aria-hidden="true" size={22} /><label className="sr-only" htmlFor="faq-answer-search">{copy.search}</label><input id="faq-answer-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy.placeholder} maxLength={120} aria-controls="faq-answers" /></div></div><span className={styles.heroOrbit} aria-hidden="true" /></section>
    <div className={styles.layout}>
      <aside className={styles.sidebar}><nav aria-label={copy.topics}><p className={styles.topicLabel}>{copy.topics}</p><div className={styles.topicButtons}><button type="button" aria-pressed={topic === null} onClick={() => setTopic(null)}><span>{copy.all}</span><span className={styles.count}>{text.groups.reduce((total, [, items]) => total + items.length, 0)}</span></button>{text.groups.map(([title, items], index) => { const Icon = topicIcons[index] ?? LifeBuoy; return <button type="button" aria-pressed={topic === index} onClick={() => setTopic(index)} key={title}><Icon aria-hidden="true" size={19} /><span>{title}</span><span className={styles.count}>{items.length}</span></button>; })}</div></nav><section className={styles.support}><MessageCircle aria-hidden="true" size={27} /><h2>{copy.help}</h2><p>{copy.helpCopy}</p><Link href="/contact">{text.contact}<ArrowUpRight aria-hidden="true" size={18} /></Link></section></aside>
      <section className={styles.answers} id="faq-answers" aria-label={text.label}><header className={styles.resultsHeader}><p aria-live="polite" aria-atomic="true">{resultCount} {resultCount === 1 ? copy.result : copy.results}<span>{copy.reading}</span></p>{hasFilters ? <button type="button" onClick={reset}>{copy.clear}<X aria-hidden="true" size={16} /></button> : null}</header>{groups.length ? groups.map(({ title, items, index }) => <section className={styles.group} aria-labelledby={`faq-topic-${index}`} key={title}><div className={styles.groupHeading}><span aria-hidden="true">0{index + 1}</span><h2 id={`faq-topic-${index}`}>{title}</h2></div>{items.map(([question, answer]) => <details key={`${locale}-${question}`}><summary>{question}<span aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</section>) : <div className={styles.empty}><Search aria-hidden="true" size={32} /><h2>{copy.empty}</h2><p>{copy.emptyCopy}</p></div>}</section>
    </div>
  </main>;
}
