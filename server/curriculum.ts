import { db } from "./db.ts";

export const SENEGAL_CLASSES = [
  "CI",
  "CP",
  "CE1",
  "CE2",
  "CM1",
  "CM2",
  "6e",
  "5e",
  "4e",
  "3e",
  "Seconde",
  "Première",
  "Terminale",
] as const;

export const SENEGAL_SERIES = ["", "L1", "L2", "L'", "S1", "S2", "S3", "G / STEG", "T"] as const;

export const SENEGAL_SUBJECTS = [
  "Mathématiques",
  "Français",
  "Philosophie",
  "Histoire",
  "Géographie",
  "Physique",
  "Chimie",
  "Sciences de la vie et de la Terre",
  "Anglais",
  "Économie",
  "Informatique",
  "Éducation civique et morale",
] as const;

interface SeedCurriculumItem {
  classe: string;
  serie: string;
  matiere: string;
  chapitre: string;
  lecon: string;
  objectifs: string;
  contenu_officiel: string;
  exercices: {
    question: string;
    indice: string;
    corrige: string;
  }[];
  source_officielle: string;
  type_source: "officiel" | "complementaire";
  date_verification: string;
}

const CURRICULUM_SEED: SeedCurriculumItem[] = [
  {
    classe: "CI",
    serie: "Toutes",
    matiere: "Français",
    chapitre: "Lecture et maîtrise du code",
    lecon: "Les voyelles simples et la formation des syllabes (a, i, o, u, e)",
    objectifs: "Reconnaître les voyelles à l'oral et à l'écrit, associer une consonne simple (m, p, l, t) à une voyelle pour lire une syllabe.",
    contenu_officiel:
      "Programme de l'Élémentaire (CEB Sénégal — CI). Progression phonémique : identification auditive des sons, tracé de la lettre, fusion syllabique (ma, mi, mo, mu ; pa, pi, po, pu). Exemples ancrés dans le quotidien : papa, maman, mil, cola.",
    exercices: [
      {
        question: "Lis et recopie les syllabes formées avec la lettre M : ma, mi, mo, mu.",
        indice: "Prononce d'abord le son 'mmm' puis ouvre la bouche pour la voyelle.",
        corrige: "ma (comme maman), mi (comme mil), mo (comme moto), mu (comme mur).",
      },
      {
        question: "Trouve un mot qui commence par la syllabe 'pa'.",
        indice: "Pense à la famille ou à l'école.",
        corrige: "Exemples : papa, panier, papier.",
      },
    ],
    source_officielle: "Ministère de l'Éducation nationale du Sénégal — Curriculum de l'Éducation de Base (CEB Étape 1)",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "CM2",
    serie: "Toutes",
    matiere: "Mathématiques",
    chapitre: "Activités numériques et résolution de problèmes",
    lecon: "La proportionnalité, les pourcentages et les partages (préparation au CFEE)",
    objectifs: "Calculer une quatrième proportionnelle, appliquer un pourcentage simple et résoudre un problème de partage inégal ou proportionnel.",
    contenu_officiel:
      "Au CM2 (préparation à l'Entrée en 6e et au CFEE), la règle de trois et le passage par l'unité permettent de résoudre les situations de prix, de vitesse moyenne et de remise commerciale.",
    exercices: [
      {
        question: "Un commerçant à Kaolack vend un sac de riz à 18 000 F CFA. Il accorde une remise de 10 % à une cliente. Quel est le montant de la remise et le prix payé ?",
        indice: "Calcule d'abord 10 % de 18 000 F CFA (diviser par 10), puis soustrais cette remise du prix initial.",
        corrige: "Remise = (18 000 × 10) / 100 = 1 800 F CFA. Prix payé = 18 000 - 1 800 = 16 200 F CFA.",
      },
      {
        question: "Un car de transport roule à la vitesse constante de 60 km/h. Quelle distance parcourt-il en 2 h 30 min ?",
        indice: "2 h 30 min correspond à 2,5 heures.",
        corrige: "Distance = 60 × 2,5 = 150 km.",
      },
    ],
    source_officielle: "MEN Sénégal — Guide pédagogique Mathématiques Étape 3 (CM1-CM2) & Annales CFEE",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "CM2",
    serie: "Toutes",
    matiere: "Éducation civique et morale",
    chapitre: "Vivre ensemble et symboles de la République",
    lecon: "Les symboles de la République du Sénégal et les devoirs du citoyen",
    objectifs: "Connaître le drapeau, la devise, l'hymne national et comprendre l'importance du respect du bien public.",
    contenu_officiel:
      "La devise du Sénégal est : « Un Peuple – Un But – Une Foi ». Le drapeau comprend trois bandes verticales : vert, or (frappé d'une étoile verte à cinq branches) et rouge. L'hymne national « Pincez tous vos koras, frappez les balafons » a été écrit par Léopold Sédar Senghor.",
    exercices: [
      {
        question: "Cite les trois couleurs du drapeau sénégalais et explique ce qu'elles symbolisent.",
        indice: "De gauche à droite : vert, or, rouge.",
        corrige: "Vert (espérance et fécondité), Or (richesse du travail et art/lettres, avec l'étoile verte d'ouverture), Rouge (sacrifice et détermination).",
      },
    ],
    source_officielle: "MEN Sénégal — Programme officiel d'Éducation civique CEB",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "6e",
    serie: "Toutes",
    matiere: "Français",
    chapitre: "Grammaire — La phrase et les classes de mots",
    lecon: "Les constituants du groupe nominal et les accords simples",
    objectifs: "Identifier le nom noyau, les déterminants et les adjectifs qualificatifs ; maîtriser l'accord en genre et en nombre.",
    contenu_officiel:
      "Dans un groupe nominal (GN), le déterminant et l'adjectif qualificatif s'accordent en genre (masculin/féminin) et en nombre (singulier/pluriel) avec le nom noyau.",
    exercices: [
      {
        question: "Accorde correctement les mots entre parenthèses : « Des (nouveau) salles (spacieux) accueillent les (jeune) élèves. »",
        indice: "'Salles' est féminin pluriel, 'élèves' est pluriel.",
        corrige: "Des nouvelles salles spacieuses accueillent les jeunes élèves.",
      },
    ],
    source_officielle: "MEN Sénégal — Programme de Français Cycle Moyen (6e)",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "4e",
    serie: "Toutes",
    matiere: "Physique",
    chapitre: "Électricité",
    lecon: "Intensité du courant et tension électrique dans un circuit",
    objectifs: "Mesurer l'intensité avec un ampèremètre branché en série et la tension avec un voltmètre branché en dérivation ; appliquer la loi des nœuds et la loi d'additivité des tensions.",
    contenu_officiel:
      "L'intensité I se mesure en ampères (A) avec un ampèremètre en série. La tension U se mesure en volts (V) avec un voltmètre en dérivation. En circuit série, l'intensité est la même partout et les tensions s'ajoutent.",
    exercices: [
      {
        question: "Dans un circuit en série alimenté par un générateur de 12 V, la première lampe L1 reçoit une tension U1 = 4,5 V. Calcule la tension U2 aux bornes de L2.",
        indice: "Applique la loi d'additivité des tensions : U = U1 + U2.",
        corrige: "U2 = U - U1 = 12 - 4,5 = 7,5 V.",
      },
    ],
    source_officielle: "MEN Sénégal — Programme officiel Sciences Physiques 4e & Sunudaara",
    type_source: "complementaire",
    date_verification: "2026-11-15",
  },
  {
    classe: "3e",
    serie: "Toutes",
    matiere: "Mathématiques",
    chapitre: "Géométrie — Théorème de Thalès et trigonométrie (BFEM)",
    lecon: "Théorème de Thalès direct, réciproque et cosinus dans le triangle rectangle",
    objectifs: "Calculer une longueur grâce aux rapports de Thalès, démontrer un parallélisme avec la réciproque et utiliser cos, sin, tan pour préparer le BFEM.",
    contenu_officiel:
      "Soient (BM) et (CN) deux droites sécantes en A. Si (BC) // (MN), alors AM/AB = AN/AC = MN/BC. La réciproque exige en plus de l'égalité des rapports que l'ordre des points sur chaque droite soit conservé.",
    exercices: [
      {
        question: "Dans un triangle ABC, M ∈ [AB] et N ∈ [AC] tels que (MN) // (BC). On donne AB = 10 cm, AM = 4 cm et BC = 15 cm. Calcule MN.",
        indice: "Écris l'égalité de Thalès : AM / AB = MN / BC.",
        corrige: "MN = (AM × BC) / AB = (4 × 15) / 10 = 6 cm.",
      },
    ],
    source_officielle: "MEN Sénégal — Programme 3e & Annales BFEM (Sunudaara / École au Sénégal)",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "3e",
    serie: "Toutes",
    matiere: "Histoire",
    chapitre: "L'Afrique face à la pénétration coloniale",
    lecon: "Les résistances au Sénégal : El Hadj Omar Tall, Lat Dior et Aline Sitoé Diatta",
    objectifs: "Comprendre les causes, les formes (résistance armée, résistance culturelle et pacifique) et la portée historique des résistances sénégalaises.",
    contenu_officiel:
      "Face à l'avancée coloniale française au XIXe et au XXe siècle, différentes figures se sont opposées : résistance armée (Lat Dior Ngoné Latyr Diop à Dekhlé, Mamadou Lamine Dramé, El Hadj Omar Tall) et résistance spirituelle/économique (Cheikh Ahmadou Bamba, Aline Sitoé Diatta en Casamance).",
    exercices: [
      {
        question: "Explique pourquoi Lat Dior s'est opposé à la construction du chemin de fer Dakar–Saint-Louis.",
        indice: "Pense au contrôle territorial du Cayor et à la souveraineté économique.",
        corrige: "Lat Dior avait compris que le chemin de fer faciliterait le déploiement militaire français et la perte d'indépendance du Cayor, ainsi que le contrôle commercial de l'arachide.",
      },
    ],
    source_officielle: "MEN Sénégal — Programme d'Histoire 3e (BFEM)",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "Seconde",
    serie: "S1 / S2",
    matiere: "Physique",
    chapitre: "Mécanique — Mouvement et forces",
    lecon: "Principe d'inertie et équilibre d'un solide soumis à deux ou trois forces",
    objectifs: "Énoncer le principe d'inertie dans un référentiel galiléen et déterminer les conditions d'équilibre d'un solide.",
    contenu_officiel:
      "Tout corps persévère dans son état de repos ou de mouvement rectiligne uniforme si les forces qui s'exercent sur lui se compensent (ΣF = 0). Pour un solide en équilibre sous trois forces non parallèles, les droites d'action sont coplanaires et concourantes, et la somme vectorielle est nulle.",
    exercices: [
      {
        question: "Un livre de masse m = 0,8 kg est posé en équilibre sur une table horizontale. Calcule l'intensité de la réaction R de la table (g = 10 N/kg).",
        indice: "Deux forces s'exercent : le poids P vers le bas et la réaction R vers le haut.",
        corrige: "À l'équilibre, P + R = 0 donc R = P = m × g = 0,8 × 10 = 8 N.",
      },
    ],
    source_officielle: "MEN Sénégal — Programme officiel Seconde S",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "Première",
    serie: "L1 / L2 / S1 / S2",
    matiere: "Français",
    chapitre: "La poésie et le mouvement de la Négritude",
    lecon: "Léopold Sédar Senghor, David Diop et Birago Diop — Thèmes et versification",
    objectifs: "Analyser les thèmes de l'identité, de la mémoire et de la terre africaine ; repérer les rythmes, images et procédés stylistiques.",
    contenu_officiel:
      "Au programme de Première au Sénégal : l'étude de la Négritude (Cahier d'un retour au pays natal, Chants d'ombre, Coups de pilon). Le commentaire composé met en relation l'étude du rythme (verset, anaphore, allitérations) et le message humaniste ou engagé.",
    exercices: [
      {
        question: "Dans le poème « Souffles » de Birago Diop (« Les morts ne sont pas morts... »), relève la figure de style dominante et explique son effet.",
        indice: "Observe la répétition en début de strophe et le paradoxe apparent.",
        corrige: "On observe une anaphore (« Écoute plus souvent... », « Les morts ne sont pas morts ») associée à un paradoxe poétique pour affirmer la présence spirituelle continue des ancêtres dans les éléments naturels.",
      },
    ],
    source_officielle: "MEN Sénégal — Programme de Français Première & École au Sénégal",
    type_source: "complementaire",
    date_verification: "2026-11-15",
  },
  {
    classe: "Terminale",
    serie: "S1 / S2",
    matiere: "Mathématiques",
    chapitre: "Analyse — Fonctions logarithme et exponentielle",
    lecon: "Étude complète de la fonction ln(x), limites usuelles et théorème des valeurs intermédiaires",
    objectifs: "Calculer des dérivées et limites avec ln(x), dresser le tableau de variations et résoudre des équations de type f(x) = 0 au Baccalauréat.",
    contenu_officiel:
      "Programme officiel Terminale S1/S2 (Office du Baccalauréat du Sénégal). La fonction ln est définie sur ]0 ; +∞[, dérivable de dérivée 1/x, strictement croissante. Limites fondamentales : lim(x→+∞) ln(x)/x = 0 et lim(x→0+) x·ln(x) = 0.",
    exercices: [
      {
        question: "Détermine l'ensemble de définition et la dérivée de la fonction f(x) = ln(2x - 4) + x.",
        indice: "Il faut que 2x - 4 > 0, puis applique (ln u)' = u'/u.",
        corrige: "Df = ]2 ; +∞[. Pour tout x > 2, f'(x) = 2/(2x - 4) + 1 = 1/(x - 2) + 1 = (x - 1)/(x - 2).",
      },
    ],
    source_officielle: "Office du Baccalauréat du Sénégal (UCAD) — Programme officiel & Annales Bac S1/S2",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "Terminale",
    serie: "L1 / L2 / S1 / S2",
    matiere: "Philosophie",
    chapitre: "Domaine I : La réflexion philosophique et l'homme dans la cité",
    lecon: "Conscience, inconscient et liberté — Méthodologie de la dissertation au Bac",
    objectifs: "Maîtriser l'analyse d'un sujet philosophique (problématisation, plan dialectique thèse / antithèse / dépassement) et mobiliser des repères précis (Descartes, Freud, Sartre, Marcien Towa).",
    contenu_officiel:
      "Au Baccalauréat sénégalais, l'épreuve de Philosophie propose deux sujets de dissertation et un texte à commenter. La problématique doit mettre en tension les présupposés de la question sans réciter un cours hors-sujet.",
    exercices: [
      {
        question: "Propose une problématique et un plan en 3 parties pour le sujet : « L'inconscient remet-il en question la responsabilité de l'homme ? »",
        indice: "Pense au contraste entre l'illusion du libre arbitre selon Freud et l'exigence morale/juridique de responsabilité chez Sartre.",
        corrige: "Problématique : Si l'inconscient psychique détermine une part de nos actes à notre insu, l'homme peut-il encore être tenu pour responsable de ce qu'il fait ? I. L'hypothèse de l'inconscient limite la souveraineté de la conscience (Freud). II. Toutefois, la responsabilité reste une exigence éthique et sociale incontournable (Sartre, mauvaise foi). III. Prendre conscience de ses déterminismes permet de reconquérir une liberté lucide.",
      },
    ],
    source_officielle: "Office du Baccalauréat du Sénégal — Programme officiel Philosophie Terminale",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "Terminale",
    serie: "S2 / S1",
    matiere: "Sciences de la vie et de la Terre",
    chapitre: "Immunologie et génétique",
    lecon: "La réponse immunitaire spécifique (humorale et cellulaire)",
    objectifs: "Distinguer les rôles des lymphocytes B, lymphocytes T4, lymphocytes T8 et expliquer le mécanisme d'action du VIH.",
    contenu_officiel:
      "Les lymphocytes T4 (LT4) sont les chefs d'orchestre de l'immunité spécifique : ils activent par des interleukines la différenciation des LB en plasmocytes (immunité humorale) et des LT8 en LTc cytotoxiques (immunité cellulaire). Le VIH infecte sélectivement les cellules possédant le récepteur CD4.",
    exercices: [
      {
        question: "Explique pourquoi la chute du taux de LT4 entraîne l'apparition de maladies opportunistes chez un individu atteint de SIDA.",
        indice: "Rappelle le rôle de coordination des LT4 envers les LB et les LT8.",
        corrige: "Sans LT4 en nombre suffisant, la sécrétion d'interleukines diminue fortement : ni les plasmocytes (anticorps) ni les LT cytotoxiques ne sont activés efficacement, laissant l'organisme vulnérable aux infections opportunistes.",
      },
    ],
    source_officielle: "Office du Baccalauréat du Sénégal — Programme SVT Terminale S2 & Sunudaara",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "Terminale",
    serie: "L2 / G / STEG",
    matiere: "Économie",
    chapitre: "Croissance, développement et intégration régionale",
    lecon: "L'UEMOA, la CEDEAO et les défis de l'émergence économique du Sénégal",
    objectifs: "Distinguer croissance économique et développement humain (IDH), et analyser les enjeux de la zone UEMOA.",
    contenu_officiel:
      "La croissance mesure l'augmentation quantitative du PIB réel, tandis que le développement intègre la santé, l'éducation et le niveau de vie (IDH). L'intégration au sein de l'UEMOA (union monétaire et marché commun) vise à stimuler les échanges intra-régionaux et la convergence économique.",
    exercices: [
      {
        question: "Pourquoi une forte croissance du PIB ne garantit-elle pas automatiquement le développement humain ?",
        indice: "Pense à la répartition des revenus, aux services publics et à la création d'emplois.",
        corrige: "Si la richesse produite reste concentrée ou ne finance pas l'éducation, la santé et les infrastructures de base, l'IDH peut stagner malgré une hausse du PIB.",
      },
    ],
    source_officielle: "MEN Sénégal — Ressources pédagogiques Sciences Économiques & Sociales",
    type_source: "complementaire",
    date_verification: "2026-11-15",
  },
  {
    classe: "Seconde",
    serie: "Toutes",
    matiere: "Informatique",
    chapitre: "Algorithmique et bases du numérique",
    lecon: "Variables, structures conditionnelles et boucles",
    objectifs: "Écrire un algorithme simple avec Si/Sinon et Pour/TantQue afin de résoudre un problème mathématique ou quotidien.",
    contenu_officiel:
      "Un algorithme est une suite finie d'instructions non ambiguës. Une structure conditionnelle (Si ... Alors ... Sinon) permet d'effectuer un choix, tandis qu'une boucle (Pour / TantQue) répète un traitement.",
    exercices: [
      {
        question: "Écris un algorithme qui demande une note sur 20 et affiche 'Admis' si la note est ≥ 10, sinon 'Ajourné'.",
        indice: "Utilise une condition Si note >= 10 Alors ... Sinon ...",
        corrige: "Variable note : Réel\nDébut\n  Lire(note)\n  Si note >= 10 Alors Ecrire('Admis')\n  Sinon Ecrire('Ajourné')\n  FinSi\nFin",
      },
    ],
    source_officielle: "MEN Sénégal — Curriculum Informatique Lycée",
    type_source: "complementaire",
    date_verification: "2026-11-15",
  },
  {
    classe: "3e",
    serie: "Toutes",
    matiere: "Anglais",
    chapitre: "Communication and Grammar",
    lecon: "Conditionals (Type 1 & Type 2) and Passive Voice",
    objectifs: "Construire des phrases conditionnelles réalistes et hypothétiques, et transformer des phrases actives au passif pour l'épreuve du BFEM.",
    contenu_officiel:
      "Conditional Type 1 : If + Present Simple, will + Base Verb (situation probable). Conditional Type 2 : If + Past Simple, would + Base Verb (situation imaginaire).",
    exercices: [
      {
        question: "Complète : « If Awa (study) hard, she (pass) her BFEM exam. »",
        indice: "C'est une situation probable dans le futur (Type 1).",
        corrige: "If Awa studies hard, she will pass her BFEM exam.",
      },
    ],
    source_officielle: "MEN Sénégal — Programme d'Anglais 3e (BFEM)",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
  {
    classe: "Terminale",
    serie: "L2 / L1 / S",
    matiere: "Géographie",
    chapitre: "Le Sénégal et la mondialisation",
    lecon: "Les atouts et contraintes de l'agriculture et de la pêche au Sénégal",
    objectifs: "Analyser le rôle de l'agriculture (bassin arachidier, vallée du fleuve Sénégal, Niayes, Casamance) et de la pêche dans l'économie sénégalaise.",
    contenu_officiel:
      "L'agriculture sénégalaise combine cultures pluviales (mil, arachide, maïs) et cultures irriguées (riz dans la vallée du fleuve Sénégal, maraîchage dans les Niayes). Les défis majeurs portent sur la maîtrise de l'eau, la transformation locale et la préservation des ressources halieutiques.",
    exercices: [
      {
        question: "Cite deux zones agro-écologiques du Sénégal et leurs principales spéculations.",
        indice: "Pense aux Niayes et à la vallée du fleuve Sénégal.",
        corrige: "1. Les Niayes : maraîchage et arboriculture grâce à la nappe phréatique proche et au climat frais. 2. La vallée du fleuve Sénégal : riziculture irriguée et canne à sucre.",
      },
    ],
    source_officielle: "Office du Baccalauréat du Sénégal — Programme Géographie Terminale",
    type_source: "officiel",
    date_verification: "2026-11-15",
  },
];

export function seedCurriculumIfEmpty() {
  const countRow = db.prepare("SELECT COUNT(*) as total FROM curriculum_items").get() as { total: number };
  if (countRow.total > 0) return;

  const insert = db.prepare(`
    INSERT INTO curriculum_items (
      classe, serie, matiere, chapitre, lecon, objectifs,
      contenu_officiel, exercices_json, source_officielle, type_source, date_verification
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of CURRICULUM_SEED) {
    insert.run(
      item.classe,
      item.serie,
      item.matiere,
      item.chapitre,
      item.lecon,
      item.objectifs,
      item.contenu_officiel,
      JSON.stringify(item.exercices),
      item.source_officielle,
      item.type_source,
      item.date_verification
    );
  }
}
