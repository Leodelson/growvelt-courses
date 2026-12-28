import type { Locale } from "./i18n";
import { instructorResourceFaqs } from "./resource-faqs";

export const additionalInstructorFaqs: Record<Locale, { title: string; copy: string }[]> = {
  en: [
    ...instructorResourceFaqs("en"),
    { title: "Will Growvelt promote my course?", copy: "Yes. Growvelt features courses that meet our quality standards in Explore and related discovery pages. We also select courses for marketing and social campaigns. Campaign selection depends on audience fit, so a specific course is not guaranteed to appear in every campaign." },
    { title: "Can I promote my own course?", copy: "Yes. You can share the public course page and advertise it to people who may benefit. Use accurate descriptions, only use images or materials you own or are licensed to use, and do not promise outcomes that the course cannot guarantee." },
    { title: "What does a quality review look for?", copy: "Reviewers look for a focused subject, accurate course details, a logical curriculum, clear explanations, useful examples or practice, and a polished learner experience. Make sure audio is easy to understand and visuals are readable." },
    { title: "Does instructor approval publish my course?", copy: "No. Instructor approval lets you build courses in your workspace. Each finished course must be submitted and approved separately before learners can find or enroll in it." },
    { title: "Can I use material created by someone else?", copy: "Only when you have permission or a license that allows your intended use. Give required attribution and do not upload copyrighted videos, slides, images, or text without authorization." },
  ],
  fr: [
    ...instructorResourceFaqs("fr"),
    { title: "Growvelt fera-t-il la promotion de mon cours ?", copy: "Oui. Growvelt met en avant dans Explore et sur ses pages de découverte les cours qui répondent à ses critères de qualité. Certains cours sont également sélectionnés pour des campagnes marketing ou sur les réseaux sociaux, selon leur pertinence pour le public visé." },
    { title: "Puis-je promouvoir mon cours moi-même ?", copy: "Oui. Vous pouvez partager la page publique du cours et en faire la promotion auprès des personnes concernées. Utilisez des descriptions exactes, uniquement des images et ressources que vous possédez ou êtes autorisé à utiliser, et ne promettez pas de résultats garantis." },
    { title: "Quels critères sont examinés pour la qualité ?", copy: "L’équipe vérifie notamment que le sujet est ciblé, les informations exactes, le programme cohérent, les explications claires, les exemples ou exercices utiles et l’expérience soignée. Le son doit être compréhensible et les visuels lisibles." },
    { title: "L’approbation comme formateur publie-t-elle mon cours ?", copy: "Non. L’approbation comme formateur vous permet de créer des cours dans votre espace. Chaque cours terminé doit être soumis et approuvé séparément avant d’être visible ou accessible aux apprenants." },
    { title: "Puis-je utiliser le contenu créé par quelqu’un d’autre ?", copy: "Uniquement si vous avez une autorisation ou une licence couvrant l’usage prévu. Respectez les obligations d’attribution et ne téléversez pas de vidéos, diapositives, images ou textes protégés sans autorisation." },
  ],
  es: [
    ...instructorResourceFaqs("es"),
    { title: "¿Growvelt promocionará mi curso?", copy: "Sí. Growvelt destaca en Explorar y en otras páginas de descubrimiento los cursos que cumplen sus estándares de calidad. También seleccionamos cursos para campañas de marketing y redes sociales según su relevancia para el público; un curso concreto no tiene garantizada su inclusión en cada campaña." },
    { title: "¿Puedo promocionar mi curso por mi cuenta?", copy: "Sí. Puedes compartir la página pública del curso y anunciarlo a personas a quienes les resulte útil. Usa descripciones precisas, imágenes y materiales propios o con licencia, y no prometas resultados que el curso no pueda garantizar." },
    { title: "¿Qué se revisa para evaluar la calidad?", copy: "Se revisan un tema concreto, información precisa, un programa coherente, explicaciones claras, ejemplos o prácticas útiles y una experiencia cuidada. El audio debe entenderse y los elementos visuales deben ser legibles." },
    { title: "¿La aprobación como instructor publica mi curso?", copy: "No. La aprobación como instructor te permite crear cursos en tu espacio. Cada curso terminado debe enviarse y aprobarse por separado antes de que los estudiantes puedan encontrarlo o inscribirse." },
    { title: "¿Puedo usar material creado por otra persona?", copy: "Solo si tienes permiso o una licencia que cubra el uso previsto. Incluye la atribución requerida y no subas videos, diapositivas, imágenes o textos protegidos sin autorización." },
  ],
};
