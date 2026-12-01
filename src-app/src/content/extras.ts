import type { TopicId } from '../lib/state.ts';

export type HoldPoint = {
  id: string;
  title: string;
  detail: string;
};

/** Reminders drawn from the crash course. The project ITP is the list that counts. */
export const HOLD_POINTS: HoldPoint[] = [
  {
    id: 'hp-plans',
    title: 'Plans in hand before you start',
    detail: 'No dewatering, ASS excavation or traffic set-up without the plans and approvals on site.',
  },
  {
    id: 'hp3',
    title: 'Hold Point 3 — construction procedure',
    detail: 'On TMR drainage, the procedure goes in 14 days prior, including load-class certification, and work does not start until it is approved.',
  },
  {
    id: 'hp-foundation',
    title: 'Culvert foundation',
    detail: 'TMR requires an experienced RPEQ geotechnical engineer to certify culvert foundations. Soft spots are replaced, not covered.',
  },
  {
    id: 'hp5',
    title: 'Hold Point 5 — survey before backfill',
    detail: 'TMR will not let you backfill a culvert until the as-constructed survey is done.',
  },
  {
    id: 'hp4',
    title: 'Hold Point 4 — CCTV',
    detail: 'TMR wants CCTV when the pipe is laid and again after compaction, assessed to WSA 05 Appendix J. Live traffic stays off until the report is accepted. The pre-backfill camera can be waived if visual inspection is adequate.',
  },
  {
    id: 'hp8',
    title: 'Hold Point 8 — frames and grates',
    detail: 'Frames and grates wait until survey is accepted.',
  },
  {
    id: 'hp-water',
    title: 'Water quality before any release',
    detail: 'Test pH, turbidity and any other limit in the dewatering plan. A fail means stop, retreat, retest and record.',
  },
  {
    id: 'hp-ass',
    title: 'ASS verification before reuse',
    detail: 'Laboratory Net Acidity less than zero and pHKCl greater than 6.5. Do not backfill untreated ASS or use it as preload or topsoil.',
  },
  {
    id: 'hp-traffic',
    title: 'Approved TGS before anyone sets out signs',
    detail: 'A change on the ground is a variation for the Traffic Management Designer, not a foreman’s sketch.',
  },
];

export type ToolboxTalk = {
  id: string;
  topic: TopicId;
  title: string;
  minutes: string;
  points: string[];
  stop: string;
};

export const TOOLBOX_TALKS: ToolboxTalk[] = [
  {
    id: 'tb-dirty-water',
    topic: 'dewatering',
    title: 'Do not pump dirty water',
    minutes: '5 min',
    points: [
      'The only outlet is the one in the dewatering plan.',
      'Water goes through the settlement tank. Take it from the quiet end.',
      'Test pH and turbidity before every release. Know today’s numbers, not last job’s.',
    ],
    stop: 'Stop the discharge if a reading fails, and stop the pumps if a trench wall moves or a boil appears.',
  },
  {
    id: 'tb-neighbour',
    topic: 'dewatering',
    title: 'Dewatering and the neighbour’s slab',
    minutes: '5 min',
    points: [
      'Dropping the watertable under soft or reclaimed ground can settle slabs and services outside the fence.',
      'Walk the boundary. Look for new cracks.',
      'Settlement is an RPEQ call. Noticing it is ours.',
    ],
    stop: 'Shut the pumps down and call the engineer if a neighbour reports damage or you see movement.',
  },
  {
    id: 'tb-lime',
    topic: 'ass',
    title: 'Lime rate is not a pH kit',
    minutes: '5 min',
    points: [
      'Field pH only tells you something is there. Grey, wet, rotten-egg soil, or yellow mottles, means stop and check the plan.',
      'The rate is laboratory Net Acidity, safety factor at least 1.5, then the bag’s neutralising value.',
      'Keep batches separate so a failed verification can be retreated.',
    ],
    stop: 'Do not backfill untreated ASS, and do not stockpile sandy ASS over a weekend.',
  },
  {
    id: 'tb-guard',
    topic: 'ass',
    title: 'Guard layer, bund and sump',
    minutes: '5 min',
    points: [
      'The guard layer is aglime under the pad, not the treatment mixed through the soil.',
      'Usual minimum is 5 kg/m² for each 300 mm of ASS, or 10 kg if net acidity is over 1.0 %S.',
      'Bund the pad and keep a leachate sump. Treat that water too.',
    ],
    stop: 'Stop if the pad is missing a bund, a guard layer or a way to hold leachate.',
  },
  {
    id: 'tb-socket',
    topic: 'pipes',
    title: 'Sockets off the floor',
    minutes: '5 min',
    points: [
      'The barrel sits on the bedding for its full length.',
      'On TMR work, at least 50 mm of bedding under every socket. A socket on the floor cracks under a roller.',
      'Lay from the downstream end, sockets upstream, joints clean and dry.',
    ],
    stop: 'Do not backfill until survey has released the hold point.',
  },
  {
    id: 'tb-haunch',
    topic: 'pipes',
    title: 'Haunch both sides',
    minutes: '5 min',
    points: [
      'The haunch is what holds the pipe. Voids under it crack the pipe later.',
      'Compact both sides together. TMR allows 150 mm difference, no more.',
      'Keep large stone off the pipe. Earth within 300 mm on TMR overlay zones.',
    ],
    stop: 'Stop if the pipe is the wrong class, the wrong way up, or the joint was made under water.',
  },
  {
    id: 'tb-hold',
    topic: 'qa',
    title: 'Hold points are a hard stop',
    minutes: '5 min',
    points: [
      'A hold point means the work stops until it is released.',
      'A witness point means you gave notice. Work can usually go ahead if they do not come.',
      'A new material, plant or method is a new lot. Do not mix them.',
    ],
    stop: 'Do not work through a hold point to keep the crew moving.',
  },
  {
    id: 'tb-cctv',
    topic: 'qa',
    title: 'CCTV will find the belly',
    minutes: '5 min',
    points: [
      'Clean the line. Chainage has to be on the report.',
      'New TMR pipe is judged to WSA 05 Appendix J. Cracks over 0.5 mm are not acceptable.',
      'Condition grades used on old sewers are not the test for a new line.',
    ],
    stop: 'No live traffic on the culvert until the report is accepted.',
  },
  {
    id: 'tb-tgs',
    topic: 'traffic',
    title: 'Today’s drawing, not yesterday’s',
    minutes: '5 min',
    points: [
      'The TMP is the project plan. The TGS is today’s set-out.',
      'Implementers put the signs out. Controllers direct traffic. Designers draw it. Check the cards.',
      'A cone moved to “make it work” is a variation.',
    ],
    stop: 'If the scheme is unsafe or does not match the work, stop and get it redesigned.',
  },
  {
    id: 'tb-pad',
    topic: 'traffic',
    title: 'People and plant on the pad',
    minutes: '5 min',
    points: [
      'Most of a warehouse pad is not a public road, and people still get hit.',
      'Walkways and loading zones are marked and used.',
      'No one walks behind a reversing machine. Spotters where the SWMS says so.',
    ],
    stop: 'Stop the machine if someone is in the travel path.',
  },
];

export function talkById(id: string): ToolboxTalk | undefined {
  return TOOLBOX_TALKS.find((talk) => talk.id === id);
}
