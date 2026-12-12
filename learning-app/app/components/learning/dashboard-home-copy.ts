import type { Locale } from "@/app/lib/i18n";

const en = {
  eyebrow: "Growvelt Learning",
  title: "What will you learn next?",
  intro: "Discover courses from independent instructors, try a hands-on project, or pick up where you left off.",
  browseCatalog: "Explore catalog",
  browseSubjects: "Browse by subject",
  moreCourses: "More courses on Growvelt",
  featured: "Featured courses",
  viewCourse: "View course",
  artwork: "Spotlight artwork",
  image: "Show image",
  pause: "Pause image rotation",
  play: "Start image rotation",
};

export const dashboardHomeCopy: Record<Locale, typeof en> = {
  en,
  fr: {
    eyebrow: "Growvelt Learning",
    title: "Développez les compétences pour votre prochaine étape.",
    intro: "Découvrez des cours pratiques en technologie, en gestion et dans d’autres domaines.",
    browseCatalog: "Explorer le catalogue",
    browseSubjects: "Parcourir par sujet",
    moreCourses: "Plus de cours sur Growvelt",
    featured: "Cours à la une",
    viewCourse: "Voir le cours",
    artwork: "Images à la une",
    image: "Afficher l’image",
    pause: "Mettre le défilement en pause",
    play: "Lancer le défilement",
  },
  es: {
    eyebrow: "Growvelt Learning",
    title: "Desarrolla habilidades para tu próximo paso.",
    intro: "Explora cursos prácticos de tecnología, negocios y más.",
    browseCatalog: "Explorar catálogo",
    browseSubjects: "Explorar por tema",
    moreCourses: "Más cursos en Growvelt",
    featured: "Cursos destacados",
    viewCourse: "Ver curso",
    artwork: "Imágenes destacadas",
    image: "Mostrar imagen",
    pause: "Pausar rotación de imágenes",
    play: "Iniciar rotación de imágenes",
  },
};
