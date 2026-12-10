/**
 * «Цікаво»: по одному-три перевірені факти на вид. Теорія в паспорті лишається серйозною,
 * тут — лише живі подробиці. Кожен факт має джерело (див. коментар).
 */
import { getLang } from '../i18n';

type Fact = [uk: string, en: string];

const FACTS: Record<string, Fact[]> = {
  dragonfly: [
    // UC Davis (Crane), 2020
    ['Бабка завершує до 95% полювань, за які береться, і при цьому летить лише приблизно на 1 м/с швидше за свою здобич.', 'A dragonfly completes up to 95% of the hunts it starts, while flying only about 1 m/s faster than its prey.'],
    // J Exp Biol 2020, Pantala flavescens
    ['Якщо навантажити бабку вантажем, вона може створити силу до ≈4,3 ваги свого тіла. У звичайному повороті їй вистачає ≈1,5.', 'Loaded with extra weight, a dragonfly can produce a force of up to ≈4.3 times its body weight. A normal turn needs only ≈1.5.'],
  ],
  locust: [
    // eLife digest
    ['У довгому перельоті сарана спершу палить цукри, а далі переходить на жир: він енергоємніший за вагою, і запасів вистачає на години польоту.', 'On a long flight a locust first burns sugars, then switches to fat, which holds more energy per gram and lasts for hours of flight.'],
  ],
  fly: [
    // PMC7695506; Wikipedia: vibrating structure gyroscope
    ['Жужжальця мухи — крихітні «гантельки», що відчувають обертання тіла за силою Коріоліса, тобто це біологічні вібраційні гіроскопи. Схожі MEMS-гіроскопи стоять і в смартфонах.', 'A fly\'s halteres are tiny "dumbbells" that sense body rotation through the Coriolis force, i.e. biological vibrating gyroscopes. Similar MEMS gyroscopes sit inside smartphones.'],
  ],
  mosquito: [
    // PMC4874427, Aedes aegypti
    ['У комара Aedes aegypti самець звучить близько 690 Гц, самка — близько 480 Гц. Перед парою вони підлаштовують тон один під одного, і їхні гармоніки збігаються у співвідношенні 3:2.', 'In Aedes aegypti a male sounds at about 690 Hz and a female at about 480 Hz. Before mating they tune their tones to each other until their harmonics match in a 3:2 ratio.'],
  ],
  hawkmoth: [
    // Wikipedia: Hummingbird hawk-moth
    ['Бражник язикан зависає біля квітки, гуде й пʼє нектар хоботком 25–28 мм. Здалеку він схожий на колібрі, хоча це метелик: класична конвергенція.', 'The hummingbird hawk-moth hovers at a flower, hums, and drinks nectar through a 25–28 mm proboscis. From a distance it looks like a hummingbird, yet it is a moth: textbook convergence.'],
  ],
  hummingbird: [
    // Smithsonian; popular sources
    ['Серце колібрі б’ється понад 1000 разів на хвилину, а вночі птах може впадати в заціпеніння (торпор), щоб заощадити енергію.', 'A hummingbird\'s heart beats over 1000 times a minute, and at night the bird can drop into torpor to save energy.'],
  ],
  bat: [
    // NPS
    ['Крило кажана — це, по суті, долоня з дуже довгими пальцями, обтягнута шкірястою перетинкою. Кажани — єдині ссавці, що літають по-справжньому.', 'A bat\'s wing is essentially a hand with very long fingers covered by a leathery membrane. Bats are the only mammals capable of true flight.'],
    // LiveScience (Merkel cells in wing hairs)
    ['На крилі кажана є крихітні волоски з рецепторами дотику (клітини Меркеля). Вони відчувають потік повітря: без них кажани гірше гальмують і широкіше повертають.', 'Bat wings carry tiny hairs with touch receptors (Merkel cells). They sense the airflow: without them bats brake worse and turn wider.'],
    // Hipposideros armiger measurements (see motion model)
    ['Кажан Hipposideros armiger розвертається майже на місці: радіус повороту ≈ 0,1 розмаху крил, а швидкість падає з 2 до ≈0,5 м/с.', 'Hipposideros armiger turns almost on the spot: a radius of about 0.1 wingspans while the speed drops from 2 to about 0.5 m/s.'],
  ],
  butterfly: [
    // Srygley & Thomas 2002, Nature
    ['Довго здавалося, що метелики з їхніми великими крилами літають «як усі». Досліди 2002 року з адміралом (Vanessa atalanta) показали кілька нестаціонарних механізмів підйомної сили одразу.', 'For a long time butterflies with their big wings were thought to fly "like everyone else". Experiments in 2002 with the red admiral (Vanessa atalanta) revealed several unsteady lift mechanisms at once.'],
    // Weis-Fogh 1973, Encarsia formosa
    ['Прийом «ляпас і розмах» (clap-and-fling) відкрили не на метелику, а на крихітній оссі Encarsia formosa: Торкіл Вайс-Фо описав його в 1973 році.', 'The "clap-and-fling" trick was discovered not in a butterfly but in the tiny wasp Encarsia formosa: Torkel Weis-Fogh described it in 1973.'],
  ],
  pterosaur: [
    // Wikipedia: Quetzalcoatlus
    ['Квецалькоатль названо на честь ацтекського пернатого змія Кецалькоатля, а вид northropi — на честь Джека Нортропа, чиї літаки без хвоста нагадують птерозавра.', 'Quetzalcoatlus is named after the Aztec feathered serpent god Quetzalcoatl, and the species northropi after Jack Northrop, whose tailless aircraft resemble the animal.'],
    ['За новими оцінками розмах крил Quetzalcoatlus був 10–11 м (старі оцінки сягали 15 м). Чи був він сильним літуном, чи літав лише зрідка, вчені досі сперечаються.', 'Recent estimates put the wingspan of Quetzalcoatlus at 10–11 m (older ones reached 15 m). Whether it was a powerful flier or flew only occasionally is still debated.'],
  ],
  strepsiptera: [
    // CSIRO
    ['У самця віялокрильця передні крила стали булавками-жужжальцями, як у мух, а літає він на великих задніх. Самки безкрилі й усе життя живуть усередині господаря.', 'A male strepsipteran has forewings reduced to haltere-like knobs, as in flies, and flies on the large hind wings. Females are wingless and live inside their host.'],
  ],
  ptiliidae: [
    // Science News
    ['Два таких жуки впритул мають товщину банківської картки: кожен близько 0,4 мм. Крила в нього не пластинки, а пір’їнки з щетинками.', 'Two of these beetles end to end are about as thick as a bank card: each is roughly 0.4 mm. Their wings are not plates but bristled feathers.'],
  ],
};

export const getFacts = (id: string): string[] => (FACTS[id] ?? []).map(([uk, en]) => (getLang() === 'en' ? en : uk));
