import type { Lane, Locale, Series, StoryItem } from './catalog';

type OtherLocale = Exclude<Locale, 'en'>;
type Localized<T> = Record<OtherLocale, T>;

const lanes: Record<Lane, Localized<string>> = {
  Romance: { pt: 'Romance', fr: 'Romance', es: 'Romance', zh: '爱情' },
  Royalty: { pt: 'Realeza', fr: 'Royauté', es: 'Realeza', zh: '王室' },
  Triumph: { pt: 'Superação', fr: 'Triomphe', es: 'Superación', zh: '逆境与胜利' },
  'Black Joy': { pt: 'Alegria negra', fr: 'Joie noire', es: 'Alegría negra', zh: '黑人生活的喜悦' },
  'Black Wealth': { pt: 'Riqueza negra', fr: 'Fortunes noires', es: 'Riqueza negra', zh: '黑人家族财富' },
  Faith: { pt: 'Fé', fr: 'Foi', es: 'Fe', zh: '信仰' },
};

const pairings: Record<string, Localized<string>> = {
  'African American + African': { pt: 'Afro-americanos e africanos', fr: 'Afro-Américains et Africains', es: 'Afroestadounidenses y africanos', zh: '非裔美国人与非洲人' },
  'African + European': { pt: 'Africanos e europeus', fr: 'Africains et Européens', es: 'Africanos y europeos', zh: '非洲人与欧洲人' },
  'African + African': { pt: 'Africanos', fr: 'Africains', es: 'Africanos', zh: '非洲人' },
  'African + Afro-Brazilian': { pt: 'Africanos e afro-brasileiros', fr: 'Africains et Afro-Brésiliens', es: 'Africanos y afrobrasileños', zh: '非洲人与非裔巴西人' },
  'African + Chinese': { pt: 'Africanos e chineses', fr: 'Africains et Chinois', es: 'Africanos y chinos', zh: '非洲人与中国人' },
};

type SeriesCopy = {
  hook: string;
  teases: readonly [string, string, string];
};

