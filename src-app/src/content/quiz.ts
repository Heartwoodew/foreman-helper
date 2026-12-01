import type { TopicId } from '../lib/state.ts';
import { TOPICS } from './guide.ts';

export type FlashCard = {
  id: string;
  topic: TopicId;
  prompt: string;
  answer: string;
};

export type ChoiceCard = {
  id: string;
  topic: TopicId;
  prompt: string;
  choices: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  explain: string;
};

export const FLASH_CARDS: FlashCard[] = TOPICS.flatMap((topic) =>
  topic.sections
    .flatMap((section) => section.blocks)
    .filter((block) => block.kind === 'qa')
    .flatMap((block) =>
      block.kind === 'qa'
        ? block.items.map((item, index) => ({
            id: `${topic.id}-flash-${index}`,
            topic: topic.id,
            prompt: item.title,
            answer: item.detail,
          }))
        : [],
    ),
);

export const CHOICE_CARDS: ChoiceCard[] = [
  {
    id: 'dw-turbidity',
    topic: 'dewatering',
    prompt: 'Turbidity on a Gold Coast dewatering job reads over the limit. What do you do?',
    choices: [
      'Keep pumping and note it in Friday’s diary',
      'Stop the discharge, retreat the water, retest, and write down what you did',
      'Dilute it in the creek so the average complies',
      'Switch the outlet to the nearest stormwater pit',
    ],
    answer: 1,
    explain: 'Stop the discharge. Give the tank more time or add the treatment named in the plan. Release only when it complies, and record it.',
  },
  {
    id: 'dw-sump',
    topic: 'dewatering',
    prompt: 'What is the difference between a sump and wellpoints?',
    choices: [
      'A sump is an open hole you pump. Wellpoints are shallow wells on a header, used to lower the watertable in sand.',
      'A sump is for sand and wellpoints are for rock.',
      'They are the same method with two names.',
      'Wellpoints discharge straight to the creek. A sump needs a tank.',
    ],
    answer: 0,
    explain: 'A sump collects water in the excavation. Spears or wellpoints lower the watertable before you dig. The plan names the method.',
  },
  {
    id: 'dw-suction',
    topic: 'dewatering',
    prompt: 'In an acid sulfate trench, how deep can suction go below the invert?',
    choices: ['No limit if the pump can handle it', 'Not more than 1 m', 'Not more than 3 m', 'Only to the watertable, whatever the depth'],
    answer: 1,
    explain: 'The Soil Management Guidelines say suction should not exceed 1 m below the trench invert, and the open trench should be kept short.',
  },
  {
    id: 'dw-gc',
    topic: 'dewatering',
    prompt: 'Which figures are the Gold Coast on-site dewatering release limits in their guidelines?',
    choices: [
      'Turbidity less than 50 NTU and pH 6 to 9',
      'Turbidity less than 20 NTU and pH 6.5–8.5',
      'Turbidity less than 5 NTU and pH 7 exactly',
      'No numbers. Any clear water can go',
    ],
    answer: 1,
    explain: 'Gold Coast guidelines quote turbidity less than 20 NTU and pH 6.5–8.5, plus litter and dissolved oxygen. Do not use those numbers on a Logan, Brisbane or TMR job.',
  },
  {
    id: 'dw-settle',
    topic: 'dewatering',
    prompt: 'A neighbour’s slab might be settling because of your dewatering. Who assesses that?',
    choices: [
      'You, with a tape measure, then keep pumping',
      'The leading hand',
      'An RPEQ. You notice the change and stop if it appears.',
      'The traffic controller',
    ],
    answer: 2,
    explain: 'Settlement assessment is an RPEQ matter. Your job is to watch for cracks and stop.',
  },
  {
    id: 'ass-ph',
    topic: 'ass',
    prompt: 'Can you set the lime rate from a field pH test?',
    choices: [
      'Yes, if pHFOX is under 3',
      'Yes, for sand only',
      'No. Field pH only flags presence. The rate comes from laboratory Net Acidity.',
      'Yes, using 5 kg/m² for every pH unit',
    ],
    answer: 2,
    explain: 'Lime rates come from laboratory Net Acidity, with a safety factor of at least 1.5, and from the management plan.',
  },
  {
    id: 'ass-pass',
    topic: 'ass',
    prompt: 'What is the difference between PASS and actual ASS?',
    choices: [
      'PASS has already oxidised. Actual ASS is still grey and wet.',
      'PASS still contains unoxidised sulfides. Actual ASS has oxidised and is acidic, often with yellow mottles.',
      'PASS is only found below 20 m AHD.',
      'There is no difference on site.',
    ],
    answer: 1,
    explain: 'PASS can look harmless and become actual ASS once it is exposed to air. Both have to be managed if you disturb them.',
  },
  {
    id: 'ass-factor',
    topic: 'ass',
    prompt: 'What safety factor do the Soil Management Guidelines apply to net acidity before the lime is adjusted?',
    choices: ['1.0', '1.1', 'At least 1.5', '3.0'],
    answer: 2,
    explain: 'At least 1.5, applied after Net Acidity is calculated, then adjusted for neutralising value and bulk density.',
  },
  {
    id: 'ass-verify',
    topic: 'ass',
    prompt: 'What counts as a verification pass for treated ASS?',
    choices: [
      'Field pH over 6',
      'The spoil looks brown',
      'Verification Net Acidity less than zero and pHKCl greater than 6.5',
      'It has been mixed once',
    ],
    answer: 2,
    explain: 'pH alone is not enough. Failed material is retreated and retested. Treated ASS is not used as topsoil.',
  },
  {
    id: 'ass-guard',
    topic: 'ass',
    prompt: 'What is the usual minimum guard layer?',
    choices: [
      '5 kg of fine aglime per m² for each 300 mm of ASS, or 10 kg if net acidity is over 1.0 %S',
      '1 kg/m² regardless of thickness',
      'The same rate as the treatment lime, spread on top',
      'Hydrated lime at 50 kg/m²',
    ],
    answer: 0,
    explain: 'The guard layer intercepts leachate under the pad or stockpile. It is not the soil treatment itself.',
  },
  {
    id: 'ass-action',
    topic: 'ass',
    prompt: 'For more than 1000 t, what is the action criterion?',
    choices: [
      'The average of the boreholes, any texture',
      '18 mol H+/t or 0.03 %S, any texture, using the highest result. Tonnes are wet weight.',
      '0.10 %S for every texture',
      'Field pH under 6.5',
    ],
    answer: 1,
    explain: 'Use the highest laboratory result, not the average. Smaller volumes use texture-based criteria.',
  },
  {
    id: 'ass-ahd',
    topic: 'ass',
    prompt: 'Which disturbance is an ASS investigation trigger in the state guidance rule of thumb?',
    choices: [
      'Any garden bed',
      'Excavation of 100 m³ or more below 5 m AHD',
      'Fill of 10 m³ on a ridge',
      'Only dredging in a river',
    ],
    answer: 1,
    explain: 'Below 5 m AHD, 100 m³ of excavation or 500 m³ of fill at least 0.5 m deep. Between 5 m and 20 m AHD, 100 m³ excavated at or below 5 m AHD. Investigate. Do not assume it is clean.',
  },
  {
    id: 'pipe-tol',
    topic: 'pipes',
    prompt: 'On a TMR job, what invert tolerance do you work to?',
    choices: [
      'Within 10 mm, and always a positive slope',
      'Within 150 mm vertically',
      'Level is acceptable if the CCTV is clean',
      'Within 1% of the pipe diameter, negative grade allowed',
    ],
    answer: 0,
    explain: 'MRTS03: invert within 10 mm, grade departure not more than 1% absolute, always a positive slope. Council jobs use the council spec.',
  },
  {
    id: 'pipe-down',
    topic: 'pipes',
    prompt: 'Why start laying at the downstream end?',
    choices: [
      'So the sockets face downstream',
      'So each pipe is pushed spigot-into-socket, with the flow, and the invert is easier to keep true',
      'Because the crane can only work that way',
      'TMR bans laying from the outlet',
    ],
    answer: 1,
    explain: 'Start at the outlet, sockets facing upstream. You are not making a joint against the grade.',
  },
  {
    id: 'pipe-rcp',
    topic: 'pipes',
    prompt: 'What is the difference between RCP and FRC?',
    choices: [
      'RCP is plastic. FRC is steel.',
      'RCP is steel-reinforced concrete pipe to AS 4058. FRC is fibre-reinforced pipe to AS 4139.',
      'FRC does not need bedding.',
      'They use different installation standards.',
    ],
    answer: 1,
    explain: 'Both are installed to AS/NZS 3725. Do not swap class or joint type without approval.',
  },
  {
    id: 'pipe-socket',
    topic: 'pipes',
    prompt: 'How should a socket sit in the trench on TMR work?',
    choices: [
      'Hard on the trench floor so it cannot move',
      'On at least 50 mm of bedding, never bearing on the floor',
      'Above the bedding, hanging on the joint',
      'Packed with clay',
    ],
    answer: 1,
    explain: 'The barrel stays in contact for its full length. A socket on the floor cracks under load.',
  },
  {
    id: 'pipe-hs3',
    topic: 'pipes',
    prompt: 'What does TMR call the standard compacted pipe installation on MRTS04 and SD1359?',
    choices: ['H1', 'HS3', 'Type B sand', 'A witness point'],
    answer: 1,
    explain: 'Technical Note 187 describes that installation as HS3 under AS/NZS 3725: compacted haunch and side support. Check Table 5 and the drawings.',
  },
  {
    id: 'pipe-cctv',
    topic: 'pipes',
    prompt: 'On new TMR pipe, which crack is not acceptable under WSA 05 Table J.5?',
    choices: ['Any mark in the gel coat', 'A crack over 0.5 mm', 'A crack over 5 mm only', 'Cracks are accepted if the grade is right'],
    answer: 1,
    explain: 'Cracks over 0.5 mm are not acceptable. Operators need NWPNET016 and supervisors NWPNET017.',
  },
  {
    id: 'pipe-sides',
    topic: 'pipes',
    prompt: 'TMR limits the level difference of backfill on opposite sides of a pipe to:',
    choices: ['150 mm', '500 mm', 'One pipe diameter', 'There is no limit'],
    answer: 0,
    explain: 'Haunch and side zones are compacted evenly. TMR limits the difference to 150 mm.',
  },
  {
    id: 'qa-hold',
    topic: 'qa',
    prompt: 'What is the difference between a hold point and a witness point?',
    choices: [
      'A hold point is a hard stop until it is released. A witness point is a notice, and work can usually proceed if the inspector does not attend.',
      'They are the same.',
      'A witness point always stops the job. A hold point does not.',
      'Hold points apply only to concrete.',
    ],
    answer: 0,
    explain: 'CCTV acceptance and as-constructed survey before backfill are hold points on TMR pipe work. Do not skip one to keep the crew moving.',
  },
  {
    id: 'qa-lot',
    topic: 'qa',
    prompt: 'When does a new compaction lot start?',
    choices: [
      'Only at the start of the month',
      'When material, moisture, plant or method changes',
      'Every time the roller stops for smoko',
      'Lots are optional on culvert backfill',
    ],
    answer: 1,
    explain: 'A lot is one material, method and layer. Mixing two methods makes the test meaningless. MRTS03 says this for culvert backfill.',
  },
  {
    id: 'qa-hilf',
    topic: 'qa',
    prompt: 'Why use the Hilf method?',
    choices: [
      'It replaces CCTV',
      'It gives a density ratio the same day, without waiting on an oven-dry maximum dry density',
      'It measures invert level',
      'It is only for sand density index',
    ],
    answer: 1,
    explain: 'AS 1289.5.7.1 is a rapid compaction-control test so you know whether the layer can be covered.',
  },
  {
    id: 'qa-ratio',
    topic: 'qa',
    prompt: 'What is a density ratio to AS 1289.5.4.1?',
    choices: [
      'Field wet density divided by moisture',
      'Field dry density divided by maximum dry density, as a percentage',
      'MDD divided by field density',
      'The number of passes of the roller',
    ],
    answer: 1,
    explain: 'Dry densities, same units. On TMR work the lot is still judged on the Q020 characteristic value, not one test.',
  },
  {
    id: 'qa-q020',
    topic: 'qa',
    prompt: 'How does TMR judge whether a lot passes compaction?',
    choices: [
      'If any one test passes',
      'On the average of the easy spots',
      'On the characteristic value to test method Q020',
      'If the surface looks tight',
    ],
    answer: 2,
    explain: 'Do not average a failure away, and do not rely on a single lucky test.',
  },
  {
    id: 'qa-cctv',
    topic: 'qa',
    prompt: 'How are new TMR pipes assessed on CCTV?',
    choices: [
      'To WSA 05 Appendix J, not the condition grades used on old assets',
      'To the old-sewer structural grade only',
      'By the operator’s opinion, with no code',
      'CCTV is only for sewers',
    ],
    answer: 0,
    explain: 'Look for ponding, cracks, joint displacement, debris and damaged junctions, and check the operator is qualified.',
  },
  {
    id: 'tr-tmp',
    topic: 'traffic',
    prompt: 'What is the difference between a TMP and a TGS?',
    choices: [
      'The TMP is the project plan. A TGS is the set-out drawing for a stage or shift.',
      'The TGS is written once. The TMP changes every hour.',
      'Only the TGS needs approval.',
      'They are both drawn by the foreman each morning.',
    ],
    answer: 0,
    explain: 'You work to the approved TGS that matches today’s activity.',
  },
  {
    id: 'tr-change',
    topic: 'traffic',
    prompt: 'The taper does not suit the work. Can you change the TGS on the spot?',
    choices: [
      'Yes, if you take a photo',
      'Yes, a foreman can redesign a taper',
      'No. Stop if it is unsafe and get the designer to change it.',
      'Yes, after smoko',
    ],
    answer: 2,
    explain: 'A change is a variation for the Traffic Management Designer and often the road or port manager.',
  },
  {
    id: 'tr-roles',
    topic: 'traffic',
    prompt: 'Who installs and removes the signs and devices?',
    choices: ['The Traffic Management Designer', 'The Traffic Management Implementer', 'Any labourer with a White Card', 'The superintendent'],
    answer: 1,
    explain: 'The designer draws it. The implementer puts it out and takes it down. The controller directs traffic. Each ticket is different.',
  },
  {
    id: 'tr-renew',
    topic: 'traffic',
    prompt: 'How often are TMI and traffic controller accreditations renewed?',
    choices: ['Every year', 'Every 3 years', 'Every 10 years', 'They do not expire'],
    answer: 1,
    explain: 'Both are renewed every 3 years. Check the cards are current before start-up.',
  },
  {
    id: 'tr-port',
    topic: 'traffic',
    prompt: 'What is required in a Port of Brisbane maritime security zone?',
    choices: [
      'A White Card is enough',
      'An MSIC held and displayed, plus the port inductions',
      'Only a council TMP',
      'Photos of the terminal for the diary',
    ],
    answer: 1,
    explain: 'An MSIC is required even for a single visit. Do not photograph restricted terminals without the operator’s permission. Keep work physically separate from live operations.',
  },
];

export function topicLabel(id: string): string {
  return TOPICS.find((topic) => topic.id === id)?.label ?? id;
}
