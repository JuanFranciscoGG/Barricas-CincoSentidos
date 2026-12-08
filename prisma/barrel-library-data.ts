// Barrel library — researched content (consulted 2026-12-02).
//
// Every factual statement here comes from the source listed next to it, read on
// the cooperage's own website unless the source is marked otherwise. Where the
// documentation is silent, the field is left empty: nothing is filled in from
// general knowledge. Narrative chapters paraphrase those facts in customer
// Spanish and never promise a tasting result.
//
// Seeded by prisma/barrel-library.ts (create-if-missing: an admin's later edits
// are never overwritten) and summarised in docs/biblioteca-barricas.md.

export const VERIFIED_ON = "2026-12-02";

export type Kind = "official" | "official_distributor" | "secondary";

export interface SourceSeed {
  title: string;
  url: string;
  publisher: string;
  kind: Kind;
  language: string;
  supports: string;
}

export interface ChapterSeed {
  intro?: string;
  origin?: string;
  wood?: string;
  craft?: string;
  special?: string;
  wine?: string;
}

export interface CooperageSeed {
  slug: string;
  name: string;
  legalName?: string;
  country: string;
  location?: string;
  productionSites?: string;
  foundedYear?: number;
  foundedNote?: string;
  website: string;
  matchTokens: string;
  woodSourcing?: string;
  seasoning?: string;
  techniques?: string;
  innovations?: string;
  internalNotes?: string;
  publish: boolean;
  chapters: ChapterSeed;
  sources: SourceSeed[];
}

export interface VariantSeed {
  slug: string;
  name: string;
  toastCode?: string;
  description: string;
  publish: boolean;
  internalNotes?: string;
  sources: SourceSeed[];
  chapters?: ChapterSeed;
}

export interface ModelSeed {
  slug: string;
  cooperage: string;
  kind?: "model" | "family";
  family?: string;
  name: string;
  line?: string;
  oakSpecies?: string;
  oakOrigin?: string;
  grain?: string;
  seasoning?: string;
  toast?: string;
  capacities?: string;
  agingGuidance?: string;
  recommendedWines?: string;
  recommendedVarieties?: string;
  sensoryGoals?: string;
  period?: string;
  internalNotes?: string;
  publish: boolean;
  chapters: ChapterSeed;
  sources: SourceSeed[];
  variants?: VariantSeed[];
}

