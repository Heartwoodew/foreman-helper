import type { TopicId } from '../lib/state.ts';

export type Block =
  | { kind: 'text'; text: string }
  | { kind: 'steps'; steps: { title: string; detail: string }[] }
  | { kind: 'table'; columns: [string, string]; rows: [string, string][] }
  | { kind: 'list'; items: string[] }
  | { kind: 'qa'; items: { title: string; detail: string }[] };

export type GuideSection = { heading: string; caption?: string; blocks: Block[] };

export type GuideTopic = {
  id: TopicId;
  label: string;
  short: string;
  sections: GuideSection[];
};

export const STOP_CALLOUT =
  'You run the crew, not the design. Stop work and call the engineer, superintendent or ASS specialist if water quality fails, a trench wall moves, unexpected grey odorous soil or yellow mottles appear, an invert or CCTV result is out of tolerance, a hold point has not been released, or the approved traffic scheme no longer matches the work.';

export const YOU_WILL_NEED = [
  'Current drawings, the ITP, the hold-point register and the lot system',
  'The ASS management plan and dewatering plan, or written confirmation they do not apply',
  'The approved TMP and the Traffic Guidance Scheme for the day’s work',
  'The governing specification: TMR, Logan, Gold Coast, Brisbane, or a private certifier',
  'Standard Drawing 1359, or the council pipe-bedding drawing for the job',
  'A pH and turbidity meter if you are discharging water, plus surveyor and NATA lab contacts',
  'Current tickets for anyone directing or implementing traffic, and port induction or MSIC if the job is on the port',
];

export const FIRST_WEEK: { id: string; text: string }[] = [
  { id: 'docs', text: 'Drawings, ITP, hold-point register and lot system are on site' },
  { id: 'plans', text: 'ASS management plan and dewatering plan are on site, or it is confirmed in writing that they do not apply' },
  { id: 'discharge', text: 'Discharge point and water-quality limits are confirmed' },
  { id: 'tmp', text: 'Approved TMP and the week-one TGS are on site' },
  { id: 'spec', text: 'Governing specification and standard drawings are confirmed' },
  { id: 'contacts', text: 'Superintendent, surveyor and NATA lab contacts are saved' },
  { id: 'tickets', text: 'Tickets checked: White Card, and TMI, traffic controller, port induction or MSIC if needed' },
  { id: 'walk', text: 'Site walked for AHD levels, watertable, neighbours and services that could settle' },
  { id: 'diary', text: 'Daily diary and photo standard agreed' },
  { id: 'hold', text: 'No dewatering, ASS excavation or traffic set-up started without plans and approvals in hand' },
];

export const SOURCES: { title: string; site: string; href: string; note?: string }[] = [
  {
    title: 'Identifying acid sulfate soils',
    site: 'Queensland Government',
    href: 'https://www.qld.gov.au/environment/land/management/soil/acid-sulfate/identified',
  },
  {
    title: 'Soil Management Guidelines, Version 5.1',
    site: 'Queensland Government',
    note: 'May 2024',
    href: 'https://www.qld.gov.au/environment/land/management/soil/acid-sulfate/national-guidance',
  },
  {
    title: 'Dewatering management plan guidelines',
    site: 'City of Gold Coast',
    href: 'https://www.goldcoast.qld.gov.au/files/sharedassets/public/v/2/pdfs/brochures-amp-factsheets/dewatering-management-guidelines.pdf',
  },
  {
    title: 'MRTS03 and MRTS04 specifications',
    site: 'TMR',
    href: 'https://www.tmr.qld.gov.au/business-industry/technical-standards-publications/specifications/3-roadworks-drainage-culverts-and-geotechnical',
  },
  {
    title: 'Queensland Guide to Temporary Traffic Management',
    site: 'TMR',
    href: 'https://www.tmr.qld.gov.au/business-industry/Technical-standards-publications/Queensland-Guide-to-Temporary-Traffic-Management',
  },
  {
    title: 'Traffic management training: TMD, TMI and traffic controller',
    site: 'TMR',
    href: 'https://www.tmr.qld.gov.au/business-industry/Business-with-us/Traffic-Management/Traffic-management-training.aspx',
  },
  {
    title: 'Works and specifications',
    site: 'Logan City Council',
    href: 'https://www.logan.qld.gov.au/planning-and-building/planning-and-development/development-in-logan/works-and-specifications',
  },
  {
    title: 'Engineering standard drawings and specifications',
    site: 'City of Gold Coast',
    href: 'https://www.goldcoast.qld.gov.au/Planning-building/Planning-our-city/Engineering-standard-drawings-and-specifications',
  },
  {
    title: 'Reference specifications for engineering work',
    site: 'Brisbane City Council',
    href: 'https://www.brisbane.qld.gov.au/building-and-planning/supporting-documents-and-online-tools/planning-guidelines/reference-specifications-for-engineering-work',
  },
  {
    title: 'Inductions and permits',
    site: 'Port of Brisbane',
    href: 'https://www.portbris.com.au/inductions-and-permits',
  },
];