const stories: Record<string, Localized<SeriesCopy>> = {
  'lagos-to-houston': {
    pt: {
      hook: 'Uma enfermeira de Lagos se casa com um homem de Houston cuja família já planejou um futuro sem ela.',
      teases: ['Diante de todos, Bísí propõe que as enfermeiras façam uma oferta juntas.', 'Bísí aceita o emprego fora da cidade sob uma condição que muda o destino da verba.', 'Bísí deixa a tia apresentar a proposta da família e exige uma votação pública.'],
    },
    fr: {
      hook: 'Une infirmière de Lagos épouse un homme de Houston dont la famille a déjà imaginé l’avenir sans elle.',
      teases: ['Devant tout le monde, Bísí propose aux infirmières de faire une offre commune.', 'Bísí accepte le poste hors de la ville à une condition qui change l’affectation des fonds.', 'Bísí laisse la tante présenter l’offre de la famille et exige un vote public.'],
    },
    es: {
      hook: 'Una enfermera de Lagos se casa con un hombre de Houston cuya familia ya ha planeado un futuro sin ella.',
      teases: ['Delante de todos, Bísí propone que las enfermeras presenten una oferta juntas.', 'Bísí acepta el puesto fuera de la ciudad con una condición que cambia el destino de los fondos.', 'Bísí deja que la tía presente la oferta familiar y exige una votación pública.'],
    },
    zh: {
      hook: '一名拉各斯护士嫁进休斯敦的一个家庭，而这家人早已安排好了没有她的未来。',
      teases: ['比西当众提议由护士们共同出价。', '比西接受外地的职位，但她提出了一个会改变资金用途的条件。', '比西让姑妈提出家族的方案，并坚持公开表决。'],
    },
  },
  'heir-from-accra': {
    pt: {
      hook: 'Uma arquivista britânica de origem ganesa herda um assento em uma antiga família inglesa e um voto disputado por todos.',
      teases: ['Akosua pede que o conselho considere o voto dos inquilinos antes de escolher quem vai presidi-lo.', 'Akosua leva o arquivo da propriedade de volta ao ramo da família que o iniciou.', 'Akosua pede ao comprador que apoie uma escola capaz de recomprar o próprio terreno.'],
    },
    fr: {
      hook: 'Une archiviste britannico-ghanéenne hérite d’un siège au sein d’une vieille famille anglaise et d’une voix que tous convoitent.',
      teases: ['Akosua soumet le vote des locataires au conseil avant qu’il ne choisisse sa présidence.', 'Akosua rapporte les archives du domaine à la branche de la famille qui les a constituées.', 'Akosua demande à l’acheteur de soutenir une école qui pourra racheter son propre terrain.'],
    },
    es: {
      hook: 'Una archivista británica de origen ghanés hereda un puesto en una antigua familia inglesa y un voto que todos codician.',
      teases: ['Akosua presenta el voto de los inquilinos antes de que el consejo elija quién lo presidirá.', 'Akosua devuelve el archivo de la finca a la rama de la familia que lo creó.', 'Akosua pide al comprador que apoye a una escuela capaz de recomprar sus propios terrenos.'],
    },
    zh: {
      hook: '一位加纳裔英国档案员继承了英国老家族的一个席位，以及一张人人都想争取的选票。',
      teases: ['在委员会选出主席前，阿科苏阿提交了租户的表决结果。', '阿科苏阿把庄园的档案带回最初建立档案的那一支家族。', '阿科苏阿请买家支持一所能够自行买回土地的学校。'],
    },
  },
  'reading-of-the-will': {
    pt: {
      hook: 'Três irmãos de Lagos se reúnem para dividir a fortuna da mãe e descobrem que ela deixou o futuro de cada um nas mãos dos outros.',
      teases: ['Nkem apoia a transferência da oficina para os funcionários e abre o envelope antes que alguém saia.', 'Os irmãos dividem as propriedades e deixam que os funcionários da antiga oficina escolham onde trabalhar.', 'Nkem chama Tola para o lugar vazio à mesa e pede que ela defina a primeira condição da empresa em comum.'],
    },
    fr: {
      hook: 'Trois enfants d’une même famille à Lagos se réunissent pour partager la fortune de leur mère et découvrent qu’elle a placé l’avenir de chacun entre les mains des autres.',
      teases: ['Nkem soutient la reprise de l’atelier par le personnel et ouvre l’enveloppe avant que quiconque ne parte.', 'La fratrie partage les propriétés et laisse au personnel de l’ancien atelier le choix de son lieu de travail.', 'Nkem invite Tola à la place libre et lui demande de poser la première condition d’une entreprise commune.'],
    },
    es: {
      hook: 'Tres hermanos de Lagos se reúnen para repartir la fortuna de su madre y descubren que ella dejó el futuro de cada uno en manos de los demás.',
      teases: ['Nkem apoya el traspaso del taller al personal y abre el sobre antes de que se vaya nadie.', 'Los hermanos se reparten las propiedades y dejan que la plantilla del antiguo taller elija dónde trabajar.', 'Nkem invita a Tola al sitio vacío y le pide que fije la primera condición de una empresa compartida.'],
    },
    zh: {
      hook: '拉各斯的三兄妹为分配母亲的遗产而聚在一起，却发现母亲把每个人的未来都交到了其他人手里。',
      teases: ['恩凯姆支持把工坊交给员工，并在众人离开前拆开了信封。', '三兄妹分配产业，让老工坊的员工自己选择去哪里工作。', '恩凯姆请托拉坐到空位上，让她提出共同经营公司的第一个条件。'],
    },
  },
  'luanda-to-salvador': {
    pt: {
      hook: 'Uma chef angolana abre um restaurante na Bahia e descobre que alguém vendeu o prato mais famoso de sua família.',
      teases: ['Antes de assinar, Lídia convida todos que salvaram o restaurante a se sentarem à mesa.', 'Lídia e Joana juntam as duas cozinhas em um só cardápio e pedem às mães que escolham o primeiro serviço.', 'Joana leva o terceiro molho de chaves às irmãs da feira e pergunta o que ele deveria abrir.'],
    },
    fr: {
      hook: 'Une cheffe angolaise ouvre un restaurant à Bahia et découvre que quelqu’un a vendu le plat signature de sa famille.',
      teases: ['Avant de signer, Lídia invite à sa table toutes les personnes qui ont sauvé le restaurant.', 'Lídia et Joana réunissent leurs deux cuisines sur un même menu et demandent à leurs mères de choisir le premier service.', 'Joana apporte le troisième trousseau aux sœurs du marché et leur demande ce qu’il devait ouvrir.'],
    },
    es: {
      hook: 'Una chef angoleña abre un restaurante en Bahía y descubre que alguien ha vendido el plato estrella de su familia.',
      teases: ['Antes de firmar, Lídia invita a sentarse a todos los que salvaron el restaurante.', 'Lídia y Joana reúnen ambas cocinas en un menú y piden a sus madres que elijan el primer servicio.', 'Joana lleva el tercer juego de llaves a las hermanas del mercado y pregunta qué debían abrir.'],
    },
    zh: {
      hook: '一位安哥拉厨师在巴伊亚开了家餐馆，却发现有人把她家的招牌菜卖了出去。',
      teases: ['签字前，莉迪娅请所有救过餐馆的人入座。', '莉迪娅和乔安娜把两家厨房的菜写进同一张菜单，请两人的母亲决定第一餐怎么做。', '乔安娜把第三串钥匙带给市场里的姐妹，问她们这串钥匙原本要开什么。'],
    },
  },
  guangzhou: {
    pt: {
      hook: 'Um comerciante ganês e a filha de um industrial de Guangzhou põem em risco o sustento de duas famílias por uma remessa que ambos assinaram.',
      teases: ['Kwame convida o pai de Mei a assinar como testemunha e deixa os trabalhadores definirem as condições.', 'Mei propõe separar as empresas e registrar a antiga promessa da família nas duas faturas.', 'Kwame pede às escolas que encomendem uma nova linha diretamente à oficina de Mei.'],
    },
    fr: {
      hook: 'Un commerçant ghanéen et la fille d’un industriel de Guangzhou mettent en jeu les revenus de deux familles pour une livraison qu’ils ont tous deux signée.',
      teases: ['Kwame invite le père de Mei à signer comme témoin et laisse le personnel fixer les conditions.', 'Mei propose de séparer les entreprises et d’inscrire l’ancienne promesse familiale sur les deux factures.', 'Kwame demande aux écoles de commander une nouvelle gamme directement à l’atelier de Mei.'],
    },
    es: {
      hook: 'Un comerciante ghanés y la hija de un empresario de Guangzhou arriesgan el sustento de dos familias por un envío que ambos firmaron.',
      teases: ['Kwame invita al padre de Mei a firmar como testigo y deja que los trabajadores fijen las condiciones.', 'Mei propone separar los negocios y dejar constancia de la antigua promesa familiar en ambas facturas.', 'Kwame pide a las escuelas que encarguen una nueva línea directamente al taller de Mei.'],
    },
    zh: {
      hook: '一位加纳商人与一位广州工厂老板的女儿共同签收了一批货，由此让两家的生计面临风险。',
      teases: ['夸梅请梅的父亲签字作证，并让工人们自己定条件。', '梅建议把两家企业分开，同时把家族当年的承诺写进双方的发票。', '夸梅请学校直接向梅的工作室订做一套新产品。'],
    },
  },
  'first-lady': {
    pt: {
      hook: 'Em um país fictício da África Ocidental, a esposa do presidente governa da cozinha até que as pessoas que ela alimenta exigem uma voz nas decisões.',
      teases: ['Aïssata chama os cozinheiros e deixa o representante eleito por eles ler o primeiro documento.', 'Aïssata cumpre a antiga promessa e submete seu próprio cargo a uma votação.', 'Aïssata pede que o presidente da assembleia leia os dois documentos e diga em voz alta quem os assinou.'],
    },
    fr: {
      hook: 'Dans un État fictif d’Afrique de l’Ouest, la femme du président gouverne depuis sa cuisine, jusqu’au jour où les gens qu’elle nourrit réclament une place à la table des décisions.',
      teases: ['Aïssata fait entrer les cuisiniers et laisse leur représentant élu lire le premier document.', 'Aïssata tient son ancienne promesse et soumet son propre rôle à un vote.', 'Aïssata demande à la présidence de l’assemblée de lire les deux documents et de nommer tous les signataires.'],
    },
    es: {
      hook: 'En un país ficticio de África occidental, la esposa del presidente gobierna desde su cocina hasta que las personas a las que alimenta exigen participar en las decisiones.',
      teases: ['Aïssata llama a los cocineros y deja que su representante electo lea el primer documento.', 'Aïssata cumple su antigua promesa y somete su propio cargo a votación.', 'Aïssata pide que se lean ambos documentos en la asamblea y que se nombre a todos los firmantes.'],
    },
    zh: {
      hook: '在一个虚构的西非国家，总统夫人从厨房里处理国事，直到她一直供餐的人们要求参与决策。',
      teases: ['艾萨塔请厨师们进来，让他们选出的代表宣读第一份文件。', '艾萨塔履行旧承诺，把自己的公职交由大家投票决定。', '艾萨塔请议长宣读两份文件，并念出所有签署人的名字。'],
    },
  },
};

export function laneName(lane: Lane, locale: Locale) {
  return locale === 'en' ? lane : lanes[lane][locale];
}

export function seriesPairing(series: Series, locale: Locale) {
  return locale === 'en' ? series.pairing : pairings[series.pairing]?.[locale] ?? series.pairing;
}

export function seriesHook(series: Series, locale: Locale) {
  return locale === 'en' ? series.hook : stories[series.id]?.[locale].hook ?? series.hook;
}

export function endingTease(series: Series, ending: StoryItem, locale: Locale) {
  return locale === 'en' ? ending.synopsis[0] : stories[series.id]?.[locale].teases[ending.number - 1] ?? ending.synopsis[0];
}