export interface AliasSeed {
  labelKey: string;
  examples: string[];
  cooperage?: string;
  model?: string;
  variant?: string;
  status: "verified" | "partial" | "pending" | "unidentified";
  codesNote?: string;
  internalNotes?: string;
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

const SM = "Seguin Moreau";
const smFr = (path: string, title: string, supports: string, language = "en"): SourceSeed => ({
  title,
  url: `https://www.seguin-moreau.fr${path}`,
  publisher: SM,
  kind: "official",
  language,
  supports,
});
const smNapa = (path: string, title: string, supports: string): SourceSeed => ({
  title,
  url: `https://www.seguinmoreaunapa.com${path}`,
  publisher: "Seguin Moreau Napa Cooperage",
  kind: "official",
  language: "en",
  supports,
});
const SM_BARRELS = smFr(
  "/en/wine-ranges/barrels-wine/",
  "Our wooden wine barrels: a flexible, innovative range",
  "Gamas ELEMENT, ICÔNE, QTT y líneas tradicionales Sélection/Classic/Premium; 11 tuestes enológicos; capacidades y espesores de duela."
);
const SM_BARRELS_FR = smFr(
  "/barriques-vin/",
  "Nos barriques à vin en bois",
  "Versión francesa de la gama de barricas (ELEMENT, ICÔNE, grano semifino/fino/extrafino).",
  "fr"
);
const SM_ICONE_NAPA = smNapa(
  "/icone",
  "ICÔNE",
  "Modelos ICÔNE Elegance, Finesse, Blanc, Low Aroma, Elevation y Synergie, y el objetivo de cada uno; selección por análisis químico de la madera."
);
const SM_SCIENCE = smFr(
  "/en/innovation/scientific-approach/",
  "Scientific approach",
  "Programa de investigación ICÔNE (unos veinte años), concepto de potencial enológico, análisis en el laboratorio de Merpins, bousinage y Aquaflex."
);

const NAD_FR = "Tonnellerie Nadalié";
const nadFr = (path: string, title: string, supports: string): SourceSeed => ({
  title,
  url: `https://www.nadalie.fr${path}`,
  publisher: NAD_FR,
  kind: "official",
  language: "en",
  supports,
});
const nadUs = (path: string, title: string, supports: string): SourceSeed => ({
  title,
  url: `https://nadalie.com${path}`,
  publisher: "Nadalié USA (grupo Nadalié)",
  kind: "official",
  language: "en",
  supports,
});
const NAD_TOASTS = nadUs(
  "/cooperage/",
  "Cooperage — toasting",
  "Definiciones de los tuestes LT, LT+, Noisette, LMT, MT, MT+, SHT, HT y AA; estacionamiento estándar de 24 meses (36 y 48 a pedido)."
);
const NAD_SOLUTION = nadFr(
  "/en/nadaliesolution/",
  "Nadalié Solution",
  "Perle Blanche Fruité, Épicé y Floral: origen centro de Francia, secado 24 meses, variedades recomendadas, objetivos; 225 a 600 L."
);
const NAD_TRADITION = nadFr(
  "/en/nadalietradition/",
  "Nadalié Tradition",
  "Barricas Bertranges, Allier, Assemblage y Privilège; tuestes disponibles; 225 a 600 L."
);
const NAD_US_FRENCH = nadUs(
  "/the-range-french/",
  "The range — French oak",
  "Assemblage Nadalié: grano apretado del centro de Francia; Allier: roble sésil (Quercus petraea)."
);
const NAD_US_AMERICAN = nadUs(
  "/the-range-american/",
  "The range — American oak",
  "Cooper's Choice: mezcla de robles de los bosques Apalaches y del Medio Oeste; objetivos declarados. Missouri como origen forestal."
);

const MERC = "Tonnellerie de Mercurey";
const merc = (path: string, title: string, supports: string): SourceSeed => ({
  title,
  url: `https://tonnellerie-de-mercurey.com${path}`,
  publisher: MERC,
  kind: "official",
  language: "en",
  supports,
});

// ---------------------------------------------------------------------------
// Cooperages
// ---------------------------------------------------------------------------

export const COOPERAGES: CooperageSeed[] = [
  {
    slug: "seguin-moreau",
    name: "Seguin Moreau",
    country: "Francia",
    location: "Merpins, región de Cognac (Francia)",
    productionSites: "Merpins y Chagny (Francia); Napa (Estados Unidos)",
    foundedYear: 1838,
    foundedNote: "Las tonelerías Moreau y Seguin nacieron en Cognac en 1838 y 1870; la casa toma 1838 como su origen.",
    website: "https://www.seguin-moreau.fr/",
    matchTokens: "SEGUIN MOREAU,SEGUIN M",
    woodSourcing:
      "Roble francés comprado en subasta a la Oficina Nacional de Bosques de Francia (ONF); también roble americano y europeo. Cuenta con tres aserraderos de duelas propios en Francia y Estados Unidos.",
    seasoning:
      "Las duelas en bruto se apilan al aire libre para secarse lenta y progresivamente en el parque de maduración. La documentación pública no indica una duración general.",
    techniques:
      "Tostado enológico al fuego (bousinage) con 11 niveles. Aquaflex: saturación de la madera con agua antes del tostado, desarrollado con el Instituto de la Viña y el Vino de Dijon.",
    innovations:
      "Selección ICÔNE por potencial enológico de la madera, analizada en su laboratorio propio de Merpins; investigación con el ISVV de Burdeos desde 1978; 16 patentes; barrica QTT.",
    internalNotes:
      "Pertenece al grupo OENEO desde 2003 (historia oficial). Napa: el sitio indica 1994 en una página y no da año en otra. No se encontró la razón social exacta.",
    publish: true,
    chapters: {
      origin:
        "Tu barrica nació en Seguin Moreau, una tonelería francesa con raíces en Cognac. Allí, en 1838, abrió sus puertas la tonelería Moreau, y en 1870 la de Seguin; con el tiempo ambas casas se unieron y hoy fabrican barricas en Merpins y en Chagny, en Francia, y en Napa, en Estados Unidos. Es una casa que creció junto a uno de los aguardientes más exigentes del mundo, y que llevó esa disciplina al vino.",
      wood:
        "El roble francés que usa Seguin Moreau se compra en las subastas de la Oficina Nacional de Bosques de Francia, a partir de árboles centenarios. La casa trabaja sus propias duelas en aserraderos propios, y las deja secar al aire libre, despacio, antes de convertirlas en barrica: un tiempo en el que la madera se afina y pierde sus asperezas.",
      craft:
        "En Seguin Moreau el fuego se trabaja como una herramienta enológica: la casa ofrece once niveles de tostado, y un proceso propio, Aquaflex, en el que la madera se satura de agua antes de pasar por el fuego. Desde fines de los años setenta investiga con el Instituto de Ciencias de la Viña y el Vino de Burdeos, y analiza la madera en su propio laboratorio.",
    },
    sources: [
      smFr("/en/the-cooperage/history/", "History", "Fundación de Moreau (1838) y Seguin (1870) en Cognac; historia corporativa; certificación PEFC (2005)."),
      smFr("/en/innovation/from-forest-to-product/", "From forest to product", "Compra de roble a la ONF; secado al aire de las duelas; tres sitios de producción (Merpins, Chagny, Napa)."),
      smFr("/en/the-cooperage/expertise/", "Expertise", "Tres aserraderos de duelas en Francia y Estados Unidos; Napa y Chagny; cubas en Cognac."),
      SM_SCIENCE,
      smFr("/en/innovation/our-patents-and-publications/", "Our patents and publications", "16 patentes; investigación en tostado desde 1989."),
      SM_BARRELS,
      { title: "Seguin Moreau", url: "https://oeneo.com/en/seguin-moreau/", publisher: "OENEO (grupo propietario)", kind: "official", language: "en", supports: "Pertenencia al grupo OENEO; investigación desde 1978; laboratorio interno; 11 tuestes categorizados." },
    ],
  },
  {
    slug: "nadalie",
    name: "Tonnellerie Nadalié",
    country: "Francia",
    location: "Ludon-Médoc, Burdeos (Francia)",
    productionSites:
      "Ludon-Médoc (Francia), Marsannay en Borgoña (Francia), Calistoga en Napa (Estados Unidos, Nadalié USA), además de tonelerías del grupo en Chile y Australia",
    foundedYear: 1902,
    foundedNote: "Auguste Nadalié creó la primera tonelería de la familia en Montpellier en 1902.",
    website: "https://www.nadalie.fr/",
    matchTokens: "NADALIE",
    woodSourcing:
      "Robles comprados en pie, casi siempre en las subastas de la ONF; se talan siguiendo el ciclo lunar y se parten a mano en duelas en aserraderos y merranderías del propio grupo (creados en 2001).",
    seasoning: "Duelas apiladas al aire libre y regadas durante al menos dos años; 36 o 48 meses a pedido.",
    techniques: "Tuestes propios documentados por la casa: LT, LT+, Noisette, LMT, MT, MT+, SHT y HT, más tratamiento con agua (AA).",
    innovations: "Nadalié USA desarrolló a comienzos de los años ochenta técnicas de estacionamiento y producción para el roble americano.",
    internalNotes:
      "Quinta generación familiar compró el grupo en 2017 (nadalie.com/history). Las definiciones de tuestes provienen del sitio de Nadalié USA; el sitio francés lista los mismos códigos sin definirlos. Fecha de compra de árboles enteros: 1954 o 1969 según la página (discrepancia).",
    publish: true,
    chapters: {
      origin:
        "Tu barrica viene de la Tonnellerie Nadalié, una casa familiar francesa que hace barricas desde 1902, cuando Auguste Nadalié abrió su primer taller. Hoy tiene su sede en Ludon-Médoc, en pleno Burdeos, y talleres en Borgoña y en el valle de Napa. Cinco generaciones de una misma familia sostienen el oficio.",
      wood:
        "Nadalié compra sus robles en pie, casi siempre en las subastas de los bosques públicos franceses. Los árboles se talan siguiendo el ciclo lunar y se parten a mano en duelas, en aserraderos del propio grupo. Después, las duelas descansan al aire libre, regadas por la lluvia y por la mano del tonelero, durante al menos dos años: así los taninos más duros se suavizan y el grano se asienta.",
      craft:
        "El tostado es la firma de cada barrica Nadalié. La casa documenta sus propios tuestes, desde los más suaves, que realzan la fruta, hasta los intensos, que aportan especias y notas tostadas, y algunos que se logran con fuego bajo y largo. Cada barrica lleva un número de serie que permite rastrear el origen de su madera y el tueste que recibió.",
    },
    sources: [
      nadUs("/history/", "History", "Fundación en 1902 por Auguste Nadalié; sedes y fechas; aserraderos propios desde 2001; quinta generación (2017)."),
      nadFr("/en/", "Tonnellerie Nadalié — home", "Sede en Ludon-Médoc; compra de robles en pie a la ONF; tala según ciclo lunar; duelas partidas a mano; secado al aire al menos dos años."),
      NAD_TOASTS,
      nadUs("/forests/", "Forests", "Especies de roble por origen; innovación en roble americano en los años ochenta."),
    ],
  },
  {
    slug: "mercurey",
    name: "Tonnellerie de Mercurey",
    country: "Francia",
    location: "Mercurey, Borgoña (Francia)",
    website: "https://tonnellerie-de-mercurey.com/",
    matchTokens: "MERCUREY",
    woodSourcing:
      "Un equipo forestal propio elige y compra el roble en bosques franceses gestionados de forma sostenible. La empresa integra su propio aserradero y su merrandería en los bosques de Champagne.",
    techniques: "Tostados tradicionales desarrollados junto a sus clientes; gamas que combinan selección de madera y técnicas de tostado específicas.",
    innovations: "Integración completa de la cadena, del bosque a la barrica. Certificaciones ISO 9001, ISO 22000 y PEFC.",
    internalNotes:
      "No se encontró año de fundación: el sitio dice que la familia Tarteret está en el roble hace tres generaciones y que la tonelería produce barricas hace más de treinta años. Grupo NT Bois indicado solo por un logo. Los códigos CL, CLL, LF, ST, M, GC y -35 se usan sin definirse.",
    publish: true,
    chapters: {
      origin:
        "Tu barrica proviene de la Tonnellerie de Mercurey, en el corazón de Borgoña, en el pueblo que le da su nombre. Es una empresa familiar: la familia Tarteret trabaja el roble desde hace tres generaciones, y hace más de treinta años que fabrica barricas.",
      wood:
        "En Mercurey la barrica empieza en el bosque. Un equipo forestal propio elige y compra el roble en bosques franceses gestionados de forma sostenible, y la casa controla cada paso, con su propio aserradero y su propia merrandería en los bosques de Champagne. Para la tonelería, el grano de la madera y el suelo en el que creció el árbol definen el carácter de cada barrica.",
      craft:
        "Sus barricas combinan una selección de madera precisa con tostados desarrollados junto a los enólogos que las usan. Algunas gamas se ordenan por el tipo de suelo de donde viene el roble —arenoso, arcilloso, calcáreo— y otras por bosques puntuales de Francia.",
    },
    sources: [
      merc("/en/about-us/", "About us", "Familia Tarteret, tres generaciones; más de treinta años fabricando barricas; equipo forestal; aserradero y merrandería integrados; certificaciones."),
      merc("/en/our-range-of-barrels/", "Our range of barrels", "Gamas Tradition, Terroirs y Terroirs d'Exceptions; concepto de mezcla de maderas."),
    ],
  },
  {
    slug: "garbellotto",
    name: "Garbellotto",
    legalName: "G & P Garbellotto S.p.A.",
    country: "Italia",
    location: "Sacile, Pordenone (Italia)",
    productionSites: "Sacile (Italia); sede histórica en Conegliano",
    foundedYear: 1775,
    foundedNote: "La empresa sitúa el comienzo de su historia en 1775, con ocho generaciones de toneleros.",
    website: "https://garbellotto.com/",
    matchTokens: "GARBELLOTTO",
    woodSourcing:
      "Roble Quercus petraea y Quercus pedunculata del macizo central francés, de Eslavonia-Bosnia y de Europa Central; para barricas ofrece orígenes franceses (Allier, Nevers, Fontainebleau, Limousin, Vosges), Eslavonia y roble americano (Missouri, Pensilvania). Madera certificada FSC o PEFC.",
    seasoning: "Estacionamiento natural al aire libre, de 8 a 10 meses por cada centímetro de espesor.",
    techniques:
      "Duelas partidas (no aserradas) de grano fino para barricas; curvado y tostado con su sistema digital DTS, con sondas láser: ligero a 180 °C, medio a 185 °C, medio-plus a 190 °C y fuerte a 210 °C.",
    innovations:
      "Sistema de tostado digital DTS (patentado); selección de duelas por espectroscopía NIR desarrollada con la Universidad de Udine desde 2013.",
    internalNotes:
      "El sitio no nombra líneas comerciales de barrica: solo capacidades (225 L incluida). Discrepancia en el volumen de madera estacionada (14.000 vs 16.000 m³).",
    publish: true,
    chapters: {
      origin:
        "Tu barrica es obra de Garbellotto, una de las tonelerías más antiguas de Italia. La familia cuenta su historia desde 1775 y ya son ocho generaciones de toneleros; hoy trabajan en Sacile, en el noreste del país, cerca de Venecia, después de muchos años en Conegliano.",
      wood:
        "Garbellotto trabaja con robles europeos —de Francia, de Eslavonia y de Europa Central— y también americanos. Para sus barricas usa solo madera partida a mano, siguiendo la veta, y de grano fino. La madera descansa al aire libre de ocho a diez meses por cada centímetro de espesor: una regla de paciencia que la casa considera imprescindible.",
      craft:
        "La tradición convive aquí con la tecnología. Garbellotto patentó un sistema digital de tostado que controla la temperatura con sondas láser, de modo que cada nivel —ligero, medio, medio-plus o fuerte— se alcanza con precisión. Junto a la Universidad de Udine desarrolló además un método para seleccionar las duelas según su potencial aromático.",
    },
    sources: [
      { title: "La nostra storia", url: "https://garbellotto.com/la-nostra-storia/", publisher: "Garbellotto", kind: "official", language: "it", supports: "Historia desde 1775, ocho generaciones, sedes, razón social, innovaciones (DTS, NIR con la Universidad de Udine)." },
      { title: "I nostri legni", url: "https://garbellotto.com/i-nostri-legni/", publisher: "Garbellotto", kind: "official", language: "it", supports: "Especies y orígenes del roble; estacionamiento 8-10 meses por centímetro; certificación FSC/PEFC; madera partida para barricas." },
      { title: "Barriques", url: "https://garbellotto.com/barriques/", publisher: "Garbellotto", kind: "official", language: "it", supports: "Orígenes del roble para barricas; tuestes y temperaturas con DTS; capacidades." },
    ],
  },
  {
    slug: "orion",
    name: "Tonnellerie Orion",
    country: "Francia",
    location: "Canals, Tarn-et-Garonne (Francia)",
    website: "https://www.tonnellerieorion.com/",
    matchTokens: "ORION",
    woodSourcing:
      "Roble francés del centro de Francia y de bosques como Allier, Jupilles, Tronçais y Vosges, además de Normandía y la región de París; comprado a la ONF. Selección de la madera junto con la Maison Canadell.",
    seasoning: "Maduración natural al aire libre entre 24 y 36 meses.",
    techniques: "Tostado a corazón y homogéneo; nivel de tostado según el pedido de cada bodega.",
    innovations: "Análisis de HAP sobre el 20 % de las barricas producidas cada año; trazabilidad del árbol a la bodega; unas 10.000 barricas al año.",
    internalNotes:
      "Año de fundación no publicado (la mención «2022» del pie es un usuario de redes, no una fecha). Fundadores: Bayard Fox, Christophe Garcia y Franck Monteau. Líneas: Sélection Noble, Assemblage Traditionnel, Assemblage Grains Fins. Ficha técnica PDF no legible. «Beta» y «M» no documentados.",
    publish: true,
    chapters: {
      origin:
        "Tu barrica viene de la Tonnellerie Orion, una tonelería francesa joven fundada por tres hombres del oficio —Bayard Fox, Christophe Garcia y Franck Monteau— que se conocieron trabajando en una gran tonelería internacional y decidieron crear la suya. Su taller está en Canals, en el sudoeste de Francia, y produce unas diez mil barricas por año.",
      wood:
        "Orion trabaja roble francés comprado a la Oficina Nacional de Bosques, de bosques célebres como Allier, Tronçais, Jupilles o los Vosgos. Las duelas maduran al aire libre de forma natural durante dos a tres años antes de convertirse en barrica, y la casa asegura la trazabilidad del árbol hasta la bodega.",
      craft:
        "Cada barrica Orion se tuesta a corazón, buscando un calor parejo en toda la madera, y el nivel de tostado se ajusta a lo que cada bodega busca para su vino. La casa además controla en laboratorio una parte de su producción anual.",
    },
    sources: [
      { title: "L'entreprise", url: "https://www.tonnellerieorion.com/l-entreprise", publisher: "Tonnellerie Orion", kind: "official", language: "fr", supports: "Fundadores y origen de la empresa." },
      { title: "Le bois", url: "https://www.tonnellerieorion.com/le-bois", publisher: "Tonnellerie Orion", kind: "official", language: "fr", supports: "Orígenes del roble, compra a la ONF, selección con Maison Canadell, maduración de 24 a 36 meses." },
      { title: "La fabrication", url: "https://www.tonnellerieorion.com/la-fabrication", publisher: "Tonnellerie Orion", kind: "official", language: "fr", supports: "Tostado a corazón y homogéneo, a pedido del cliente; grabado láser." },
      { title: "Qualité et innovation", url: "https://www.tonnellerieorion.com/qualit%C3%A9", publisher: "Tonnellerie Orion", kind: "official", language: "fr", supports: "Análisis de HAP sobre el 20 % de la producción; trazabilidad." },
      { title: "Contact", url: "https://www.tonnellerieorion.com/contact", publisher: "Tonnellerie Orion", kind: "official", language: "fr", supports: "Dirección: ZA le Parc, 82170 Canals, Francia." },
      { title: "Les fûts", url: "https://www.tonnellerieorion.com/les-f%C3%BBts", publisher: "Tonnellerie Orion", kind: "official", language: "fr", supports: "Líneas Sélection Noble, Assemblage Traditionnel y Assemblage Grains Fins." },
    ],
  },
  {
    slug: "rousseau",
    name: "Tonnellerie Rousseau",
    country: "Francia",
    location: "Gevrey-Chambertin, Borgoña (Francia)",
    productionSites: "Couchey y Gevrey-Chambertin (Borgoña); parque de madera en Pouilly-sur-Saône",
    foundedYear: 1954,
    foundedNote: "Fundada en 1954 por Julien Rousseau como fábrica de toneles grandes (foudres); fabrica barricas desde 1985.",
    website: "https://www.tonnellerie-rousseau.com/",
    matchTokens: "ROUSSEAU",
    woodSourcing: "Roble 100 % francés, comprado exclusivamente a merranderos y aserraderos asociados. Certificación PEFC desde 2012.",
    seasoning: "Maduración natural en parque abierto durante 2 a 5 años, en Pouilly-sur-Saône.",
    techniques: "Tostado «Longue Claire», creado en 2022, que busca más frescura y un perfil aromático sin notas tostadas (usado en otras líneas).",
    innovations: "Once Mejores Obreros de Francia formados desde 1954; gama Expert; foudres y cubas de roble de diseño propio.",
    internalNotes:
      "Discrepancia de sede: el pie indica Gevrey-Chambertin y otra página sitúa el taller de barricas en Couchey. Modelo PIANO®: solo se documenta que fue el primer modelo de la gama Expert; el catálogo PDF y las páginas de gama no se leyeron.",
    publish: true,
    chapters: {
      origin:
        "Tu barrica nació en la Tonnellerie Rousseau, en Gevrey-Chambertin, uno de los pueblos más célebres de Borgoña. La casa la fundó Julien Rousseau en 1954 haciendo grandes toneles, y desde 1985 también fabrica barricas. Hoy la dirige la tercera generación de la familia, y de sus talleres salieron once Mejores Obreros de Francia, la máxima distinción artesanal del país.",
      wood:
        "Rousseau trabaja solo roble francés, que compra a merranderos y aserraderos de confianza. Las duelas maduran al aire libre entre dos y cinco años en su parque de madera, a orillas del Saona, antes de llegar al taller.",
      craft:
        "En Rousseau el oficio se transmite de mano en mano, y la investigación también tiene su lugar: la casa diseña sus propios tostados y formatos, y en 2022, tras dos años de ensayos, creó un tostado largo y claro pensado para preservar la frescura del vino.",
    },
    sources: [
      { title: "Notre histoire", url: "https://www.tonnellerie-rousseau.com/notre-histoire/", publisher: "Tonnellerie Rousseau", kind: "official", language: "fr", supports: "Fundación en 1954; barricas desde 1985; tercera generación; lanzamiento del modelo PIANO® como primer fût de la gama Expert." },
      { title: "Le meilleur du chêne français", url: "https://www.tonnellerie-rousseau.com/le-meilleur-du-chene-francais/", publisher: "Tonnellerie Rousseau", kind: "official", language: "fr", supports: "Roble francés de socios merranderos; PEFC; maduración de 2 a 5 años en Pouilly-sur-Saône." },
      { title: "R&D et innovations", url: "https://www.tonnellerie-rousseau.com/r-d-et-innovations/", publisher: "Tonnellerie Rousseau", kind: "official", language: "fr", supports: "Tostado Longue Claire (2022) y desarrollos propios." },
      { title: "Notre savoir-faire", url: "https://www.tonnellerie-rousseau.com/notre-savoir-faire/", publisher: "Tonnellerie Rousseau", kind: "official", language: "fr", supports: "Once Mejores Obreros de Francia; equipo." },
    ],
  },
  {
    slug: "saint-martin",
    name: "Tonnellerie Saint Martin",
    country: "Francia",
    location: "Buzet-sur-Baïse, Lot-et-Garonne (Francia)",
    website: "https://www.tonnelleriesaintmartin.com/",
    matchTokens: "SAINT MARTIN",
    seasoning: "Hasta 36 meses de secado de la madera.",
    innovations: "Unas 11.000 barricas por año, exportadas a más de 15 países; madera certificada PEFC.",
    foundedNote: "El sitio muestra una historia que arranca en 1922 y, en su portada, el lema «desde 1945»: el año de fundación queda sin confirmar.",
    internalNotes:
      "La localidad no figura en el sitio oficial: proviene del registro mercantil francés (fuente secundaria). Ficha técnica del N°3 es un PDF escaneado no legible; se descargó involuntariamente al intentar abrirlo en el navegador.",
    publish: true,
    chapters: {
      origin:
        "Tu barrica viene de la Tonnellerie Saint Martin, una tonelería familiar del sudoeste de Francia, en la zona de Buzet. Su historia se remonta a casi un siglo de oficio, y hoy fabrica unas once mil barricas por año que viajan a más de quince países.",
      wood: "Saint Martin seca su madera hasta treinta y seis meses antes de trabajarla, y usa roble con certificación de gestión forestal sostenible.",
    },
    sources: [
      { title: "La Tonnellerie", url: "https://www.tonnelleriesaintmartin.com/la-tonnellerie/", publisher: "Tonnellerie Saint Martin", kind: "official", language: "fr", supports: "Historia (1922, 2001), más de 100 años de experiencia, 11.000 barricas al año, más de 15 países." },
      { title: "Savoir-faire", url: "https://www.tonnelleriesaintmartin.com/savoir-faire/", publisher: "Tonnellerie Saint Martin", kind: "official", language: "fr", supports: "Hasta 36 meses de secado; certificación PEFC." },
      { title: "Tonnellerie Saint Martin — ficha de empresa", url: "https://www.societe.com/societe/tonnellerie-saint-martin-384392569.html", publisher: "societe.com (registro mercantil)", kind: "secondary", language: "fr", supports: "Domicilio en Buzet-sur-Baïse (Lot-et-Garonne)." },
    ],
  },
  {
    slug: "francois-freres",
    name: "Tonnellerie François Frères",
    country: "Francia",
    location: "Saint-Romain, Borgoña (Francia)",
    foundedYear: 1910,
    foundedNote: "Joseph François creó la tonelería en Saint-Romain en 1910; la razón social actual data de 1942.",
    website: "https://www.francoisfreres.com/",
    matchTokens: "FRANCOIS FRERES",
    woodSourcing: "Grupo TFF: integró en 1995 la merrandería Tronçais Bois Merrain (Allier) y SO.GI.BOIS.",
    seasoning: "Secado natural en Saint-Romain: 18 a 24 meses (Classique), 30 a 36 (Exclusif), 40 a 48 (Rare).",
    techniques:
      "Tostados a fuego de leña: ligero, medio, medio plus y fuerte, y versiones largas LX, MX, MX+ y FX, que preservan fruta y mineralidad y atenúan lo tostado.",
    innovations: "Fabricación a medida de barricas y foudres; foudrería Joseph François (2002).",
    internalNotes: "En 1982 envió sus primeras barricas a Catena (Argentina), según su historia oficial. No se encontró el código «TG».",
    publish: true,
    chapters: {
      origin:
        "Tu barrica proviene de la Tonnellerie François Frères, fundada en 1910 por Joseph François en Saint-Romain, un pueblo de Borgoña. Cuatro generaciones de la familia sostuvieron el taller, y su historia tiene un lazo con la Argentina: en 1982 envió sus primeras barricas a una bodega mendocina.",
      wood:
        "François Frères controla su madera desde el bosque, con merranderías propias en Francia. Clasifica sus barricas según la finura del grano y el tiempo de secado: las de grano más fino y secado más largo —hasta cuatro años al aire libre— están pensadas para crianzas largas.",
      craft:
        "El tostado se hace a fuego de leña. Además de los niveles clásicos, la casa desarrolló tostados largos que, según la propia tonelería, cuidan la fruta y la mineralidad del vino y suavizan las notas tostadas.",
    },
    sources: [
      { title: "Histoire", url: "https://www.francoisfreres.com/fr/histoire", publisher: "Tonnellerie François Frères", kind: "official", language: "fr", supports: "Fundación en 1910; generaciones; merranderías (1995); envíos a la Argentina (1982)." },
      { title: "Le séchage", url: "https://www.francoisfreres.com/fr/produits/1/le-sechage", publisher: "Tonnellerie François Frères", kind: "official", language: "fr", supports: "Duraciones de secado por línea (Classique, Exclusif, Rare, Privilège)." },
      { title: "Type de grain", url: "https://www.francoisfreres.com/fr/produits/3/type-de-grain", publisher: "Tonnellerie François Frères", kind: "official", language: "fr", supports: "Líneas por grano: Classique, Exclusif, Rare, Essentiel, Horizon." },
      { title: "Type de chauffe", url: "https://www.francoisfreres.com/fr/produits/2/type-de-chauffe", publisher: "Tonnellerie François Frères", kind: "official", language: "fr", supports: "Tostados a leña y tostados largos LX, MX, MX+, FX." },
    ],
  },
];

// ---------------------------------------------------------------------------
// Models, families and variants
// ---------------------------------------------------------------------------

export const MODELS: ModelSeed[] = [
  // --- Seguin Moreau ---------------------------------------------------------
  {
    slug: "seguin-moreau-icone",
    cooperage: "seguin-moreau",
    kind: "family",
    name: "ICÔNE",
    line: "ICÔNE",
    oakSpecies: "Roble francés, americano o una combinación de ambos",
    sensoryGoals:
      "Seleccionar la madera por su potencial enológico, medido en laboratorio, para lograr un perfil preciso y repetible de una barrica a otra y de un año a otro.",
    recommendedWines: "Vinos tintos o blancos",
    internalNotes: "El sitio francés dice que ICÔNE tiene seis modelos; el sitio de Napa nombra Elegance, Finesse, Blanc, Low Aroma, Elevation y Synergie.",
    publish: true,
    chapters: {
      special:
        "ICÔNE es la respuesta de Seguin Moreau a una pregunta muy concreta: ¿cómo lograr que dos barricas den el mismo resultado? En lugar de elegir la madera solo por su bosque o su grano, la tonelería toma muestras de cada lote de duelas y las analiza en su laboratorio para medir las moléculas aromáticas y estructurantes que el roble puede ceder al vino. Con esa información arma cada barrica para que tenga un perfil definido de antemano. Detrás hay unos veinte años de investigación.",
    },
    sources: [SM_SCIENCE, SM_BARRELS, SM_ICONE_NAPA],
  },
  {
    slug: "seguin-moreau-icone-elegance",
    cooperage: "seguin-moreau",
    family: "seguin-moreau-icone",
    name: "ICÔNE Elegance",
    line: "ICÔNE",
    recommendedWines: "Vinos tintos de alta gama",
    sensoryGoals: "Sabores ricos y redondos, con aromas constantes.",
    publish: true,
    chapters: {
      special:
        "Dentro de la familia ICÔNE, Elegance es el modelo que Seguin Moreau destina a los grandes vinos tintos. Su objetivo declarado es aportar sabores ricos y redondos y, sobre todo, una aromática constante: que la barrica acompañe al vino de forma previsible, sin sorpresas. Para quien bebe, eso suele traducirse en un tinto de textura amable, donde la madera suma volumen sin tapar la fruta.",
      wine:
        "Seguin Moreau pensó Elegance para vinos tintos de alta gama.",
    },
    sources: [SM_ICONE_NAPA],
  },
  {
    slug: "seguin-moreau-icone-finesse",
    cooperage: "seguin-moreau",
    family: "seguin-moreau-icone",
    name: "ICÔNE Finesse",
    line: "ICÔNE",
    recommendedWines: "Tintos de estilo borgoñón",
    sensoryGoals: "Una boca flexible y sedosa.",
    publish: true,
    chapters: {
      special:
        "Finesse es el modelo ICÔNE que Seguin Moreau creó para los tintos de estilo borgoñón, esos vinos que valen más por su delicadeza que por su potencia. Su meta es una boca flexible y sedosa: una barrica que pule la textura del vino en lugar de imponerle su sello.",
    },
    sources: [SM_ICONE_NAPA],
  },
  {
    slug: "seguin-moreau-icone-synergie",
    cooperage: "seguin-moreau",
    family: "seguin-moreau-icone",
    name: "ICÔNE Synergie",
    line: "ICÔNE",
    oakSpecies: "Roble americano y roble francés",
    sensoryGoals: "Un perfil frutado, equilibrado y redondo.",
    publish: true,
    chapters: {
      special:
        "Synergie es el modelo ICÔNE que reúne lo mejor de dos mundos: combina roble americano y roble francés en una misma barrica. Seguin Moreau lo describe como frutado, equilibrado y redondo. El roble americano suele aportar una aromática más generosa y el francés, más estructura y discreción: juntos buscan un vino amable desde el primer sorbo.",
      wood: "A diferencia de la mayoría de las barricas, Synergie combina dos orígenes de roble: americano y francés, elegidos —como todo ICÔNE— por el análisis de su potencial enológico.",
    },
    sources: [SM_ICONE_NAPA],
  },
  {
    slug: "seguin-moreau-icone-low-aroma",
    cooperage: "seguin-moreau",
    family: "seguin-moreau-icone",
    name: "ICÔNE Low Aroma",
    line: "ICÔNE",
    sensoryGoals: "Complejidad olfativa discreta y un perfil de madera suave.",
    publish: true,
    chapters: {
      special:
        "Low Aroma —«bajo aroma»— es, dentro de ICÔNE, la barrica de la discreción. Seguin Moreau la diseñó para sumar complejidad al aroma del vino de manera sutil, con un perfil de madera suave. Es una barrica pensada para que se note el vino y no la madera: aporta crianza, oxigenación lenta y matices, pero deja en primer plano la fruta y el carácter de la uva.",
    },
    sources: [SM_ICONE_NAPA],
  },
  {
    slug: "seguin-moreau-element",
    cooperage: "seguin-moreau",
    name: "ELEMENT",
    line: "ELEMENT",
    oakSpecies: "Roble francés",
    grain: "Grano fino",
    seasoning: "Maduración prolongada en el parque de madera de la tonelería (sin duración publicada)",
    toast: "Tostado enológico (bousinage) específico y sutil",
    recommendedWines: "Grandes vinos tintos",
    sensoryGoals: "Acompañar a los tintos dejando expresar el terroir y revelando la frescura de la fruta.",
    period: "Lanzada en 2022",
    publish: true,
    chapters: {
      special:
        "ELEMENT es una de las creaciones más recientes de Seguin Moreau, lanzada en 2022. Nació con una idea clara: acompañar a los grandes tintos sin quitarles protagonismo, dejando que se exprese el lugar de donde vienen y realzando la frescura de la fruta. Para lograrlo, la tonelería combina roble francés de grano fino, madurado largamente en su parque de madera, con un tostado especialmente sutil.",
      wood: "ELEMENT se fabrica con roble francés de grano fino, seleccionado y madurado durante largo tiempo en el parque de madera de Seguin Moreau.",
      craft: "Su tostado fue diseñado especialmente para este modelo y es deliberadamente sutil: busca que la madera acompañe y no domine.",
    },
    sources: [SM_BARRELS, SM_BARRELS_FR],
  },
  {
    slug: "seguin-moreau-fraicheur",
    cooperage: "seguin-moreau",
    name: "Fraîcheur",
    oakSpecies: "Roble francés, con fondos de acacia",
    recommendedWines: "Vinos blancos ligeros",
    sensoryGoals: "Pensada para vinos blancos ligeros.",
    internalNotes: "Documentada en el sitio de Seguin Moreau Napa; no aparece en la página de gamas del sitio francés consultado.",
    publish: true,
    chapters: {
      special:
        "Fraîcheur —«frescura»— es una barrica singular de Seguin Moreau: combina duelas de roble francés con fondos de acacia, y sus duelas se curvan con agua en lugar de solo con fuego. La tonelería la pensó para vinos blancos ligeros, donde se busca preservar la vivacidad y no sumar notas tostadas.",
      craft: "En Fraîcheur las duelas se curvan con un proceso al agua y los fondos son de madera de acacia, una combinación poco habitual.",
    },
    sources: [smNapa("/barrels", "Barrels", "Barrica Fraîcheur: roble francés con fondos de acacia y curvado al agua; para vinos blancos ligeros.")],
  },
  {
    slug: "seguin-moreau-premium",
    cooperage: "seguin-moreau",
    name: "Premium",
    line: "Gamas tradicionales por grano (Sélection, Classic, Premium)",
    oakSpecies: "Roble francés",
    grain: "La línea tradicional se ofrece en grano semifino, fino o extrafino (no se publica cuál corresponde a Premium)",
    internalNotes: "No hay ficha individual pública. Grano y tueste exactos sin confirmar: pedir ficha técnica al proveedor.",
    publish: true,
    chapters: {
      special:
        "Premium pertenece a las líneas clásicas de Seguin Moreau, aquellas que la tonelería organiza por la finura del grano de su roble francés. Es la barrica tradicional de la casa: madera de bosques franceses, tostado al fuego y el oficio de una tonelería con casi dos siglos de historia. La documentación pública no detalla el grano ni el tostado exactos de esta línea, por eso aquí te contamos solo lo que está confirmado.",
    },
    sources: [SM_BARRELS, SM_BARRELS_FR],
  },
  {
    slug: "seguin-moreau-classic",
    cooperage: "seguin-moreau",
    name: "Classic",
    line: "Gamas tradicionales por grano (Sélection, Classic, Premium)",
    oakSpecies: "Roble francés",
    grain: "La línea tradicional se ofrece en grano semifino, fino o extrafino (no se publica cuál corresponde a Classic)",
    internalNotes: "En el inventario figura como «Clásica». Sin ficha individual pública.",
    publish: true,
    chapters: {
      special:
        "Classic es, como su nombre lo dice, la barrica clásica de Seguin Moreau: una de sus líneas tradicionales de roble francés, ordenadas por la finura del grano. Es la base sobre la que la tonelería construyó su prestigio. La documentación pública no detalla el grano ni el tostado exactos de esta línea, por eso aquí te contamos solo lo que está confirmado.",
    },
    sources: [SM_BARRELS, SM_BARRELS_FR],
  },

  // --- Nadalié ---------------------------------------------------------------
  {
    slug: "nadalie-perle-blanche",
    cooperage: "nadalie",
    name: "Perle Blanche",
    line: "Solution",
    oakOrigin: "Centro de Francia",
    seasoning: "24 meses",
    capacities: "225 a 600 L",
    recommendedWines: "Vinos blancos",
    sensoryGoals: "Dar a los vinos blancos una gama de aromas sutiles mediante un tostado frutado, especiado o floral.",
    publish: true,
    chapters: {
      special:
        "Perle Blanche —«perla blanca»— es la barrica que Nadalié diseñó para los vinos blancos, dentro de su línea Solution, pensada para crianzas que respetan la fruta. Se fabrica con roble del centro de Francia secado durante dos años, y se ofrece con tres tostados distintos —frutado, especiado o floral— según el carácter que el enólogo quiera acompañar.",
      wood: "La madera de Perle Blanche es roble del centro de Francia, secado durante veinticuatro meses.",
    },
    sources: [NAD_SOLUTION],
    variants: [
      {
        slug: "nadalie-perle-blanche-fruite",
        name: "Fruité",
        description:
          "Tostado «frutado». Nadalié la recomienda para Sauvignon y Chenin; busca una amplia gama de aromas, suavidad y un color brillante.",
        publish: true,
        sources: [NAD_SOLUTION],
        chapters: {
          special:
            "Tu barrica es la versión Fruité —«frutada»— de Perle Blanche, la barrica que Nadalié creó para los vinos blancos. Su tostado busca ampliar la paleta aromática del vino, darle suavidad y un color brillante. La tonelería la recomienda especialmente para Sauvignon y Chenin.",
          wine: "Nadalié recomienda la versión Fruité para Sauvignon y Chenin.",
        },
      },
    ],
  },
  {
    slug: "nadalie-assemblage",
    cooperage: "nadalie",
    name: "Assemblage",
    line: "Tradition",
    oakSpecies: "Roble francés",
    oakOrigin: "Selección de bosques prestigiosos del centro de Francia",
    grain: "Grano apretado (según Nadalié USA)",
    toast: "LT, LT+, Noisette, MT, LMT, MT+, SHT, HT",
    capacities: "225 a 600 L",
    sensoryGoals: "Redondez y carácter.",
    publish: true,
    chapters: {
      special:
        "Assemblage —«ensamblaje»— forma parte de la línea Tradition de Nadalié, la que más respeta el oficio clásico. Su nombre lo dice todo: reúne duelas de distintos bosques prestigiosos del centro de Francia, combinadas como se combinan los vinos de un gran corte, para lograr una barrica redonda y con carácter.",
      wood: "Assemblage combina roble de varios bosques reconocidos del centro de Francia, de grano apretado.",
    },
    sources: [NAD_TRADITION, NAD_US_FRENCH],
    variants: [
      {
        slug: "nadalie-assemblage-lmt",
        name: "Tostado Long Medium Toast (LMT)",
        toastCode: "LMT",
        description: "Tostado medio largo: más tiempo sobre la llama; según Nadalié, da taninos suaves y estructura en el medio de boca.",
        publish: true,
        internalNotes: "Definición publicada por Nadalié USA; el sitio francés lista LMT sin definirlo.",
        sources: [NAD_TOASTS, NAD_TRADITION],
        chapters: {
          craft:
            "Tu barrica recibió un tostado LMT —«medio largo»—: la madera pasa más tiempo sobre la llama, a fuego moderado. Según Nadalié, este tostado aporta taninos suaves y estructura en el medio de la boca.",
        },
      },
    ],
  },
  {
    slug: "nadalie-allier",
    cooperage: "nadalie",
    name: "Allier",
    line: "Tradition",
    oakSpecies: "Roble sésil (Quercus petraea)",
    oakOrigin: "Bosque de Allier (Francia)",
    toast: "LT, LT+, Noisette, MT, LMT, MT+, SHT, HT",
    capacities: "225 a 600 L",
    sensoryGoals: "El subsuelo volcánico del bosque aporta frescura, según la tonelería.",
    publish: true,
    chapters: {
      special:
        "La barrica Allier, de la línea Tradition de Nadalié, lleva el nombre del bosque de donde sale su madera: Allier, en el centro de Francia, uno de los nombres más reconocidos del roble francés. Nadalié la fabrica con robles sésiles finos de ese bosque y atribuye a su subsuelo volcánico la frescura que aporta.",
      wood: "Su madera es roble sésil del bosque de Allier, en el centro de Francia, que crece sobre un subsuelo de origen volcánico.",
    },
    sources: [NAD_TRADITION, NAD_US_FRENCH],
    variants: [
      {
        slug: "nadalie-allier-lmt",
        name: "Tostado Long Medium Toast (LMT)",
        toastCode: "LMT",
        description: "Tostado medio largo: más tiempo sobre la llama; según Nadalié, da taninos suaves y estructura en el medio de boca.",
        publish: true,
        internalNotes: "Definición publicada por Nadalié USA.",
        sources: [NAD_TOASTS, NAD_TRADITION],
        chapters: {
          craft:
            "Tu barrica recibió un tostado LMT —«medio largo»—: la madera pasa más tiempo sobre la llama, a fuego moderado. Según Nadalié, este tostado aporta taninos suaves y estructura en el medio de la boca.",
        },
      },
    ],
  },
  {
    slug: "nadalie-coopers-choice",
    cooperage: "nadalie",
    name: "Cooper's Choice",
    line: "Tradition (roble americano, Nadalié USA)",
    oakSpecies: "Roble blanco americano",
    oakOrigin: "Mezcla de robles de los bosques Apalaches y del Medio Oeste de Estados Unidos",
    sensoryGoals: "Elegancia, taninos suaves, respeto por la fruta y aporte aromático.",
    internalNotes: "Solo documentada en roble americano (nadalie.com). Duelas elegidas por sus maestros toneleros.",
    publish: true,
    chapters: {
      special:
        "Cooper's Choice significa «la elección del tonelero»: las duelas de esta barrica las eligen los maestros toneleros de Nadalié. Es una barrica de roble americano que mezcla madera de los bosques de los Apalaches y del Medio Oeste de Estados Unidos, y la casa le atribuye elegancia, taninos suaves, respeto por la fruta y un aporte aromático.",
      wood: "Cooper's Choice es de roble americano, una mezcla de robles de los Apalaches y del Medio Oeste elegidos por los maestros toneleros de Nadalié.",
    },
    sources: [NAD_US_AMERICAN],
    variants: [
      {
        slug: "nadalie-coopers-choice-mt",
        name: "Tostado Medium Toast (MT)",
        toastCode: "MT",
        description: "Tostado medio; según Nadalié, deja la fruta en primer plano con una complejidad aromática muy intensa.",
        publish: true,
        sources: [NAD_TOASTS],
        chapters: {
          craft: "Tu barrica recibió un tostado medio (MT). Según Nadalié, este tostado deja la fruta en primer plano y suma una complejidad aromática intensa.",
        },
      },
      {
        slug: "nadalie-coopers-choice-noisette",
        name: "Tostado Noisette",
        toastCode: "Noisette",
        description: "Calor de baja intensidad durante más tiempo; según Nadalié, da un vino más dulce y elegante.",
        publish: true,
        sources: [NAD_TOASTS],
        chapters: {
          craft: "Tu barrica recibió el tostado Noisette —«avellana»—: fuego de baja intensidad durante más tiempo. Según Nadalié, da vinos de sensación más dulce y elegante.",
        },
      },
    ],
  },

  // --- Mercurey --------------------------------------------------------------
  {
    slug: "mercurey-selection-nicolas-cll",
    cooperage: "mercurey",
    name: "Selection Nicolas CLL",
    line: "Tradition",
    toast: "Tostado sutil (CLL)",
    agingGuidance: "10 meses o más",
    recommendedWines: "Vinos blancos y tintos",
    sensoryGoals: "Aportar frescura y largo al vino, con un tostado sutil que respeta la fruta.",
    publish: true,
    chapters: {
      special:
        "Selection Nicolas CLL pertenece a la línea Tradition de la Tonnellerie de Mercurey. La tonelería la diseñó para aportar frescura y largo al vino, combinando un tostado sutil con el respeto por la fruta. Sirve tanto para blancos como para tintos, en crianzas de diez meses o más.",
      wine: "Mercurey recomienda esta barrica para crianzas de diez meses o más, en blancos y tintos.",
    },
    sources: [merc("/en/gamme/tradition-range/", "Tradition range", "Selection Nicolas CLL: frescura y largo, tostado sutil, blancos y tintos, crianza de 10 meses o más.")],
  },
  {
    slug: "mercurey-prestige",
    cooperage: "mercurey",
    name: "Prestige",
    line: "Terroirs",
    oakOrigin: "Robles crecidos en suelos arcillo-arenosos",
    grain: "Mezcla exclusiva de granos muy finos",
    toast: "CL / CLL",
    agingGuidance: "10 meses",
    sensoryGoals: "Riqueza, elegancia y profundidad.",
    internalNotes: "Inventario: «MERCUREY CLL PRESTIGE 19». La gama Terroirs actual podría diferir de la de 2019.",
    publish: true,
    chapters: {
      special:
        "Prestige forma parte de la gama Terroirs de la Tonnellerie de Mercurey, que ordena sus barricas según el suelo donde creció el roble. Prestige reúne granos muy finos de robles crecidos en suelos arcillo-arenosos; la tonelería destaca el tono rosado de su madera y un sutil aroma que recuerda al cedro, y la diseñó para aportar riqueza, elegancia y profundidad.",
      wood: "La madera de Prestige proviene de robles que crecieron en suelos arcillo-arenosos, con un grano muy fino y un característico tono rosado.",
    },
    sources: [merc("/en/gamme/terroirs-range/", "Terroirs range", "Prestige: granos muy finos de suelos arcillo-arenosos; tono rosado y aroma a cedro; riqueza, elegancia y profundidad; 10 meses; tostado CL/CLL.")],
  },

  // --- Rousseau --------------------------------------------------------------
  {
    slug: "rousseau-piano",
    cooperage: "rousseau",
    name: "PIANO®",
    line: "Gamme Expert",
    internalNotes:
      "Solo se documenta que fue el primer modelo de la gama Expert (fecha ambigua entre 2004 y 2007). Faltan madera, tostado y objetivos: leer el catálogo PDF 2026 o pedir ficha.",
    publish: true,
    chapters: {
      special:
        "PIANO® tiene un lugar especial en la historia de la Tonnellerie Rousseau: fue el primer modelo con el que la casa lanzó su Gama Expert, la línea donde concentra sus desarrollos técnicos. Todavía no contamos con la ficha técnica de este modelo, así que preferimos no describir su madera ni su tostado hasta tenerla.",
    },
    sources: [{ title: "Notre histoire", url: "https://www.tonnellerie-rousseau.com/notre-histoire/", publisher: "Tonnellerie Rousseau", kind: "official", language: "fr", supports: "PIANO® como primer modelo comercializado de la gama Expert." }],
  },

  // --- Saint Martin ----------------------------------------------------------
  {
    slug: "saint-martin-n3",
    cooperage: "saint-martin",
    name: "N°3",
    grain: "Ensamblaje de granos semifinos",
    toast: "Dos tostados: uno para blancos y otro para tintos",
    agingGuidance: "Crianzas cortas, de 6 a 9 meses",
    sensoryGoals:
      "Aportar notas avainilladas y especiadas conservando la frescura de la fruta; dulzor en el ataque y volumen en el medio de boca; integración rápida.",
    internalNotes: "B / R del inventario: probablemente los tostados para blancos y tintos, pero la tonelería no publica esos códigos. Ficha técnica PDF escaneada, sin leer.",
    publish: true,
    chapters: {
      special:
        "La N°3 es la barrica más «golosa» de la Tonnellerie Saint Martin, como la propia casa la define. Está hecha con un ensamblaje de granos semifinos y se ofrece con dos tostados, uno pensado para blancos y otro para tintos. Su propósito es sumar notas de vainilla y especias sin perder la frescura de la fruta, con una sensación de dulzor al comienzo y volumen en el medio de la boca. Es una barrica para crianzas cortas, de seis a nueve meses, que se integra rápido al vino.",
      wine: "Saint Martin la propone para crianzas cortas, de seis a nueve meses.",
    },
    sources: [{ title: "La gamme — N°3", url: "https://www.tonnelleriesaintmartin.com/la-gamme/", publisher: "Tonnellerie Saint Martin", kind: "official", language: "fr", supports: "N°3: granos semifinos, dos tostados (blancos/tintos), vainilla y especias, frescura, dulzor y volumen, crianza de 6 a 9 meses." }],
  },
];

// ---------------------------------------------------------------------------
// Aliases: inventory designations (normalized, without year)
// ---------------------------------------------------------------------------

const UNKNOWN_CODE = "no documentado por el fabricante; se conserva sin interpretar";

export const ALIASES: AliasSeed[] = [
  { labelKey: "SM PREMIUN", examples: ["SM PREMIUN 19"], cooperage: "seguin-moreau", model: "seguin-moreau-premium", status: "verified", codesNote: "PREMIUN = Premium (error de escritura). SM = Seguin Moreau: todos los modelos con prefijo SM coinciden con productos de Seguin Moreau." },
  { labelKey: "SM PREMIUM", examples: ["SM PREMIUM 24"], cooperage: "seguin-moreau", model: "seguin-moreau-premium", status: "verified", codesNote: "SM = Seguin Moreau." },
  { labelKey: "SEGUIN M PREMIUM RF TMLO", examples: ["SEGUIN M PREMIUM RF TMLO 2025"], cooperage: "seguin-moreau", model: "seguin-moreau-premium", status: "verified", codesNote: `RF y TMLO: ${UNKNOWN_CODE}. Probablemente indican grano/tostado: pedir ficha al proveedor.` },
  { labelKey: "SM CLASICA", examples: ["SM CLASICA 20", "SM CLASICA 24"], cooperage: "seguin-moreau", model: "seguin-moreau-classic", status: "verified", codesNote: "CLASICA = Classic." },
  { labelKey: "SM ICONO ELEGANCE", examples: ["SM ICONO ELEGANCE 19"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-elegance", status: "verified", codesNote: "ICONO = ICÔNE." },
  { labelKey: "SM ELEGANCE MLO", examples: ["SM ELEGANCE MLO 23"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-elegance", status: "verified", codesNote: `Elegance solo existe dentro de ICÔNE. MLO: ${UNKNOWN_CODE}.` },
  { labelKey: "SM ICONE FINESE", examples: ["SM ICONE FINESE 22"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-finesse", status: "verified", codesNote: "FINESE = Finesse." },
  { labelKey: "SM ICONE SINERGIE", examples: ["SM ICONE SINERGIE 22"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-synergie", status: "verified", codesNote: "SINERGIE = Synergie (grafía oficial)." },
  { labelKey: "SM SYNERGIE ML", examples: ["SM SYNERGIE ML 23"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-synergie", status: "verified", codesNote: `SYNERGIE = Synergie. ML: ${UNKNOWN_CODE}.` },
  { labelKey: "SM LOW AROMA ICONO", examples: ["SM LOW AROMA ICONO 19", "SM LOW AROMA ICONO 23"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-low-aroma", status: "verified", codesNote: "ICONO = ICÔNE." },
  { labelKey: "SM LOW AROMA M", examples: ["SM LOW AROMA M 23"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-low-aroma", status: "verified", codesNote: `Low Aroma solo se documenta dentro de ICÔNE. M: ${UNKNOWN_CODE} (posiblemente tostado medio).` },
  { labelKey: "SEGUIN M LOW AROMA", examples: ["SEGUIN M LOW AROMA 2025"], cooperage: "seguin-moreau", model: "seguin-moreau-icone-low-aroma", status: "verified", codesNote: "SEGUIN M = Seguin Moreau." },
  { labelKey: "SM FRANICHEUR", examples: ["SM FRANICHEUR 22"], cooperage: "seguin-moreau", model: "seguin-moreau-fraicheur", status: "verified", codesNote: "FRANICHEUR = Fraîcheur (error de escritura)." },
  { labelKey: "FRAICHEUR", examples: ["FRAICHEUR 24"], cooperage: "seguin-moreau", model: "seguin-moreau-fraicheur", status: "pending", internalNotes: "Sin prefijo de tonelería. Probablemente Seguin Moreau Fraîcheur (como «SM FRANICHEUR 22»): confirmar con el grabado o la factura." },
  { labelKey: "SM ELEMENT", examples: ["SM ELEMENT 24"], cooperage: "seguin-moreau", model: "seguin-moreau-element", status: "verified" },
  { labelKey: "SEGUIN M ELEMENT F1", examples: ["SEGUIN M ELEMENT F1 2025"], cooperage: "seguin-moreau", model: "seguin-moreau-element", status: "verified", codesNote: `F1: ${UNKNOWN_CODE}.` },

  { labelKey: "MERCUREY CLL PRESTIGE", examples: ["MERCUREY CLL PRESTIGE 19"], cooperage: "mercurey", model: "mercurey-prestige", status: "verified", codesNote: "CLL figura en el catálogo como tostado de Prestige, sin definición publicada." },
  { labelKey: "MERCUREY SELECTION NICOLAS CLL", examples: ["MERCUREY SELECTION NICOLAS CLL 23"], cooperage: "mercurey", model: "mercurey-selection-nicolas-cll", status: "verified", codesNote: "Coincide literalmente con el nombre del catálogo." },
  { labelKey: "MERCUREY CLL", examples: ["MERCUREY CLL 21"], cooperage: "mercurey", status: "partial", codesNote: "CLL aparece en varios modelos (Selection Nicolas CLL, Prestige, Haute Futaie): el modelo no puede deducirse." },
  { labelKey: "MERCURY FRANCE", examples: ["MERCURY FRANCE 24"], cooperage: "mercurey", status: "pending", internalNotes: "Probablemente Tonnellerie de Mercurey, pero no existe un producto «France» en su catálogo. Confirmar tonelería y modelo." },

  { labelKey: "NADALIE PERLA BLANCA", examples: ["NADALIE PERLA BLANCA 21", "NADALIE PERLA BLANCA 22"], cooperage: "nadalie", model: "nadalie-perle-blanche", status: "partial", codesNote: "PERLA BLANCA = Perle Blanche. La variante (Fruité, Épicé o Floral) no figura." },
  { labelKey: "NADALIE PERLA BLANCHE", examples: ["NADALIE PERLA BLANCHE"], cooperage: "nadalie", model: "nadalie-perle-blanche", status: "partial", codesNote: "Perle Blanche sin variante ni año." },
  { labelKey: "NADALIE PERLE BL FRUITE", examples: ["NADALIE PERLE BL. FRUITE 22", "NADALIE PERLE BL. FRUITE 23"], cooperage: "nadalie", model: "nadalie-perle-blanche", variant: "nadalie-perle-blanche-fruite", status: "verified", codesNote: "PERLE BL. FRUITE = Perle Blanche Fruité." },
  { labelKey: "NADALIE ASAMBLAGE", examples: ["NADALIE ASAMBLAGE 21"], cooperage: "nadalie", model: "nadalie-assemblage", status: "verified", codesNote: "ASAMBLAGE = Assemblage. Tostado no indicado." },
  { labelKey: "NADALIE ASSEMBLAGE LMT", examples: ["NADALIE ASSEMBLAGE LMT"], cooperage: "nadalie", model: "nadalie-assemblage", variant: "nadalie-assemblage-lmt", status: "verified", codesNote: "LMT = Long Medium Toast (definido por Nadalié). Sin año." },
  { labelKey: "NADALIE ALLIER LMT", examples: ["NADALIE ALLIER LMT 23"], cooperage: "nadalie", model: "nadalie-allier", variant: "nadalie-allier-lmt", status: "verified", codesNote: "LMT = Long Medium Toast." },
  { labelKey: "NADALIE COOPER CHOISE MT", examples: ["NADALIE COOPER CHOISE MT 21"], cooperage: "nadalie", model: "nadalie-coopers-choice", variant: "nadalie-coopers-choice-mt", status: "verified", codesNote: "COOPER CHOISE = Cooper's Choice; MT = Medium Toast." },
  { labelKey: "NADALIE COOPER CHOICE", examples: ["NADALIE COOPER CHOICE 25"], cooperage: "nadalie", model: "nadalie-coopers-choice", status: "verified", codesNote: "Tostado no indicado." },
  { labelKey: "NADALIE CHOISE NOISET", examples: ["NADALIE CHOISE NOISET 21"], cooperage: "nadalie", model: "nadalie-coopers-choice", variant: "nadalie-coopers-choice-noisette", status: "pending", internalNotes: "Probablemente Cooper's Choice con tostado Noisette, pero falta «COOPER». Confirmar antes de aprobar." },
  { labelKey: "NADALIE MISURI AMERI MT", examples: ["NADALIE MISURI AMERI MT 21"], cooperage: "nadalie", status: "partial", codesNote: "MISURI = Missouri, origen forestal de roble americano documentado por Nadalié (no es un modelo); AMERI = americano; MT = Medium Toast. Modelo comercial sin identificar." },
  { labelKey: "NADALIE AO MTTH AMERI", examples: ["NADALIE AO MTTH AMERI 22"], cooperage: "nadalie", status: "partial", codesNote: `AMERI = americano. AO y MTTH: ${UNKNOWN_CODE} (MT podría ser Medium Toast; TH no figura).` },
  { labelKey: "NADALIE FO LMT", examples: ["NADALIE FO LMT 22"], cooperage: "nadalie", status: "partial", codesNote: `LMT = Long Medium Toast. FO: ${UNKNOWN_CODE}.` },

  { labelKey: "GARBELLOTTO", examples: ["GARBELLOTTO 21", "GARBELLOTTO 22", "GARBELLOTTO 23", "GARBELLOTTO 24"], cooperage: "garbellotto", status: "partial", codesNote: "Garbellotto no publica líneas con nombre para sus barricas: falta origen del roble y tostado." },
  { labelKey: "ORION", examples: ["ORION 20", "ORION 21", "ORION 24"], cooperage: "orion", status: "partial", codesNote: "Orion tiene tres líneas (Sélection Noble, Assemblage Traditionnel, Assemblage Grains Fins); el inventario no indica cuál." },
  { labelKey: "ORION M BETA", examples: ["ORION M BETA"], cooperage: "orion", status: "partial", codesNote: `M y BETA: ${UNKNOWN_CODE}. Sin año.` },
  { labelKey: "RUSEAU PIANO", examples: ["RUSEAU PIANO 21"], cooperage: "rousseau", model: "rousseau-piano", status: "verified", codesNote: "RUSEAU = Rousseau; PIANO® es un modelo de su gama Expert." },
  { labelKey: "SAINT MARTIN B LA N3", examples: ["SAINT MARTIN B La N°3 2024"], cooperage: "saint-martin", model: "saint-martin-n3", status: "verified", codesNote: "La N°3 = modelo N°3. B: probablemente el tostado para blancos, no documentado como código." },
  { labelKey: "SAINT MARTIN R LA N3", examples: ["SAINT MARTIN R La N° 3 2024"], cooperage: "saint-martin", model: "saint-martin-n3", status: "verified", codesNote: "R: probablemente el tostado para tintos, no documentado como código." },
  { labelKey: "FRANCOIS FRERES TGMX", examples: ["FRANCOIS FRERES TGMX"], cooperage: "francois-freres", status: "partial", codesNote: "MX = tostado «Moyenne Longue» en el catálogo de François Frères; TG no documentado. Sin año." },
];

/** The winery's inventory exactly as received (one line per physical barrel). Used for docs and tests only. */
export const INVENTORY: string[] = [
  "SM PREMIUN 19", "SM PREMIUN 19", "SM ICONO ELEGANCE 19", "SM ICONO ELEGANCE 19", "MERCUREY CLL PRESTIGE 19",
  "SM LOW AROMA ICONO 19", "SM CLASICA 20", "SM CLASICA 20", "ORION 20", "MERCUREY CLL 21", "NADALIE PERLA BLANCA 21",
  "NADALIE CHOISE NOISET 21", "GARBELLOTTO 21", "ORION 21", "NADALIE COOPER CHOISE MT 21", "RUSEAU PIANO 21",
  "NADALIE ASAMBLAGE 21", "NADALIE MISURI AMERI MT 21", "NADALIE PERLA BLANCA 21", "NADALIE PERLA BLANCA 21",
  "NADALIE ASAMBLAGE 21", "GARBELLOTTO 22", "GARBELLOTTO 22", "NADALIE AO MTTH AMERI 22", "NADALIE AO MTTH AMERI 22",
  "NADALIE FO LMT 22", "SM ICONE SINERGIE 22", "NADALIE PERLA BLANCA 22", "SM FRANICHEUR 22", "SM ICONE FINESE 22",
  "NADALIE FO LMT 22", "NADALIE FO LMT 22", "NADALIE FO LMT 22", "NADALIE PERLE BL. FRUITE 22", "NADALIE PERLE BL. FRUITE 22",
  "SM SYNERGIE ML 23", "SM ELEGANCE MLO 23", "SM ELEGANCE MLO 23", "SM SYNERGIE ML 23", "SM SYNERGIE ML 23",
  "SM LOW AROMA ICONO 23", "SM LOW AROMA ICONO 23", "MERCUREY SELECTION NICOLAS CLL 23", "SM SYNERGIE ML 23",
  "SM LOW AROMA ICONO 23", "SM LOW AROMA ICONO 23", "SM LOW AROMA ICONO 23", "SM LOW AROMA ICONO 23",
  "NADALIE PERLE BL. FRUITE 23", "NADALIE ALLIER LMT 23", "SM LOW AROMA M 23", "SM LOW AROMA M 23", "GARBELLOTTO 23",
  "NADALIE ASSEMBLAGE LMT", "NADALIE PERLA BLANCHE", "NADALIE PERLA BLANCHE", "NADALIE ASSEMBLAGE LMT", "GARBELLOTTO 24",
  "ORION 24", "ORION 24", "SAINT MARTIN B La N°3 2024", "SAINT MARTIN R La N° 3 2024", "SM CLASICA 24", "SM CLASICA 24",
  "SM CLASICA 24", "SM ELEMENT 24", "SM ELEMENT 24", "SM PREMIUM 24", "SM PREMIUM 24", "SM PREMIUM 24", "FRAICHEUR 24",
  "MERCURY FRANCE 24", "MERCURY FRANCE 24", "SM ELEMENT 24", "ORION 24", "ORION 24", "NADALIE COOPER CHOICE 25",
  "SEGUIN M ELEMENT F1 2025", "ORION M BETA", "FRANCOIS FRERES TGMX", "SEGUIN M LOW AROMA 2025", "SEGUIN M PREMIUM RF TMLO 2025",
];
