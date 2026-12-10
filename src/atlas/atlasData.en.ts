/** English texts for the atlas; ids match atlasData.ts. Ukrainian stays the source language. */
export interface SpecimenEn {
  name: string;
  taxonomy: string;
  hzRange: string;
  wingCount: string;
  summary: string;
  modes?: Record<string, string>;
}

export interface TechniqueEn {
  tabLabel: string;
  title: string;
  group: string;
  stroke: string;
  wing: string;
  stabilization: string;
  note: string;
  phases: { downstroke: string; reversal: string; upstroke: string };
  specimens: Record<string, SpecimenEn>;
}

const HOVER_FWD = { default: 'Hovering', alt: 'Forward flight' };

export const TECHNIQUES_EN: Record<string, TechniqueEn> = {
  birds: {
    tabLabel: 'Birds',
    title: 'Avian flapping flight',
    group: 'Aves · typical flapping species',
    stroke:
      'Downstroke: the spread wing gives lift and thrust; upstroke: the wing half-folds at the elbow and wrist. In the sparrow the upstroke is almost unloaded, in the pigeon at cruise it partly carries weight, and at low speed the hand rotates.',
    wing: 'Skeleton and feathers: fused hand, main flight muscles on the sternum. Elbow, wrist and feather spreading change the wing area and shape.',
    stabilization: 'Fan tail (pitch, roll) and different amplitude and folding of the left and right wing.',
    note: 'The feathered wing arose only in theropods and birds. Soaring is a separate regime and is not shown here.',
    phases: {
      downstroke: 'Downstroke: the open profile produces lift and thrust',
      reversal: 'Bottom reversal: the profile turns before folding',
      upstroke: 'Upstroke: joints flex and the feathers part like blinds',
    },
    specimens: {
      passer: {
        name: 'House sparrow (rounded wing)',
        taxonomy: 'Class: Aves · Order: Passeriformes · Family: Passeridae · Genus: Passer',
        hzRange: '15–22 Hz',
        wingCount: '2 wings (skeleton + feathers)',
        summary: 'On the upstroke the wing flexes at the joints and the flight feathers rotate like blinds, letting air through.',
        modes: { default: 'Cruising', alt: 'Slow' },
      },
      columba: {
        name: 'Rock pigeon (pointed wing)',
        taxonomy: 'Class: Aves · Order: Columbiformes · Family: Columbidae · Genus: Columba',
        hzRange: '7–10 Hz',
        wingCount: '2 wings (pointed)',
        summary: 'At cruise the wing folds only a little on the upstroke; at low speed the hand supinates and the tip traces a backward-upward reversal.',
        modes: { default: 'Cruising', alt: 'Slow (tip reversal)' },
      },
    },
  },
  hummingbird: {
    tabLabel: 'Hummingbird',
    title: 'Hummingbird hovering: the wing that flips',
    group: 'Aves · Trochilidae',
    stroke:
      'Nearly horizontal stroke plane: the wing flips and produces lift on both half-strokes (~75% forward, ~25% back). The leading-edge vortex is visible but weaker than in insects.',
    wing: 'Feathered wing with short upper arm and forearm and a long hand that hardly folds. The profile bends and twists under load.',
    stabilization: 'Tail and asymmetry of wing amplitude and angle of attack.',
    note: 'Among birds this is a separate way of flying; in hovering mechanics it is closer to the hawkmoth than to the pigeon.',
    phases: {
      downstroke: 'Forward stroke: ~75% of lift in hummingbird hovering',
      reversal: 'Supination / reversal: the wing flips about its axis + vortices',
      upstroke: 'Back stroke: ~25% of vertical weight support',
    },
    specimens: {
      hummingbird: {
        name: 'Hummingbird',
        taxonomy: 'Class: Aves · Order: Apodiformes · Family: Trochilidae · Example genera: Mellisuga, Ensifera, Patagona',
        hzRange: '50–80 Hz (small species); ~10–15 Hz (Patagona)',
        wingCount: '2 wings (rigid axis)',
        summary:
          'Hovers by flipping the wing on the upstroke; the hand hardly folds, but the profile bends and twists. ~75% of weight support comes from the forward stroke, ~25% from the back stroke.',
        modes: HOVER_FWD,
      },
    },
  },
  bat: {
    tabLabel: 'Bat',
    title: 'Membrane on the fingers: a controlled wing shape',
    group: 'Mammalia · Chiroptera',
    stroke:
      'On the downstroke the wing goes far forward as a spread dome; on the upstroke it is pulled strongly toward the body. At low speed the hand flips and carries weight on the upstroke too.',
    wing: 'Elastic membrane on fingers II–V, the upper arm, forearm and legs; more than 20 joints change camber and area.',
    stabilization:
      'The fingers change camber and folding of each wing separately; legs with the tail membrane act as a rudder. In a turn the inner wing flaps closer to the body, with larger amplitude and a faster downstroke (same frequency), while the outer wing stays open and gives thrust (measurements on Hipposideros, Cynopterus). Full folding of one wing is not confirmed in the studies read. The tail membrane helps control pitch; a braking role is not proven.',
    note: 'Not a variant of bird flight: a different lifting surface, different joints and different stroke dynamics. Bats can turn almost on the spot (a radius of about 0.1 of the wingspan has been measured).',
    phases: {
      downstroke: 'Downstroke: filled membrane profile (dome)',
      reversal: 'Edge reversal: change of angle of attack and vortex shedding',
      upstroke: 'Upstroke: profile flip or unloading of the hand',
    },
    specimens: {
      bat: {
        name: 'Bat (long-eared bat / myotis)',
        taxonomy: 'Class: Mammalia · Order: Chiroptera · Examples: Myotis, Plecotus (Vespertilionidae), Pteropus (Pteropodidae)',
        hzRange: '10–15 Hz',
        wingCount: '2 wings (patagium on 4 fingers)',
        summary:
          'Downstroke: a spread dome far forward; upstroke: the wing pulled to the body. In a turn the wings work asymmetrically: wing inertia banks the body.',
        modes: { default: 'Low speed', alt: 'High speed', turn: 'Banked turn', pivot: 'Instant turn' },
      },
    },
  },
  pterosaur: {
    tabLabel: 'Pterosaur†',
    title: 'Membrane on one finger (reconstruction)',
    group: 'Reptilia · Pterosauria †',
    stroke: 'Slow flapping flight of large forms with long soaring phases. The membrane is elastic: load inflates it on the downstroke, on the upstroke it slackens and sags, and the tip lags behind the base. Kinematics are reconstructed from the skeleton and models.',
    wing: 'A thin, elastic, pre-tensioned membrane on a hypertrophied 4th finger. The front part, supported by the pteroid (propatagium), is the main camber and lift device; the inner part is more elastic, while the outer part is stiffened by actinofibrils, so camber and twist there are small. Under load the bone bends upward and the tip twists leading edge down.',
    stabilization: 'Probably membrane tension, the pteroid and the position of the legs (the trailing edge attaches to the lower leg). No direct observations.',
    note: 'The membrane is not rigid like an aeroplane wing: its shape depends on the load. Everything about the motion is a reconstruction.',
    phases: {
      downstroke: 'Downstroke: filled membrane profile (dome)',
      reversal: 'Edge reversal: change of angle of attack and vortex shedding',
      upstroke: 'Upstroke: profile flip or unloading of the hand',
    },
    specimens: {
      pterosaur: {
        name: 'Pterosaur† (Pteranodon)',
        taxonomy: 'Class: Reptilia · Order: Pterosauria † · Example genera: Pteranodon, Quetzalcoatlus',
        hzRange: '1.2–2.5 Hz (large species)',
        wingCount: '2 wings (sail on the 4th finger)',
        summary: 'Elastic membrane on one hypertrophied 4th finger, reinforced with actinofibrils; its shape changes passively with load; quadrupedal launch from all 4 limbs.',
      },
    },
  },
  dragonfly: {
    tabLabel: 'Dragonfly',
    title: 'Four independent wings with a phase shift',
    group: 'Insecta · Odonata',
    stroke:
      'Inclined stroke plane; the fore and hind pairs have their own phase shift (slider): nearly in phase during bursts, shifted in cruising flight.',
    wing: 'Four membranous wings with direct muscles at the base of each.',
    stabilization:
      'The angle and amplitude of each wing are controlled separately; the head serves as an orientation reference, the long abdomen as a counterweight. In sharp turns the force difference between the left and right wings turns the body.',
    note: 'Four independent wings allow hovering, backward and sideways flight and very sharp turns. Hummingbirds and some flies and bees also fly sideways and backward; the left and right wings usually beat together but with different amplitude and angle.',
    phases: {
      downstroke: 'Power stroke: the fore (or both) pair generates thrust',
      reversal: 'Wing reversal at the extremes and wake interaction',
      upstroke: 'Return stroke with capture of the vortex trail',
    },
    specimens: {
      dragonfly: {
        name: 'Dragonfly (hawker / damselfly)',
        taxonomy: 'Class: Insecta · Order: Odonata · Suborder Anisoptera: Aeshna; suborder Zygoptera: Calopteryx, Lestes',
        hzRange: '25–45 Hz',
        wingCount: '4 independent wings',
        summary: 'The phase shift between the pairs changes smoothly: the hind pair leads by a quarter cycle or more, and in bursts they are almost in phase.',
        modes: { default: 'Forward flight', alt: 'Hovering', sideways: 'Sideways', turn: 'Sharp turn' },
      },
    },
  },
  locust: {
    tabLabel: 'Locust',
    title: 'Marathon flight: two working pairs of wings',
    group: 'Insecta · Orthoptera · Acrididae',
    stroke:
      'Low frequency (~20 Hz), nearly vertical stroke plane; the hind wings lead the fore wings. The hind wings give most of the lift and thrust, the fore wings about a quarter and fine control.',
    wing: 'Narrow leathery fore wings and broad hind wings: a rigid anterior field and a fan field that spreads on the downstroke and pleats on the upstroke. Wing deformation noticeably improves economy.',
    stabilization: 'The abdomen and hind legs deflect like a rudder; difference in work of the left and right wings.',
    note: 'Swarms cover hundreds of kilometres. The fore wings cover the hind ones only at rest and work actively in flight.',
    phases: {
      downstroke: 'Downstroke: both pairs spread, the fan field arched like a dome',
      reversal: 'Reversal: the hind wings pass it earlier than the fore wings',
      upstroke: 'Upstroke: the hind wings pleat and reduce their area',
    },
    specimens: {
      locust: {
        name: 'Desert locust',
        taxonomy: 'Class: Insecta · Order: Orthoptera · Family: Acrididae · Genera: Schistocerca, Locusta',
        hzRange: '17–23 Hz',
        wingCount: '2 narrow fore + 2 broad hind wings (all working)',
        summary:
          'The marathon runner among insects. Fore and hind wings beat together, the hind slightly ahead; the broad fan field of the hind wing gives most of the force, the fore wings about a quarter and steering.',
      },
    },
  },
  beetles: {
    tabLabel: 'Beetles',
    title: 'Elytra and folding hind wings',
    group: 'Insecta · Coleoptera',
    stroke: 'The hind wings give thrust and most of the lift; the elytra only oscillate slightly (in the cockchafer) or stay closed (in the rose chafer).',
    wing: 'The front pair is rigid elytra; the hind wings fold lengthwise and crosswise at rest.',
    stabilization: 'Asymmetry of the hind wings; extended legs and raised elytra help in turning and stabilization.',
    note: 'Open elytra add lift but increase drag; the rose chafer flies with them closed.',
    phases: {
      downstroke: 'Hind wings go down; the elytra give a small passive stroke (~1/5)',
      reversal: 'Membranous wings rotate near the end of the amplitude',
      upstroke: 'Hind wings return upward; in chafers the elytra stay closed',
    },
    specimens: {
      beetle: {
        name: 'Stag beetle / cockchafer',
        taxonomy: 'Class: Insecta · Order: Coleoptera · Example genera: Lucanus, Melolontha, Oryctes',
        hzRange: '35–60 Hz',
        wingCount: '2 elytra + 2 folding wings',
        summary: 'The elytra open sideways at a positive angle like curved glider wings (up to 40% of lift) + ~1/5 passive oscillations driven by the hind wings.',
      },
      cetonia: {
        name: 'Rose chafer (the exception)',
        taxonomy: 'Class: Insecta · Order: Coleoptera · Family: Scarabaeidae · Genus: Cetonia',
        hzRange: '80–110 Hz',
        wingCount: 'Elytra closed + 2 side wings',
        summary: 'A known exception among beetles: flies with the elytra closed, extending the hind wings through side notches.',
      },
    },
  },
  earwig: {
    tabLabel: 'Earwig',
    title: 'A folding fan under tiny elytra',
    group: 'Insecta · Dermaptera',
    stroke: 'Short, infrequent flights; only the hind pair works.',
    wing: 'A large fan that folds more than 10-fold thanks to fold lines with resilin and two stable states (open and folded).',
    stabilization: 'Little data; a stabilizing role of the cerci is not claimed here.',
    note: 'The folded fan is the resting state: on the ground, when walking and in a hideout. In flight it is open, so the folding mode is shown on the ground.',
    phases: {
      downstroke: 'Downstroke with the fan open',
      reversal: 'Fan reversal at the bottom and top',
      upstroke: 'Upstroke: the fan stays spread',
    },
    specimens: {
      earwig: {
        name: 'Common earwig',
        taxonomy: 'Class: Insecta · Order: Dermaptera · Family: Forficulidae · Genus: Forficula',
        hzRange: '~30–40 Hz',
        wingCount: '2 tiny tegmina + folding fan (up to ~15× by area)',
        summary: 'Folds a large hind fan more than 10-fold (to about 1/15 of its area) under miniature tegmina: the wing has two stable states, and resilin joints fold it without muscles.',
        modes: { default: 'Flight with the fan open', alt: 'Folding on the ground (origami)' },
      },
    },
  },
  bee: {
    tabLabel: 'Bee',
    title: 'Coupled wings at high frequency',
    group: 'Insecta · Hymenoptera',
    stroke: 'Very frequent strokes of comparatively small amplitude with a fast wing rotation at the end of each half-stroke.',
    wing: 'The fore and hind wings are coupled by hooks (hamuli) into one plane; indirect asynchronous muscles.',
    stabilization: 'Abdomen position; in turbulent flow bees lower the hind legs; stroke asymmetry.',
    note: 'High load-carrying capacity relative to body mass.',
    phases: {
      downstroke: 'Forward stroke of the coupled plane with a leading-edge vortex',
      reversal: 'Fast change of angle of attack at the end of the half-stroke',
      upstroke: 'Back stroke in a horizontal-diagonal figure-eight',
    },
    specimens: {
      bee: {
        name: 'Honey bee and bumblebee',
        taxonomy: 'Class: Insecta · Order: Hymenoptera · Example genera: Apis, Bombus, Vespa',
        hzRange: '180–250 Hz',
        wingCount: '4 wings coupled into 2 planes',
        summary: 'A row of micro-hooks (hamuli) joins the fore and hind wings into a rigid plane; high load-carrying capacity.',
        modes: HOVER_FWD,
      },
    },
  },
  diptera: {
    tabLabel: 'Flies and mosquitoes',
    title: 'One pair of wings and halteres',
    group: 'Insecta · Diptera',
    stroke: 'Frequent strokes with a sharp wing flip; in mosquitoes the amplitude is small and wing rotation gives much of the force.',
    wing: 'The fore wings work; the hind wings are reduced to halteres. Asynchronous muscles.',
    stabilization: 'Halteres are rotation sensors: they vibrate in two planes at an angle to each other and so cover all three axes.',
    note: 'Halteres derive from the HIND wings.',
    phases: {
      downstroke: 'Forward half-stroke of the active pair (halteres vibrate in antiphase)',
      reversal: 'Sharp wing rotation + vortex generation at the turning point',
      upstroke: 'Back half-stroke and course stabilization by the gyroscopes',
    },
    specimens: {
      fly: {
        name: 'Housefly',
        taxonomy: 'Class: Insecta · Order: Diptera · Examples: Musca, Drosophila',
        hzRange: '180–220 Hz',
        wingCount: '2 fore wings + 2 hind halteres',
        summary: 'Asynchronous fibrillar muscles; a high-amplitude figure-eight of the fore wings and hind halteres as gyroscopes.',
        modes: HOVER_FWD,
      },
      mosquito: {
        name: 'Mosquito',
        taxonomy: 'Class: Insecta · Order: Diptera · Family: Culicidae',
        hzRange: '~400–800 Hz (Aedes aegypti: females ≈ 510, males ≈ 710)',
        wingCount: '2 narrow wings + 2 halteres',
        summary: 'Small amplitude at ~400–800 Hz; the key force comes from wing rotation at the end of the half-strokes and trailing-edge vortices.',
        modes: HOVER_FWD,
      },
    },
  },
  strepsiptera: {
    tabLabel: 'Strepsiptera',
    title: 'Mirror scheme: halteres in front',
    group: 'Insecta · Strepsiptera',
    stroke: 'Frequent beats of the large hind pair; males live only a few hours.',
    wing: 'The large fan-shaped hind wings work; the fore wings are converted into club-shaped halteres.',
    stabilization: 'Front halteres as sensors; correction by the hind wings.',
    note: 'The halteres derive from the FRONT wings, independently of flies.',
    phases: {
      downstroke: 'Downstroke of the hind pair, down and forward (halteres in antiphase)',
      reversal: 'Wing flip at the extreme point',
      upstroke: 'Back half-stroke with the wing inverted',
    },
    specimens: {
      strepsiptera: {
        name: 'Strepsipteran (male)',
        taxonomy: 'Class: Insecta · Order: Strepsiptera (sister to the beetles, Coleoptera)',
        hzRange: '~130–180 Hz',
        wingCount: '2 front pseudo-halteres + 2 hind wings',
        summary: 'A complete mirror inversion of flies: the front wings became gyroscopes, and the huge hind pair does the flying.',
        modes: HOVER_FWD,
      },
    },
  },
  butterfly: {
    tabLabel: 'Butterfly',
    title: 'Broad wings, slow beats and the clap',
    group: 'Insecta · Lepidoptera · butterflies',
    stroke: 'Low frequency; the wings meet over the back and peel apart (clap-and-peel). Techniques change from beat to beat.',
    wing: 'Four broad scaled wings that overlap and move together.',
    stabilization: 'Body and abdomen swing in antiphase to the wings; stroke asymmetry.',
    note: 'The same order as the hawkmoth, but the mechanics are quite different.',
    phases: {
      downstroke: 'Broad power stroke down (thrust + lift)',
      reversal: 'Clap and peel (clap-and-peel) at the top',
      upstroke: 'Active or passive wing lift with wake capture',
    },
    specimens: {
      butterfly: {
        name: 'Butterfly (admiral / swallowtail)',
        taxonomy: 'Class: Insecta · Order: Lepidoptera · Example genera: Vanessa, Papilio, Aglais (excluding Sphingidae)',
        hzRange: '5–20 Hz',
        wingCount: '4 broad overlapping wings',
        summary: 'Aerodynamic tricks change from beat to beat: clap-and-peel, wake capture and two types of leading-edge vortices.',
      },
    },
  },
  hawkmoth: {
    tabLabel: 'Hawkmoth',
    title: 'Hawkmoth hovering at a flower',
    group: 'Insecta · Lepidoptera · Sphingidae',
    stroke: 'Nearly horizontal stroke plane with a wing flip; a stable leading-edge vortex.',
    wing: 'Two pairs coupled into one narrow plane; passive twisting and camber of a thin plate.',
    stabilization:
      'The antennae work as gyroscopic sensors; abdomen bending helps hold pitch. Hummingbird hawk-moths and clearwings also have a fan of scales at the tip of the abdomen, probably an extra rudder.',
    note: 'In hovering mechanics it resembles the hummingbird, although the wings arose independently. Only some genera have a fluffy tail; in most hawkmoths the abdomen is pointed.',
    phases: {
      downstroke: 'Forward half-stroke with a leading-edge vortex',
      reversal: 'Wing flip about its own axis',
      upstroke: 'Back half-stroke with the wing inverted',
    },
    specimens: {
      hawkmoth: {
        name: 'Hummingbird hawk-moth',
        taxonomy: 'Class: Insecta · Order: Lepidoptera · Family: Sphingidae · Example genera: Macroglossum, Deilephila, Manduca',
        hzRange: '25–85 Hz (clearly higher than in butterflies)',
        wingCount: '4 coupled wings (2 planes)',
        summary: 'Elastic wing twist (~15° toward the tip), bending and camber of the profile together with a stable leading-edge vortex.',
        modes: HOVER_FWD,
      },
    },
  },
  thrips: {
    tabLabel: 'Thrips',
    title: 'Bristled wings: clap and fling',
    group: 'Insecta · Thysanoptera',
    stroke: 'The wings meet at the top and fling apart (clap-and-fling), which eases separating the wings in air that is viscous for them.',
    wing: 'Four narrow rods with a fringe of bristles.',
    stabilization: 'Little data; separate organs are not shown on the model.',
    note: 'The bristles let some air through but reduce the effort of separating the wings.',
    phases: {
      downstroke: 'Downstroke after the wings fling apart',
      reversal: 'Clap and fling at the top',
      upstroke: 'Wings return upward to the clap',
    },
    specimens: {
      thrips: {
        name: 'Thrips',
        taxonomy: 'Class: Insecta · Order: Thysanoptera · Example genus: Thrips',
        hzRange: '180–260 Hz',
        wingCount: '4 bristled wings',
        summary: 'Bristled wings with a clap-and-fling mechanism that eases separating the wings at low Reynolds numbers.',
      },
    },
  },
  ptiliidae: {
    tabLabel: 'Featherwing',
    title: 'Rowing in air with two claps',
    group: 'Insecta · Coleoptera · Ptiliidae',
    stroke: 'The wings row flat down and turn edge-on upward, clapping behind the back and in front of the abdomen; drag provides much of the force.',
    wing: 'Bristled hind pair and movable elytra.',
    stabilization: 'The elytra swing through ~52° and damp body oscillations on every beat.',
    note: 'Under 0.4 mm long, yet its speed is comparable to that of beetles three times larger.',
    phases: {
      downstroke: 'Rowing / stroke at a high angle of attack (viscous medium)',
      reversal: 'Claps above and below the body (featherwing) or clap-and-fling (thrips)',
      upstroke: 'Return loop of the figure-eight or lift after the wings fling apart',
    },
    specimens: {
      ptiliidae: {
        name: 'Featherwing beetle (< 0.4 mm)',
        taxonomy: 'Class: Insecta · Order: Coleoptera · Family: Ptiliidae · Genus: Paratuposa',
        hzRange: '177 ± 16 Hz (Nature, 2022)',
        wingCount: '2 movable elytra + 2 bristled wings',
        summary:
          'The body is almost vertical; the wings clap behind the back and in front of the abdomen, row flat down and turn edge-on upward. The elytra swing through ~52° and damp body oscillations.',
      },
    },
  },
};
