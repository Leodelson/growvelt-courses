"use client";

import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { careersAbsoluteUrl } from "@/app/lib/site-urls.mjs";
import { useLanguage } from "@/app/components/language-provider";
import styles from "./blog-page-content.module.css";

const journal = {
  en: {
    title: "Growvelt Journal", courses: "Explore courses", jobs: "Explore careers",
    articles: [
      ["Learning", "What can you make in one evening?", "Pick a small project before choosing your next course. A café menu, a booking page or a monthly budget gives you a way to test what you learn.", "Start with a rough version. If you’re building a booking page, write down the information you need from a customer. Try making the form and note where you get stuck. Now look for a lesson that solves that particular problem.", "Close the lesson and try again from memory. Ask a friend to make a booking without your help. Where they hesitate is a good place to start your next session."],
      ["Teaching", "Plan a first lesson learners can finish", "For a photography class, ask learners to take two portraits near a window. Change the direction of the light between shots.", "Show your own pair of photos first. Explain one change you made and ask learners to describe how the shadows moved in theirs. Give them a clear way to judge their work before introducing the next technique."],
      ["Design", "Test a poster at phone size", "Shrink the design to the size of a feed thumbnail. Give someone five seconds to look at it, then ask what’s happening, when and where.", "If they remember the illustration but miss the date, adjust the size or contrast of the date. Change one thing at a time and repeat the test with another reader."],
      ["Business", "Find the hidden cost in a customer order", "Follow one order from the first message to delivery. Record the time spent answering questions, preparing a quote, packing and arranging transport.", "Add materials, delivery and the cost of your time. Compare that total with the price you quoted. If revisions take the most time, try specifying how many are included in your next quote."],
      ["Digital marketing", "Which message earns a registration?", "Write two invitations to the same workshop. Lead one with the topic and the other with the project participants will take home.", "Keep the audience and landing page consistent. Give each invitation a separate tracking link and compare completed registrations per visitor. With only a few visits, treat the result as a clue and test again."],
      ["Hiring", "Make a work sample useful to both sides", "A short brief gives candidates a fair chance to show how they think. Describe the task, the time available and what you’ll assess.", "Use a fictional example and give everyone the same instructions. If you’re applying, include a short note explaining one tradeoff you made and what you’d improve with more time."]
    ]
  },
  fr: {
    title: "Journal Growvelt", courses: "Explorer les cours", jobs: "Explorer les emplois",
    articles: [
      ["Apprentissage", "Que créer en une soirée ?", "Choisissez un petit projet, comme une page de réservation. Faites une première version et repérez les difficultés.", "Cherchez un cours qui répond à votre question. Recommencez ensuite sans aide et demandez à un proche de tester la page."],
      ["Enseignement", "Un premier cours de photographie", "Prenez deux portraits près d’une fenêtre en changeant la direction de la lumière.", "Montrez les deux images et demandez aux élèves de reproduire l’exercice puis de décrire les ombres."],
      ["Design", "Une affiche lisible sur téléphone", "Montrez la miniature pendant cinq secondes. Le lecteur a-t-il retenu la date et le lieu ?", "Ajustez le contraste de la date puis recommencez avec une autre personne."],
      ["Entreprise", "Combien coûte une commande ?", "Notez le temps passé à préparer le devis, emballer et organiser la livraison.", "Ajoutez les fournitures, le transport et votre temps. Comparez ce coût au prix annoncé."],
      ["Marketing", "Quelle invitation attire des participants ?", "Testez deux invitations au même atelier, l’une axée sur le sujet et l’autre sur le projet final.", "Utilisez deux liens distincts et comparez les inscriptions par visiteur."],
      ["Recrutement", "Un exercice utile aux candidats", "Précisez la tâche, la durée et les critères avant l’exercice.", "Utilisez un cas fictif identique pour chaque candidat. Demandez une courte explication des choix effectués."]
    ]
  },
  es: {
    title: "Revista Growvelt", courses: "Explorar cursos", jobs: "Explorar empleos",
    articles: [
      ["Aprendizaje", "¿Qué puedes crear en una tarde?", "Elige un proyecto pequeño, como una página de reservas. Crea un borrador y anota dónde necesitas ayuda.", "Busca una lección que resuelva esa duda. Repite el ejercicio de memoria y pide a otra persona que pruebe la página."],
      ["Enseñanza", "Una primera clase de fotografía", "Haz dos retratos junto a una ventana cambiando la dirección de la luz.", "Muestra las dos fotos y pide a tus estudiantes que repitan el ejercicio y describan las sombras."],
      ["Diseño", "Prueba tu cartel en el móvil", "Muestra la miniatura durante cinco segundos. ¿Se recuerdan la fecha y el lugar?", "Cambia el contraste de la fecha y prueba con otra persona."],
      ["Negocios", "¿Cuánto cuesta un pedido?", "Anota el tiempo que dedicas al presupuesto, al embalaje y al envío.", "Suma los materiales, el transporte y tu tiempo. Compara el coste con el precio ofrecido."],
      ["Marketing", "¿Qué invitación consigue inscripciones?", "Prueba dos invitaciones al mismo taller. Destaca el tema en una y el proyecto final en la otra.", "Utiliza enlaces distintos y compara las inscripciones por visitante."],
      ["Contratación", "Una prueba útil para los candidatos", "Explica la tarea, el tiempo disponible y los criterios de evaluación.", "Usa el mismo caso ficticio para todos. Pide una breve explicación de las decisiones tomadas."]
    ]
  }
};

export function BlogPageContent() {
  const { locale } = useLanguage();
  const { title, courses, jobs, articles } = journal[locale];
  const [[topic, headline, ...body], ...stories] = articles;
  return <main id="public-main" className={styles.journal}>
    <h1>{title}</h1>
    <article className={styles.lead}>
      <span>{topic}</span>
      <div><h2>{headline}</h2>{body.map(line => <p key={line}>{line}</p>)}</div>
    </article>
    {stories.map(([category, heading, ...lines]) => <details key={category}>
      <summary><span>{category}</span><h2>{heading}</h2><Plus aria-hidden="true" /></summary>
      <div>{lines.map(line => <p key={line}>{line}</p>)}</div>
    </details>)}
    <nav><Link href="/learn">{courses}<ArrowUpRight aria-hidden="true" /></Link>
      <a href={careersAbsoluteUrl("/")}>{jobs}<ArrowUpRight aria-hidden="true" /></a></nav>
  </main>;
}