export const TOPICS: GuideTopic[] = [
  {
    id: 'dewatering',
    label: 'Dewatering',
    short: 'Pumps, settlement and discharge',
    sections: [
      {
        heading: 'What it is',
        blocks: [
          {
            kind: 'text',
            text: 'Dewatering is taking groundwater or ponded water out of an excavation so you can dig, lay pipe and compact on a firm, visible foundation. Done badly, it floods the trench, wrecks bedding, blows joints, oxidises acid sulfate soils, and can settle a neighbour’s slab or services. That risk is real on reclaimed Port of Brisbane ground and other low-lying SEQ sites.',
          },
        ],
      },
      {
        heading: 'On-site process',
        blocks: [
          {
            kind: 'steps',
            steps: [
              {
                title: 'Do not start without the plan',
                detail: 'The dewatering management plan and the discharge conditions must be on site. The approved discharge point is the only legal outlet.',
              },
              {
                title: 'Match the method to the ground',
                detail:
                  'Sumps and pumps suit shallow open excavations. Spear points or wellpoints suit sandy ground around a trench or pad. Deep wells are only used as designed. The plan names the method; you do not invent one.',
              },
              {
                title: 'Treat before you release',
                detail:
                  'Pump to a settlement tank, basin or other nominated treatment, never straight into a creek or stormwater pit. Take the clean water from the quiet end, and stop scour at the outlet.',
              },
              {
                title: 'Test before every release',
                detail:
                  'Check pH and turbidity, and any other limit in the plan, at the frequency the plan requires. If a reading fails, stop the discharge, retreat the water, and record what you did.',
              },
              {
                title: 'Watch the ground around you',
                detail:
                  'Lowering the watertable can settle adjacent pads, services and buildings. Walk neighbours and look for cracks, especially on soft or reclaimed ground. Settlement assessment is an RPEQ matter; your job is to notice change and stop if it appears.',
              },
              {
                title: 'Protect the trench',
                detail:
                  'A boil, piping or a moving wall means shut the pumps down and get the engineer. In ASS trenches, the Soil Management Guidelines say suction depth should not exceed 1 m below the trench invert, and open trench should be kept short.',
              },
            ],
          },
        ],
      },
      {
        heading: 'Key numbers and hold points',
        blocks: [
          {
            kind: 'table',
            columns: ['Item', 'Figure'],
            rows: [
              [
                'Gold Coast on-site release, their dewatering guidelines',
                'Turbidity less than 20 NTU; pH 6.5–8.5; no visible litter; dissolved oxygen 90th percentile greater than 80% saturation or 6 mg/L',
              ],
              ['Other councils and DA conditions', 'Use the project numbers. Do not assume Gold Coast limits apply on a Logan, Brisbane or TMR job.'],
              [
                'ASS trenches, Soil Management Guidelines',
                'Suction not more than 1 m below invert; stage the open trench, with 50 m given as an example; treat and backfill within 24–48 hours, or within 5 days if dewatering is required',
              ],
              [
                'Settlement and stability',
                'Gold Coast requires the plan to assess the drawdown cone’s effect on adjacent structures. Geotechnical certification is an RPEQ task.',
              ],
            ],
          },
        ],
      },
      {
        heading: 'Common stuff-ups',
        blocks: [
          {
            kind: 'list',
            items: [
              'Pumping dirty water to stormwater or a creek',
              'No settlement tank, or pumping from the dirty end of the tank',
              'Over-pumping, drying out acid sulfate soils or settling a neighbour',
              'Ignoring a boil or a moving trench wall',
              'Leaving pumps running unattended without a weekend plan',
            ],
          },
        ],
      },
      {
        heading: 'Records you own',
        blocks: [
          {
            kind: 'list',
            items: [
              'The dewatering plan and discharge conditions',
              'Daily pH, turbidity, flow and discharge-point records',
              'Pump hours, breakdowns and fuel',
              'Settlement or crack observations if monitoring is required',
              'Photos of treatment and the outlet, plus any complaints',
            ],
          },
        ],
      },
      {
        heading: 'Likely questions',
        blocks: [
          {
            kind: 'qa',
            items: [
              {
                title: 'What is the difference between a sump and wellpoints?',
                detail:
                  'A sump is an open hole in the excavation, pumped as water collects. Wellpoints or spears are a ring of shallow wells connected to a header and a vacuum pump, used to lower the watertable in sand before you dig.',
              },
              {
                title: 'What do you do if turbidity is over the limit?',
                detail:
                  'Stop the discharge. Give the tank more settlement time, or add the treatment named in the plan. Retest, then release only when it complies, and write it down.',
              },
              {
                title: 'How can dewatering damage a neighbouring warehouse?',
                detail:
                  'Drawing the watertable down under soft or reclaimed ground can compress the soil and settle slabs, pavements and services outside your fence. That is why the plan has to consider the radius of influence, and why you watch for new cracks.',
              },
              {
                title: 'When do you shut the pumps down?',
                detail:
                  'When a water-quality reading fails, a boil or trench movement appears, a neighbour reports damage, or the excavation is backfilled and the plan says pumping can stop. Do not keep pumping just because the pump is already there.',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'ass',
    label: 'Acid sulfate',
    short: 'PASS, lime and verification',
    sections: [
      {
        heading: 'What it is',
        blocks: [
          {
            kind: 'text',
            text: 'Acid sulfate soils contain iron sulfides, usually pyrite. Potential acid sulfate soils, or PASS, have not yet oxidised: they are often wet and grey, may smell of rotten eggs, and can have a field pH around 6 to 7. Actual acid sulfate soils have already made acid: pH less than 4, often with yellow jarosite mottles. If you drain or excavate them and leave them in air, they make sulfuric acid, attack concrete and steel, and send iron and aluminium into creeks. Port West-type jobs in SEQ are classic ASS country. Avoidance is first; if you have to disturb them, follow the ASS management plan.',
          },
        ],
      },
      {
        heading: 'On-site process',
        blocks: [
          {
            kind: 'steps',
            steps: [
              {
                title: 'Read the plan before you break ground',
                detail: 'Liming rates, stockpile times, verification and water limits come from the ASS management plan and the laboratory results, not from a field pH kit.',
              },
              {
                title: 'Know your levels',
                detail:
                  'Confirm natural surface in metres AHD, how deep you will dig, and whether the excavation goes below 5 m AHD. The plan and the investigation were built around those levels.',
              },
              {
                title: 'Keep clean soil and ASS apart',
                detail:
                  'Strip non-ASS surface soils separately. Put horizons back in the same order after the ASS has been treated. Never backfill untreated ASS, and never use untreated ASS as preload.',
              },
              {
                title: 'Treat on a contained pad',
                detail:
                  'Use a compacted non-ASS basal layer, a guard layer of aglime, thorough mixing, bunds and a leachate sump. Keep each batch identifiable so a failed verification can be retreated.',
              },
              {
                title: 'Hold it until the lab says it has passed',
                detail: 'Verification is a laboratory Net Acidity test, not a field pH. Failed material is retreated and retested. Treated ASS is not used as topsoil.',
              },
              {
                title: 'Treat the water too',
                detail: 'Monitor water collected in bunds and sumps and treat it to the plan, often pH 6.5–8.5, before release or reuse.',
              },
            ],
          },
        ],
      },
      {
        heading: 'Field pH, the 5 m AHD rule, and key numbers',
        blocks: [
          {
            kind: 'text',
            text: 'Field pH in water is pHF. Field pH after 30% peroxide is pHFOX. A typical PASS reads about pHF 6.5 and pHFOX 2, often with a strong peroxide reaction. pHF less than 4 points to actual ASS. pHFOX less than 3 strongly indicates ASS. These tests only tell you presence or absence. Lime rates come from laboratory Net Acidity, usually to AS 4969.',
          },
          {
            kind: 'text',
            text: 'The current State Planning Policy is the 2017 policy, now under review. Its guidance still uses this rule of thumb for when works should be assessed: on land below 5 m AHD, excavation of 100 m³ or more, or fill of 500 m³ or more at an average depth of 0.5 m or greater; and on land between 5 m and 20 m AHD, excavation of 100 m³ or more of soil at or below 5 m AHD. The Soil Management Guidelines also say investigate coastal disturbances below 5 m AHD, including where the natural surface is higher but you dig down through it. Not every low site is ASS, but the trigger means investigate, do not assume it is clean.',
          },
          {
            kind: 'table',
            columns: ['Item', 'Figure'],
            rows: [
              ['Action criteria, more than 1000 t', '18 mol H+/t or 0.03 %S, any texture. Use the highest laboratory result, not the average. Tonnes are wet weight.'],
              ['Action criteria, 1–1000 t', 'Coarse soils 18 mol H+/t or 0.03 %S; medium 36 or 0.06 %S; fine 62 or 0.10 %S'],
              ['Safety factor', 'At least 1.5, applied after Net Acidity is calculated, then adjusted for the lime’s neutralising value and the soil’s bulk density'],
              ['Guard layer', '5 kg of fine aglime per m² for each 300 mm of ASS; 10 kg if the highest Net Acidity is more than 1.0 %S'],
              ['Treatment pad', 'Preferably no more than 500 m³ a batch; at least 50 m from creeks and overland flow paths; soils usually placed no deeper than 300 mm for mixing'],
              ['Verification pass', 'Verification Net Acidity less than zero and pHKCl greater than 6.5. pH alone is not enough.'],
              [
                'Suggested verification rate',
                '2 samples below 250 m³; 3 samples for 251–500 m³; then extra samples per 500 m³, or per 250 m³ if Net Acidity is more than 2 %S. The approval can set a different rate.',
              ],
              [
                'Short-term stockpile limits',
                'Sands and peats overnight, 18 hours; medium soils 2 nights, 42 hours; fine clays 3 nights, 66 hours. No more than 20% of a day’s extraction should sit untreated. Never stockpile untreated monosulfidic black ooze. Heat can oxidise sand in hours.',
              ],
            ],
          },
        ],
      },
      {
        heading: 'Common stuff-ups',
        blocks: [
          {
            kind: 'list',
            items: [
              'Setting a lime rate from a field pH kit',
              'Poor mixing in wet clay, then failing verification',
              'Stockpiling sandy ASS over a weekend',
              'Backfilling untreated spoil, or using it as preload',
              'Forgetting the guard layer, bund or leachate sump',
              'Dewatering that dries in-situ PASS outside the excavation',
            ],
          },
        ],
      },
      {
        heading: 'Records you own',
        blocks: [
          {
            kind: 'list',
            items: [
              'The ASS management plan and the investigation results',
              'Lime dockets, neutralising-value certificates, and a daily reconciliation of where lime went',
              'Photos of mixing on the pad',
              'Verification sample locations and laboratory reports',
              'Water pH records and the closure pack',
            ],
          },
        ],
      },
      {
        heading: 'Likely questions',
        blocks: [
          {
            kind: 'qa',
            items: [
              {
                title: 'What is the difference between ASS and PASS?',
                detail:
                  'PASS still contain unoxidised sulfides and can look harmless. Actual ASS have already oxidised and are acidic, often with yellow mottles. Both have to be managed if you disturb them, and PASS can become actual ASS once they are exposed to air.',
              },
              {
                title: 'Can you set the lime rate from a field pH test?',
                detail: 'No. Field pH only flags presence. The rate comes from laboratory Net Acidity, with a safety factor of at least 1.5, and from the management plan.',
              },
              {
                title: 'What is a guard layer?',
                detail:
                  'A spread of fine aglime under the treatment pad or stockpile that intercepts acidic leachate. It is not the treatment itself. The usual minimum is 5 kg per square metre for each 300 mm of ASS, and 10 kg if Net Acidity is over 1.0 %S.',
              },
              {
                title: 'What is the 5 m AHD / 20 m AHD rule of thumb?',
                detail:
                  'In SEQ, works that excavate 100 m³ or more below 5 m AHD, including sites whose surface sits between 5 m and 20 m AHD, are treated as an ASS investigation trigger, as is larger filling of low land. The management guidelines also want coastal disturbances below 5 m AHD investigated even when the natural surface is higher.',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'pipes',
    label: 'Pipes and pits',
    short: 'Grade, bedding, joints, CCTV',
    sections: [
      {
        heading: 'What it is',
        blocks: [
          {
            kind: 'text',
            text: 'Stormwater only works if the grade and invert are right, the pipe is evenly supported, and the joints stay clean and home. A belly ponds water, a poorly haunched pipe cracks under a roller or a truck, and a wet joint leaks. Civcorp’s Logan Motorway work was built to TMR standard with CCTV of every line, and that is the bar to work to.',
          },
          {
            kind: 'text',
            text: 'TMR jobs use MRTS03 and MRTS04 and Standard Drawing 1359. Council jobs use that council’s current specification and drawings: Logan Planning Scheme Policy 5, Gold Coast engineering specifications, or Brisbane reference specifications and the BSD 8000 drawings. Get the current edition from the job, and do not mix TMR and council tolerances.',
          },
        ],
      },
      {
        heading: 'On-site process',
        blocks: [
          {
            kind: 'steps',
            steps: [
              {
                title: 'Confirm type, class and invert before the truck arrives',
                detail:
                  'Steel-reinforced pipe is made to AS 4058, fibre-reinforced to AS 4139. The load class is on the drawings and must also cover your compaction plant. TMR wants the construction procedure submitted 14 days prior, including that certification, and work does not start until it is approved, Hold Point 3.',
              },
              {
                title: 'Prepare a sound foundation',
                detail:
                  'Dig to level, replace soft spots, and compact the trench floor. TMR requires an experienced RPEQ geotechnical engineer to certify culvert foundations. Bedding and haunch must give continuous, even support.',
              },
              {
                title: 'Bed the pipe properly',
                detail:
                  'The barrel sits in contact with the bedding for its full length. Sockets must not bear on the trench floor; TMR wants at least 50 mm of bedding under each socket.',
              },
              {
                title: 'Lay from the downstream end',
                detail:
                  'Start at the outlet, sockets facing upstream, so each new pipe is pushed into the last socket. Keep TOP or lifting holes up, then plug the holes. Ends must be clean before you joint.',
              },
              {
                title: 'Make joints dry and to the manufacturer’s gap',
                detail:
                  'Rubber-ring joints are not made under water. On Gold Coast work, rubber-ring pipe is specified up to 600 mm, with bandage joints on larger flush-joint pipe unless the drawings say otherwise. Confirm the current council spec.',
              },
              {
                title: 'Survey and inspect before you bury it',
                detail:
                  'TMR will not let you backfill until as-constructed survey is done, Hold Point 5, and wants CCTV when the pipe is laid and again after compaction, assessed to WSA 05 Appendix J, Hold Point 4. The pre-backfill camera can be waived if visual inspection is adequate. Live traffic stays off the culvert until the report is accepted.',
              },
              {
                title: 'Compact both sides in thin layers',
                detail:
                  'Haunch and side zones are compacted evenly; TMR limits the level difference on opposite sides to 150 mm. Keep large stone away from the pipe. TMR uses earth backfill within 300 mm of the pipe in the overlay zone, with stone up to 150 mm further out, and does not want construction traffic or backfill within 28 days of manufacture unless approved.',
              },
              {
                title: 'Build the pits as drawn',
                detail:
                  'Make pipe connections watertight. If step irons are specified, set them horizontal, vertically in line and projecting the same amount, to AS 1657 access and AS 4198 materials. TMR wants benching to Standard Drawing 1307, formed so it dries and does not hold silt. Frames and grates wait until survey is accepted, Hold Point 8.',
              },
            ],
          },
        ],
      },
      {
        heading: 'Key numbers and hold points',
        blocks: [
          {
            kind: 'table',
            columns: ['Item', 'Figure'],
            rows: [
              [
                'TMR invert and grade, MRTS03',
                'Invert within 10 mm; grade departure not more than 1% absolute; always a positive slope; horizontal alignment within 100 mm; at least 300 mm cover on concrete pipe culverts',
              ],
              [
                'Gold Coast SS5, 2005 edition, confirm if still used',
                'Pipe horizontal within 150 mm, vertical within 50 mm, and the minimum design grade maintained; pit invert within 50 mm; standard bedding 10 mm crushed rock',
              ],
              ['Logan and Brisbane', 'Use the current council specification and standard drawings for the job. Do not assume TMR or Gold Coast numbers apply.'],
              [
                'Support type, AS/NZS 3725',
                'H types are haunch support; HS types add side support. TMR Technical Note 187 describes the standard MRTS04 and SD1359 compacted installation as HS3. Compaction of bedding, haunch and side zones is as per AS/NZS 3725 Table 5, so check that table and the drawings.',
              ],
              ['TMR layer thickness in trenches', 'Backfill loose layers 100–150 mm, or 150–300 mm for sand, using the minimum thickness in trenches and confined spaces'],
              [
                'TMR general compaction, Table 15.3(b)',
                'Typically 95% density ratio for cohesive backfill and 70% density index for cohesionless material; 97% in the top 300 mm of subgrade. Confirm the zone you are in.',
              ],
              ['New-pipe CCTV, WSA 05-2020', 'Cracks over 0.5 mm are not acceptable, Table J.5. Operators need NWPNET016, supervisors NWPNET017.'],
            ],
          },
        ],
      },
      {
        heading: 'Common stuff-ups',
        blocks: [
          {
            kind: 'list',
            items: [
              'The socket bearing on the trench floor and cracking under load',
              'Jointing in water, or with dirty rings',
              'Skipping haunch compaction and hoping the top layer will do it',
              'A heavy roller on a thinly covered pipe, or the wrong way up on elliptical reinforcement',
              'Reverse grade or ponding, then arguing with the CCTV',
              'Backfilling before as-constructed survey',
            ],
          },
        ],
      },
      {
        heading: 'Records you own',
        blocks: [
          {
            kind: 'list',
            items: [
              'Delivery dockets and manufacturer’s compliance certificates',
              'Approved construction procedure',
              'Invert and alignment survey, including as-constructed',
              'Compaction tests in bedding, haunch, side and overlay zones',
              'CCTV reports and operator qualifications',
              'Pit inspection: benching, step irons and watertight connections',
            ],
          },
        ],
      },
      {
        heading: 'Likely questions',
        blocks: [
          {
            kind: 'qa',
            items: [
              {
                title: 'Why start at the downstream end?',
                detail: 'So each pipe is pushed spigot-into-socket, flowing downhill, and you are not trying to make a joint against the grade. It also makes it easier to keep the invert true.',
              },
              {
                title: 'What is the haunch, and why does it matter?',
                detail:
                  'It is the bedding that comes up the sides of the pipe. That is what gives the pipe its designed support. If you leave voids under the haunch, the pipe can crack when you compact or when traffic comes over it.',
              },
              {
                title: 'What is the difference between RCP and FRC?',
                detail:
                  'RCP is steel-reinforced concrete pipe to AS 4058. FRC is fibre-reinforced pipe to AS 4139. Both are installed to AS/NZS 3725, and both have a load class shown on the drawings. Do not swap classes or joint types without approval.',
              },
              {
                title: 'What invert tolerance should you work to?',
                detail:
                  'On a TMR job, 10 mm and a positive grade. Some council specs are looser on paper, but the minimum design grade still has to be maintained and ponding will fail CCTV. Always use the project specification.',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'qa',
    label: 'QA records',
    short: 'ITP, lots, compaction, CCTV',
    sections: [
      {
        heading: 'What it is',
        blocks: [
          {
            kind: 'text',
            text: 'If it is not recorded, it did not happen, and CCTV or a failed density test will find it after the trench is closed. An Inspection and Test Plan, or ITP, is the job’s rule book for what is checked, when, and who signs it. Your job is to build to that plan, stop at hold points, and keep a pack the superintendent can stand behind.',
          },
        ],
      },
      {
        heading: 'On-site process',
        blocks: [
          {
            kind: 'steps',
            steps: [
              {
                title: 'Get the ITP and the lot system first',
                detail:
                  'A hold point means work stops until it is released. A witness point means you give notice; work can usually proceed if the inspector does not attend. A milestone is a submission, such as a procedure or a survey. Do not skip a hold point to keep the crew moving.',
              },
              {
                title: 'Define lots properly',
                detail:
                  'A lot is a portion of work tested as one unit: same material, same method, same layer. A change of compaction plant or method starts a new lot. That is explicit in MRTS03 for culvert backfill.',
              },
              {
                title: 'Test at the specified frequency',
                detail: 'On TMR work, Appendix A of MRTS04 sets lot sizes and frequencies. Council jobs have their own. A fail is reworked and retested. Do not average it away.',
              },
              {
                title: 'Book CCTV and survey early',
                detail:
                  'Clean the line first. Watch the report for ponding, cracks, joint gaps, debris and reverse grade. TMR assesses new pipes to WSA 05 Appendix J, not the condition-grading system used on old assets.',
              },
              {
                title: 'Write the diary the same day',
                detail: 'Weather, crew, plant, chainage, hold points, visitors, incidents, water readings and lime used. File tests and photos against the lot or chainage so a failure can be isolated.',
              },
            ],
          },
        ],
      },
      {
        heading: 'Tests, frequencies and what they mean',
        blocks: [
          {
            kind: 'table',
            columns: ['Item', 'Figure'],
            rows: [
              ['Density ratio, AS 1289.5.4.1', 'Field dry density divided by maximum dry density, as a percentage'],
              ['Hilf, AS 1289.5.7.1', 'A rapid method that gives a density ratio the same day, without waiting on an oven-dry maximum dry density'],
              ['Nuclear gauge, AS 1289.5.8.1', 'Field density and moisture. The source rod must stay within the compacted layer.'],
              ['TMR earth fill and general compaction', 'Often 4 tests per lot, with a 2000 m² lot size per layer at standard frequency. A reduced frequency, if approved, uses a larger lot.'],
              [
                'TMR backfill, including bedding',
                'Each culvert or structure: 1 test per 100 m³ at standard frequency, with a test in each of the bedding or haunch, side and overlay zones, and 2 tests per lot',
              ],
              ['How TMR judges a lot', 'The characteristic value of the results, calculated using test method Q020, not a single lucky test'],
              ['Mandrel or proving tests', 'Commonly specified for flexible pipes, such as PVC, to check ovality. For RCP and FRC, acceptance is usually CCTV plus survey. Check the project spec.'],
              ['TMR CCTV close-out', 'Reports in within 14 days. No live traffic over the culvert until the report is accepted and any rectification is agreed.'],
            ],
          },
        ],
      },
      {
        heading: 'Common stuff-ups',
        blocks: [
          {
            kind: 'list',
            items: [
              'Working through a hold point',
              'Lots that mix two materials or two methods',
              'Testing only the easy spots',
              'A nuclear gauge deeper than the layer',
              'CCTV in a dirty pipe, with no chainage, or by an unqualified operator',
              'A diary written on Friday that does not match the test reports',
            ],
          },
        ],
      },
      {
        heading: 'Records you own',
        blocks: [
          {
            kind: 'list',
            items: [
              'Daily diary',
              'Lot register and ITP sign-offs',
              'NATA test reports',
              'CCTV media and coded reports',
              'As-constructed survey',
              'Non-conformance and rework records, plus a photo register',
            ],
          },
        ],
      },
      {
        heading: 'Likely questions',
        blocks: [
          {
            kind: 'qa',
            items: [
              {
                title: 'What is the difference between a hold point and a witness point?',
                detail:
                  'A hold point is a hard stop until the superintendent or certifier releases it. A witness point is a notice: they can attend, but work can usually proceed if they do not. CCTV acceptance and as-constructed survey before backfill are hold points on TMR pipe work.',
              },
              {
                title: 'What is a lot?',
                detail: 'A defined parcel of work tested as one unit. If you change material, moisture, plant or method, it is a new lot. Mixing two methods in one lot makes the test meaningless.',
              },
              {
                title: 'Why use the Hilf method?',
                detail: 'It gives a density ratio quickly, so you know the same day whether the layer can be covered or has to be reworked, instead of waiting on a laboratory maximum dry density.',
              },
              {
                title: 'What do you look for on a new-pipe CCTV report?',
                detail:
                  'Ponding or backfall, cracks, joint displacement, debris, damaged junctions, and whether the operator is qualified. On TMR work, cracks over 0.5 mm are not acceptable. Condition grades used on old sewers are not the acceptance test for a new line.',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'traffic',
    label: 'Traffic',
    short: 'TMP, TGS, port and pads',
    sections: [
      {
        heading: 'What it is',
        blocks: [
          {
            kind: 'text',
            text: 'Temporary traffic management keeps the public, the crew and plant out of each other’s way. On a warehouse pad that is mostly internal plant and pedestrian control. On a live road, motorway or Port of Brisbane terminal it is a formal system under Queensland MUTCD Part 3 and the Queensland Guide to Temporary Traffic Management. You do not design the plan unless you are a Traffic Management Designer. You do make sure the approved scheme is what is actually on the ground.',
          },
        ],
      },
      {
        heading: 'On-site process',
        blocks: [
          {
            kind: 'steps',
            steps: [
              {
                title: 'Confirm the paperwork and the tickets before start-up',
                detail:
                  'The approved Traffic Management Plan and the day’s Traffic Guidance Scheme must be on site. Check that implementers and controllers hold current TMR cards. Cover the set-up and escape routes at prestart.',
              },
              {
                title: 'Set out the scheme as drawn',
                detail:
                  'A Traffic Management Implementer installs the signs and devices as the TGS shows. Photograph the set-up. Controllers stand where the drawing puts them, with an escape path, and are not used as cheap fencing.',
              },
              {
                title: 'Do not redesign it on the spot',
                detail: 'Shuffling cones, dropping a sign or inventing a new taper is a variation. It goes back to the designer and, where required, the road manager.',
              },
              {
                title: 'Separate plant and people',
                detail:
                  'Keep pedestrians outside the swing and travel path of operating plant, use spotters where needed, and do not walk behind reversing machines. On industrial pads, mark walkways and loading exclusion areas and enforce them.',
              },
              {
                title: 'Treat live roads and the port as a different job',
                detail:
                  'On roads, think end-of-queue protection and aftercare at night or over a weekend. On the port, complete the required inductions, keep work zones physically separate from live terminal traffic, and treat trucks and terminal plant as the traffic.',
              },
              {
                title: 'Take it down in reverse',
                detail: 'Remove devices in the reverse order of set-out, and do not leave a layout out overnight that no longer matches the work.',
              },
            ],
          },
        ],
      },
      {
        heading: 'Roles, plans and the port interface',
        blocks: [
          {
            kind: 'table',
            columns: ['Item', 'What it means'],
            rows: [
              [
                'Traffic Management Designer, TMD',
                'Designs the TMP and the Traffic Guidance Schemes, to MUTCD Part 3 and the Queensland Guide to Temporary Traffic Management. This is not a foreman’s ticket.',
              ],
              ['Traffic Management Implementer, TMI', 'Reads and implements the plan and scheme, and installs or removes signs and devices. Accreditation is renewed every 3 years.'],
              ['Traffic controller', 'Accredited to direct traffic with STOP/SLOW bats and other permitted devices. Must hold a current TMR card, renewed every 3 years.'],
              ['Working in Proximity to Traffic', 'Short TMR awareness training for people working near traffic who are not implementing the scheme.'],
              ['TMP versus TGS', 'The TMP is the project-level plan. Each worksite set-up is a Traffic Guidance Scheme: the drawing of signs, tapers, cones and controllers for that stage or shift.'],
              [
                'Port of Brisbane, contractor guidelines dated 23 May 2025',
                'Complete the online Safety Induction and a worksite induction, plus an extra induction for BMT work. An MSIC must be held and displayed in maritime security zones, even for a single visit. Submit a MUTCD-compliant TMP to the port. Separate work from live operations, and do not photograph restricted terminals without the operator’s permission.',
              ],
            ],
          },
        ],
      },
      {
        heading: 'Common stuff-ups',
        blocks: [
          {
            kind: 'list',
            items: [
              'Working to an out-of-date or photocopied scheme that does not match the work',
              'Expired implementer or controller tickets',
              'A foreman redesigning the taper',
              'Crew walking through a live plant area on a pad',
              'Signs left out overnight that no longer match the job',
              'Port work without the right induction or an MSIC',
            ],
          },
        ],
      },
      {
        heading: 'Records you own',
        blocks: [
          {
            kind: 'list',
            items: [
              'The approved TMP and the day’s TGS',
              'A ticket register for TMI, controllers, White Card, port inductions and MSIC',
              'Daily TGS checklist and set-up photos',
              'Incident and near-miss reports',
              'Approvals from TMR, council or the Port of Brisbane',
            ],
          },
        ],
      },
      {
        heading: 'Likely questions',
        blocks: [
          {
            kind: 'qa',
            items: [
              {
                title: 'What is the difference between a TMP and a TGS?',
                detail: 'The TMP is the overall plan for the project. A TGS is the set-out drawing for a particular stage or shift. You work to the approved TGS that matches today’s activity.',
              },
              {
                title: 'Can you change the TGS on the spot?',
                detail:
                  'Not by yourself. A change is a variation for the Traffic Management Designer, and often for the road or port manager. If the scheme is unsafe, stop the work and get it redesigned, do not invent a new layout.',
              },
              {
                title: 'What is the difference between a TMD, a TMI and a traffic controller?',
                detail:
                  'The designer draws the plan. The implementer puts the signs and devices out and takes them down. The controller directs traffic under that scheme. Each has a different TMR qualification, and you should not do the other person’s job without the ticket.',
              },
              {
                title: 'What is different about a live port terminal?',
                detail:
                  'It is a security-regulated workplace with its own inductions, and an MSIC in maritime security zones. Terminal plant and trucks keep moving around your work. Keep a physical separation from live operations, control pedestrians during loading, and follow the port’s TMP process, not just a roadside habit.',
              },
            ],
          },
        ],
      },
    ],
  },
];

export type GlossaryEntry = {
  term: string;
  meaning: string;
  topics: TopicId[];
  /** True when the term was added for the field app and was not in the crash-course glossary. */
  added?: boolean;
};

export const GLOSSARY: GlossaryEntry[] = [
  { term: 'AHD', meaning: 'Australian Height Datum, the national height reference. 0 m AHD is about mean sea level.', topics: ['dewatering', 'ass', 'pipes'] },
  { term: 'PASS and AASS', meaning: 'Potential acid sulfate soils still contain unoxidised sulfides. Actual acid sulfate soils have already oxidised and are acidic.', topics: ['ass'] },
  { term: 'pHF and pHFOX', meaning: 'Field pH in water, and field pH after peroxide oxidation. A presence test only.', topics: ['ass'] },
  { term: 'Net Acidity', meaning: 'The laboratory measure used to decide whether ASS needs management and how much lime is required.', topics: ['ass'] },
  { term: 'Aglime', meaning: 'Fine calcium carbonate used to neutralise ASS. Check the bag’s neutralising value; it is not the same as hydrated lime or quicklime.', topics: ['ass'] },
  { term: 'Guard layer', meaning: 'Aglime spread under a treatment pad or stockpile to intercept acidic leachate. It is not the soil treatment itself.', topics: ['ass'] },
  { term: 'Wellpoint or spear', meaning: 'A shallow well in a dewatering system, usually joined to a header and a vacuum pump.', topics: ['dewatering'] },
  { term: 'NTU', meaning: 'Nephelometric Turbidity Units, a quick field measure of how cloudy discharge water is.', topics: ['dewatering'] },
  { term: 'RCP and FRC', meaning: 'Steel-reinforced concrete pipe to AS 4058, and fibre-reinforced concrete pipe to AS 4139.', topics: ['pipes'] },
  { term: 'Haunch', meaning: 'The bedding that supports the lower sides of the pipe, above the foundation bedding.', topics: ['pipes'] },
  { term: 'HS3', meaning: 'An AS/NZS 3725 support type with compacted haunch and side support. TMR’s standard compacted installation is described as HS3.', topics: ['pipes', 'qa'] },
  { term: 'RRJ', meaning: 'Rubber-ring joint, used on spigot-and-socket pipe.', topics: ['pipes'] },
  { term: 'ITP', meaning: 'Inspection and Test Plan, the list of checks, tests and hold points for the work.', topics: ['qa'] },
  { term: 'Hold point', meaning: 'A hard stop until the superintendent or certifier releases the work.', topics: ['qa', 'pipes'] },
  { term: 'Witness point', meaning: 'A notified inspection. Work can usually proceed if the inspector does not attend.', topics: ['qa'] },
  { term: 'Lot', meaning: 'A defined parcel of work tested as one unit, usually the same material, method and layer.', topics: ['qa', 'pipes'] },
  { term: 'Density ratio', meaning: 'Field dry density as a percentage of the laboratory maximum dry density.', topics: ['qa'] },
  { term: 'Hilf', meaning: 'A rapid compaction-control test that gives a density ratio without waiting on an oven-dry maximum dry density.', topics: ['qa'] },
  { term: 'NDM', meaning: 'Nuclear density meter, used for field density and moisture. The source rod must stay in the layer.', topics: ['qa'] },
  { term: 'WSA 05', meaning: 'The national conduit inspection reporting code used to code CCTV of sewers and stormwater pipes. New work is assessed to Appendix J.', topics: ['qa', 'pipes'] },
  { term: 'TMP and TGS', meaning: 'Traffic Management Plan for the project, and Traffic Guidance Scheme for a particular set-up or shift.', topics: ['traffic'] },
  { term: 'TMD, TMI and TC', meaning: 'Traffic Management Designer, Traffic Management Implementer, and traffic controller. Three different TMR roles.', topics: ['traffic'] },
  { term: 'MSIC', meaning: 'Maritime Security Identification Card, required in Port of Brisbane maritime security zones.', topics: ['traffic'] },
  { term: 'RPEQ', meaning: 'Registered Professional Engineer of Queensland. Foundation certification and design changes sit with them, not with the foreman.', topics: ['dewatering', 'pipes', 'qa'] },
  {
    term: 'Characteristic value',
    meaning: 'The figure TMR uses to judge a lot, calculated from the test results by Q020. One good test does not pass the lot.',
    topics: ['qa'],
    added: true,
  },
  {
    term: 'SD1359',
    meaning: 'TMR standard drawing for installation of concrete pipe culverts, including bedding. Use the revision named in the contract.',
    topics: ['pipes'],
    added: true,
  },
  {
    term: 'Invert',
    meaning: 'The inside bottom of a pipe or pit, usually given as a level in metres AHD.',
    topics: ['pipes', 'dewatering'],
    added: true,
  },
  {
    term: 'Chainage',
    meaning: 'Distance along the job, in metres, used to say where a pipe, test or event sits.',
    topics: ['pipes', 'qa'],
    added: true,
  },
  {
    term: 'Springline',
    meaning: 'The horizontal centreline of the pipe. Haunch support is below it. HS support continues up the sides.',
    topics: ['pipes'],
    added: true,
  },
  {
    term: 'NATA',
    meaning: 'National Association of Testing Authorities. Compaction and ASS verification reports should be from a NATA-accredited laboratory unless the ITP says otherwise.',
    topics: ['qa', 'ass'],
    added: true,
  },
  {
    term: 'DBYD',
    meaning: 'Dial Before You Dig, now Before You Dig Australia. Locate services before you excavate. A current enquiry is not a substitute for potholing where the plans are unclear.',
    topics: ['pipes'],
    added: true,
  },
];

export function topicById(id: string): GuideTopic | undefined {
  return TOPICS.find((topic) => topic.id === id);
}

export function glossaryForTopic(id: TopicId): GlossaryEntry[] {
  return GLOSSARY.filter((entry) => entry.topics.includes(id));
}
