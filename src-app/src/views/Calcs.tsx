import { useMemo, useState } from 'react';
import { Formula, Results, Segmented, SelectField, TextField } from '../components/ui.tsx';
import {
  COMPACTION_FORMULA,
  CONCRETE_FORMULA,
  DEWATER_FORMULA,
  densityRatio,
  dewateringEstimate,
  dryDensityFromWet,
  GRADE_FORMULA,
  gradeFromInverts,
  gradeFromOneInX,
  gradeFromPercent,
  headwallConcrete,
  LIME_FORMULA,
  limeDose,
  moistureFromMasses,
  PAD_FORMULA,
  padVolumes,
  pitConcrete,
  reportedRatioVerdict,
  ruleOfThumbOdMm,
  ruleOfThumbTrenchWidthMm,
  SEEPAGE_RULE_OF_THUMB,
  TRENCH_FORMULA,
  trenchVolumes,
  TRUCK_FORMULA,
  truckLoads,
  type GroundClass,
} from '../lib/calcs.ts';
import { formatHours } from '../lib/dates.ts';
import { formatFixed, formatNumber, parseLooseNumber, type CalcResult } from '../lib/number.ts';

const CALCS: { id: string; title: string; blurb: string }[] = [
  { id: 'grade', title: 'Pipe grade and inverts', blurb: 'Fall, percent, 1 in X, and the invert at a chainage.' },
  { id: 'trench', title: 'Trench, bedding and backfill', blurb: 'Excavation, spoil, bedding and the loose material to order.' },
  { id: 'pad', title: 'Cut, fill and pad volume', blurb: 'Area times depth, with bulking and an import factor.' },
  { id: 'lime', title: 'ASS lime dosing', blurb: 'QLD Soil Management Guidelines liming rate, for a volume of soil.' },
  { id: 'dewater', title: 'Dewatering estimate', blurb: 'Time to empty, plus an indicative seepage allowance. Not a design.' },
  { id: 'compaction', title: 'Compaction and moisture', blurb: 'Density ratio, a Hilf or nuclear report, and moisture content.' },
  { id: 'trucks', title: 'Truck loads and cycle time', blurb: 'How many loads, and how long a circuit will take.' },
  { id: 'concrete', title: 'Pits and headwalls', blurb: 'Concrete volume for a rectangular pit or a simple headwall.' },
];

export function Calcs({ calcId }: { calcId: string | null }) {
  const calc = CALCS.find((item) => item.id === calcId);
  if (!calc) {
    return (
      <div className="stack calc-index">
        <div className="page-intro">
          <p className="kicker">Calculators</p>
          <h1>Field maths</h1>
          <p>Metric units. Every result is a check, not a design. The project specification and the ITP win if they disagree.</p>
        </div>
        {CALCS.map((item) => (
          <a key={item.id} className="list-link" href={`#/calcs/${item.id}`}>
            <strong>{item.title}</strong>
            <span className="fine">{item.blurb}</span>
          </a>
        ))}
        <a className="btn" href="#/examples">Worked examples and the sanity checks</a>
      </div>
    );
  }
  return (
    <div className="stack">
      <a className="back" href="#/calcs">All calculators</a>
      {calc.id === 'grade' ? <GradeCalc /> : null}
      {calc.id === 'trench' ? <TrenchCalc /> : null}
      {calc.id === 'pad' ? <PadCalc /> : null}
      {calc.id === 'lime' ? <LimeCalc /> : null}
      {calc.id === 'dewater' ? <DewaterCalc /> : null}
      {calc.id === 'compaction' ? <CompactionCalc /> : null}
      {calc.id === 'trucks' ? <TruckCalc /> : null}
      {calc.id === 'concrete' ? <ConcreteCalc /> : null}
    </div>
  );
}

function showResult<T>(result: CalcResult<T> | null, rows: (value: T) => { label: string; value: string; tone?: 'pass' | 'fail' }[]) {
  if (!result) return <p className="fine">Enter the measurements to calculate.</p>;
  if (!result.ok) return <p className="callout warn">{result.error}</p>;
  return <Results rows={rows(result.value)} warnings={result.warnings} />;
}

function GradeCalc() {
  const [mode, setMode] = useState<'inverts' | 'grade'>('inverts');
  const [gradeKind, setGradeKind] = useState<'percent' | 'oneInX'>('percent');
  const [us, setUs] = useState('');
  const [ds, setDs] = useState('');
  const [length, setLength] = useState('');
  const [grade, setGrade] = useState('');
  const [chainage, setChainage] = useState('');

  const result = useMemo(() => {
    const lengthM = parseLooseNumber(length);
    const upstream = parseLooseNumber(us);
    if (lengthM === null || upstream === null) return null;
    const chain = chainage.trim() === '' ? null : parseLooseNumber(chainage);
    if (chainage.trim() !== '' && chain === null) return { ok: false as const, error: 'Chainage is not a number.' };
    if (mode === 'inverts') {
      const downstream = parseLooseNumber(ds);
      if (downstream === null) return null;
      return gradeFromInverts({ upstreamInvertM: upstream, downstreamInvertM: downstream, lengthM, chainageM: chain });
    }
    const gradeValue = parseLooseNumber(grade);
    if (gradeValue === null) return null;
    if (gradeKind === 'percent') {
      return gradeFromPercent({ upstreamInvertM: upstream, gradePercent: gradeValue, lengthM, chainageM: chain });
    }
    return gradeFromOneInX({ upstreamInvertM: upstream, oneInX: gradeValue, lengthM, chainageM: chain });
  }, [mode, gradeKind, us, ds, length, grade, chainage]);

  return (
    <>
      <div>
        <p className="kicker">Pipe</p>
        <h1>Grade and inverts</h1>
        <p>Chainage is measured from the upstream pit along the pipe. On TMR work the invert is within 10 mm and the slope stays positive. Use the project spec.</p>
      </div>
      <Formula lines={GRADE_FORMULA} />
      <div className="card stack">
        <Segmented label="What you know" value={mode} onChange={setMode} options={[{ value: 'inverts', label: 'Both inverts' }, { value: 'grade', label: 'Upstream and grade' }]} />
        <TextField label="Upstream invert" unit="m AHD" value={us} onChange={setUs} placeholder="12.450" />
        {mode === 'inverts' ? <TextField label="Downstream invert" unit="m AHD" value={ds} onChange={setDs} placeholder="12.200" /> : null}
        {mode === 'grade' ? (
          <>
            <Segmented label="Grade as" value={gradeKind} onChange={setGradeKind} options={[{ value: 'percent', label: 'Percent' }, { value: 'oneInX', label: '1 in X' }]} />
            <TextField label={gradeKind === 'percent' ? 'Grade' : 'X in 1 in X'} unit={gradeKind === 'percent' ? '%' : '1 in'} value={grade} onChange={setGrade} placeholder={gradeKind === 'percent' ? '0.5' : '200'} />
          </>
        ) : null}
        <TextField label="Length between pits" unit="m" value={length} onChange={setLength} placeholder="50" />
        <TextField label="Chainage from upstream" unit="m" value={chainage} onChange={setChainage} placeholder="Optional" hint="Leave blank if you only need the downstream invert." />
        <button
          type="button"
          className="btn"
          onClick={() => {
            setMode('inverts');
            setUs('12.450');
            setDs('12.200');
            setLength('50');
            setChainage('20');
          }}
        >
          Fill the worked example
        </button>
      </div>
      {showResult(result, (value) => [
        { label: 'Fall', value: `${formatFixed(value.fallM, 3)} m` },
        { label: 'Grade', value: `${formatFixed(value.gradePercent, 3)} %` },
        { label: '1 in X', value: value.oneInX === null ? 'Flat' : `1 in ${formatNumber(value.oneInX, 1)}` },
        { label: 'Millimetres per metre', value: formatFixed(value.mmPerM, 1) },
        { label: 'Downstream invert', value: `${formatFixed(value.downstreamInvertM, 3)} m` },
        ...(value.invertAtChainageM === null ? [] : [{ label: 'Invert at chainage', value: `${formatFixed(value.invertAtChainageM, 3)} m` }]),
      ])}
    </>
  );
}

const PIPE_DNS = [225, 300, 375, 450, 525, 600, 750, 900, 1050, 1200, 1350, 1500, 1800];

function TrenchCalc() {
  const [dn, setDn] = useState('600');
  const [length, setLength] = useState('');
  const [depth, setDepth] = useState('');
  const [width, setWidth] = useState('1.200');
  const [batter, setBatter] = useState('0');
  const [bedding, setBedding] = useState('0.100');
  const [od, setOd] = useState('0.720');
  const [bulk, setBulk] = useState('1.25');
  const [factor, setFactor] = useState('1.30');

  function applySize(nominal: string) {
    setDn(nominal);
    const size = Number(nominal);
    setWidth((ruleOfThumbTrenchWidthMm(size) / 1000).toFixed(3));
    setOd((ruleOfThumbOdMm(size) / 1000).toFixed(3));
  }

  const result = useMemo(() => {
    const values = {
      lengthM: parseLooseNumber(length),
      depthM: parseLooseNumber(depth),
      bottomWidthM: parseLooseNumber(width),
      batterHperV: parseLooseNumber(batter),
      beddingDepthM: parseLooseNumber(bedding),
      pipeOdM: parseLooseNumber(od),
      bulkingFactor: parseLooseNumber(bulk),
      importFactor: parseLooseNumber(factor),
    };
    if (Object.values(values).some((value) => value === null)) return null;
    return trenchVolumes({
      lengthM: values.lengthM as number,
      depthM: values.depthM as number,
      bottomWidthM: values.bottomWidthM as number,
      batterHperV: values.batterHperV as number,
      beddingDepthM: values.beddingDepthM as number,
      pipeOdM: values.pipeOdM as number,
      bulkingFactor: values.bulkingFactor as number,
      importFactor: values.importFactor as number,
    });
  }, [length, depth, width, batter, bedding, od, bulk, factor]);

  return (
    <>
      <div>
        <p className="kicker">Trench</p>
        <h1>Excavation and backfill</h1>
        <p>
          Trench width and outside diameter start as rules of thumb when you pick a DN. Standard Drawing 1359, or the council bedding drawing, overrides both. TMR wants at least 50 mm of bedding under each socket.
        </p>
      </div>
      <Formula lines={TRENCH_FORMULA} />
      <div className="card stack">
        <SelectField
          label="Nominal pipe size"
          value={dn}
          onChange={applySize}
          options={PIPE_DNS.map((size) => ({ value: String(size), label: `DN ${size}` }))}
          hint="Picking a size fills the rule-of-thumb width and outside diameter. Edit them if the docket differs."
        />
        <TextField label="Length" unit="m" value={length} onChange={setLength} placeholder="20" />
        <TextField label="Excavation depth" unit="m" value={depth} onChange={setDepth} placeholder="1.800" />
        <TextField label="Bottom width" unit="m" value={width} onChange={setWidth} placeholder="1.200" hint="Rule of thumb until the drawing says otherwise." />
        <TextField label="Batter" unit="horizontal per 1 vertical" value={batter} onChange={setBatter} placeholder="0" hint="0 is a vertical trench. 1 is a 1:1 batter." />
        <TextField label="Bedding depth under the barrel" unit="m" value={bedding} onChange={setBedding} />
        <TextField label="Pipe outside diameter" unit="m" value={od} onChange={setOd} placeholder="0.740" hint="Rule of thumb is 1.2 times the DN. Measure the pipe." />
        <TextField label="Bulking factor" unit="loose / bank" value={bulk} onChange={setBulk} hint="Rule of thumb, often about 1.25 for general earth. Use the geotech figure if you have it." />
        <TextField label="Import factor" unit="loose / compacted" value={factor} onChange={setFactor} hint="Rule of thumb for ordering backfill, often about 1.3. Not a specification." />
        <button
          type="button"
          className="btn"
          onClick={() => {
            setLength('20');
            setDepth('1.8');
            setWidth('1.2');
            setBatter('0');
            setBedding('0.1');
            setOd('0.74');
            setBulk('1.25');
            setFactor('1.3');
          }}
        >
          Fill the worked example
        </button>
      </div>
      {showResult(result, (value) => [
        { label: 'Top width', value: `${formatFixed(value.topWidthM, 2)} m` },
        { label: 'Excavation', value: `${formatNumber(value.excavationM3)} m³` },
        { label: 'Loose spoil', value: `${formatNumber(value.looseSpoilM3)} m³` },
        { label: 'Bedding', value: `${formatNumber(value.beddingM3)} m³` },
        { label: 'Pipe displacement', value: `${formatNumber(value.pipeDisplacementM3)} m³` },
        { label: 'Backfill in place', value: `${formatNumber(value.backfillInPlaceM3)} m³` },
        { label: 'Loose backfill to order', value: `${formatNumber(value.backfillLooseM3)} m³` },
      ])}
    </>
  );
}

function PadCalc() {
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [area, setArea] = useState('');
  const [cut, setCut] = useState('');
  const [fill, setFill] = useState('');
  const [bulk, setBulk] = useState('1.25');
  const [factor, setFactor] = useState('1.30');
  const result = useMemo(() => {
    const direct = parseLooseNumber(area);
    const fromSides = (parseLooseNumber(length) ?? 0) * (parseLooseNumber(width) ?? 0);
    const areaM2 = direct && direct > 0 ? direct : fromSides > 0 ? fromSides : null;
    const cutDepth = cut.trim() === '' ? 0 : parseLooseNumber(cut);
    const fillDepth = fill.trim() === '' ? 0 : parseLooseNumber(fill);
    const bulking = parseLooseNumber(bulk);
    const importFactor = parseLooseNumber(factor);
    if (areaM2 === null || cutDepth === null || fillDepth === null || bulking === null || importFactor === null) return null;
    return padVolumes({ areaM2, cutDepthM: cutDepth, fillDepthM: fillDepth, bulkingFactor: bulking, importFactor });
  }, [length, width, area, cut, fill, bulk, factor]);

  return (
    <>
      <div>
        <p className="kicker">Earthworks</p>
        <h1>Cut, fill and pad</h1>
        <p>Bank volume is area times average depth. Bulking and the import factor are rules of thumb until the earthworks spec gives you factors.</p>
      </div>
      <Formula lines={PAD_FORMULA} />
      <div className="card stack">
        <TextField label="Length" unit="m" value={length} onChange={setLength} placeholder="50" hint="Used only if you leave area blank." />
        <TextField label="Width" unit="m" value={width} onChange={setWidth} placeholder="50" />
        <TextField label="Or area" unit="m²" value={area} onChange={setArea} placeholder="Overrides length × width" />
        <TextField label="Average cut" unit="m" value={cut} onChange={setCut} placeholder="0.40" />
        <TextField label="Average fill" unit="m" value={fill} onChange={setFill} placeholder="0.25" />
        <TextField label="Bulking factor" unit="loose / bank" value={bulk} onChange={setBulk} hint="Rule of thumb." />
        <TextField label="Import factor" unit="loose / compacted" value={factor} onChange={setFactor} hint="Rule of thumb for fill you have to bring in." />
        <button type="button" className="btn" onClick={() => { setLength('50'); setWidth('50'); setArea(''); setCut('0.40'); setFill('0.25'); setBulk('1.25'); setFactor('1.30'); }}>
          Fill the worked example
        </button>
      </div>
      {showResult(result, (value) => [
        { label: 'Cut, bank', value: `${formatNumber(value.cutBankM3)} m³` },
        { label: 'Loose spoil', value: `${formatNumber(value.looseSpoilM3)} m³` },
        { label: 'Fill, compacted', value: `${formatNumber(value.fillCompactedM3)} m³` },
        { label: 'Loose import', value: `${formatNumber(value.looseImportM3)} m³` },
        { label: value.netLooseM3 >= 0 ? 'Cart away' : 'Short of fill', value: `${formatNumber(Math.abs(value.netLooseM3))} m³` },
      ])}
    </>
  );
}

function LimeCalc() {
  const [unit, setUnit] = useState<'percentS' | 'molH'>('percentS');
  const [acidity, setAcidity] = useState('');
  const [safety, setSafety] = useState('1.5');
  const [volume, setVolume] = useState('');
  const [density, setDensity] = useState('');
  const [nv, setNv] = useState('95');
  const [fineness, setFineness] = useState('1');
  const [area, setArea] = useState('');
  const result = useMemo(() => {
    const values = [acidity, safety, volume, density, nv, fineness].map(parseLooseNumber);
    if (values.some((value) => value === null)) return null;
    const pad = area.trim() === '' ? null : parseLooseNumber(area);
    if (area.trim() !== '' && pad === null) return { ok: false as const, error: 'Pad area is not a number.' };
    return limeDose({
      acidity: values[0] as number,
      acidityUnit: unit,
      safetyFactor: values[1] as number,
      volumeM3: values[2] as number,
      bulkDensityTPerM3: values[3] as number,
      neutralisingValuePercent: values[4] as number,
      finenessFactor: values[5] as number,
      padAreaM2: pad,
    });
  }, [unit, acidity, safety, volume, density, nv, fineness, area]);

  return (
    <>
      <div>
        <p className="kicker">Acid sulfate</p>
        <h1>Lime dosing</h1>
        <p>
          Uses the Soil Management Guidelines factors: 30.59 kg H₂SO₄ per 1 %S, 1.02 kg pure CaCO₃ per kg of acid, and 623.7 mol H⁺/t per 1 %S. Safety factor first, then neutralising value and fineness, then bulk density. Use the bulk density basis in the ASS management plan. This does not replace that plan.
        </p>
      </div>
      <Formula lines={LIME_FORMULA} />
      <div className="card stack">
        <Segmented label="Lab result" value={unit} onChange={setUnit} options={[{ value: 'percentS', label: '%S' }, { value: 'molH', label: 'mol H+/t' }]} />
        <TextField label="Net acidity" unit={unit === 'percentS' ? '%S' : 'mol H+/t'} value={acidity} onChange={setAcidity} placeholder={unit === 'percentS' ? '0.50' : '311.85'} />
        <TextField label="Safety factor" value={safety} onChange={setSafety} hint="Guidelines say at least 1.5 unless the approved plan says otherwise." />
        <TextField label="Soil volume" unit="m³" value={volume} onChange={setVolume} placeholder="100" />
        <TextField label="Bulk density" unit="t/m³" value={density} onChange={setDensity} placeholder="1.60" hint="Use the figure and the wet or dry basis named in the plan." />
        <TextField label="Neutralising value" unit="%" value={nv} onChange={setNv} />
        <TextField label="Fineness factor" value={fineness} onChange={setFineness} hint="1.0 for fine aglime that meets the fineness in the plan. If the certificate already quotes an effective NV, put that in neutralising value and leave fineness at 1." />
        <TextField label="Pad area for a guard-layer estimate" unit="m²" value={area} onChange={setArea} placeholder="Optional" hint="5 kg/m² per 300 mm, or 10 kg if net acidity is over 1 %S. The guard layer is not the treatment." />
        <button type="button" className="btn" onClick={() => { setUnit('percentS'); setAcidity('0.50'); setSafety('1.5'); setVolume('100'); setDensity('1.6'); setNv('95'); setFineness('1'); setArea(''); }}>
          Fill the worked example
        </button>
      </div>
      {showResult(result, (value) => [
        { label: 'As %S', value: formatFixed(value.percentS, 3) },
        { label: 'Pure CaCO3', value: `${formatFixed(value.pureCaco3KgPerT, 2)} kg/t` },
        { label: 'Aglime', value: `${formatFixed(value.aglimeKgPerT, 2)} kg/t` },
        { label: 'Aglime rate', value: `${formatFixed(value.aglimeKgPerM3, 1)} kg/m³` },
        { label: 'Soil mass', value: `${formatNumber(value.soilMassT)} t` },
        { label: 'Total aglime', value: `${formatFixed(value.totalAglimeT, 2)} t` },
        ...(value.guardTotalKg === null ? [] : [{ label: 'Guard layer', value: `${formatNumber(value.guardTotalKg, 0)} kg` }]),
      ])}
    </>
  );
}

function DewaterCalc() {
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [depth, setDepth] = useState('');
  const [pump, setPump] = useState('');
  const [inflow, setInflow] = useState('0');
  const [ground, setGround] = useState<GroundClass | ''>('');
  const result = useMemo(() => {
    const pumpLs = parseLooseNumber(pump);
    const inflowLs = parseLooseNumber(inflow);
    if (pumpLs === null || inflowLs === null) return null;
    const lengthM = parseLooseNumber(length);
    const widthM = parseLooseNumber(width);
    const waterDepthM = parseLooseNumber(depth);
    if (lengthM === null || widthM === null || waterDepthM === null) return null;
    return dewateringEstimate({
      lengthM,
      widthM,
      waterDepthM,
      pumpLs,
      inflowLs,
      floorAreaM2: ground ? lengthM * widthM : null,
      ground: ground || null,
    });
  }, [length, width, depth, pump, inflow, ground]);

  return (
    <>
      <div>
        <p className="kicker">Dewatering</p>
        <h1>Pump time</h1>
        <p className="callout warn">Indicative only. The dewatering management plan sets the method, the pump and the discharge limits. This does not size a spear system or a drawdown cone.</p>
      </div>
      <Formula lines={DEWATER_FORMULA} />
      <div className="card stack">
        <TextField label="Excavation length" unit="m" value={length} onChange={setLength} placeholder="10" />
        <TextField label="Excavation width" unit="m" value={width} onChange={setWidth} placeholder="4" />
        <TextField label="Water depth to remove" unit="m" value={depth} onChange={setDepth} placeholder="1.5" />
        <TextField label="Pump rate" unit="L/s" value={pump} onChange={setPump} placeholder="10" />
        <TextField label="Constant inflow" unit="L/s" value={inflow} onChange={setInflow} hint="Use 0 if you are only emptying ponded water and seepage is negligible." />
        <SelectField
          label="Indicative seepage ground"
          value={ground}
          onChange={(value) => setGround(value as GroundClass | '')}
          hint="A rule-of-thumb band per 100 m² of floor. It is not a permeability test."
          options={[
            { value: '', label: 'Do not estimate seepage' },
            ...Object.entries(SEEPAGE_RULE_OF_THUMB).map(([id, item]) => ({ value: id, label: item.label })),
          ]}
        />
        <button type="button" className="btn" onClick={() => { setLength('10'); setWidth('4'); setDepth('1.5'); setPump('10'); setInflow('2'); setGround('sand'); }}>
          Fill the worked example
        </button>
      </div>
      {showResult(result, (value) => [
        { label: 'Water volume', value: `${formatNumber(value.volumeM3)} m³` },
        { label: 'Net pump rate', value: `${formatNumber(value.netLs, 1)} L/s` },
        { label: 'Time to empty', value: value.hours === null ? 'Will not empty' : formatHours(value.hours) },
        ...(value.seepage ? [{ label: 'Indicative seepage', value: `${formatNumber(value.seepage.lowLs, 1)}–${formatNumber(value.seepage.highLs, 1)} L/s` }] : []),
      ])}
    </>
  );
}

function CompactionCalc() {
  const [wet, setWet] = useState('');
  const [moisture, setMoisture] = useState('');
  const [mdd, setMdd] = useState('');
  const [target, setTarget] = useState('95');
  const [reported, setReported] = useState('');
  const [wetMass, setWetMass] = useState('');
  const [dryMass, setDryMass] = useState('');

  const fromWet = useMemo(() => {
    const wetValue = parseLooseNumber(wet);
    const water = parseLooseNumber(moisture);
    const mddValue = parseLooseNumber(mdd);
    const targetValue = parseLooseNumber(target);
    if (wetValue === null || water === null || mddValue === null || targetValue === null) return null;
    const dryResult = dryDensityFromWet(wetValue, water);
    if (!dryResult.ok) return dryResult;
    const ratio = densityRatio({ fieldDryTPerM3: dryResult.value, mddTPerM3: mddValue, targetPercent: targetValue });
    if (!ratio.ok) return ratio;
    return { ok: true as const, value: ratio.value, warnings: [...dryResult.warnings, ...ratio.warnings] };
  }, [wet, moisture, mdd, target]);

  const fromReport = useMemo(() => {
    const ratio = parseLooseNumber(reported);
    const targetValue = parseLooseNumber(target);
    if (ratio === null || targetValue === null) return null;
    return reportedRatioVerdict(ratio, targetValue);
  }, [reported, target]);

  const fromMass = useMemo(() => {
    const wetValue = parseLooseNumber(wetMass);
    const dryValue = parseLooseNumber(dryMass);
    if (wetValue === null || dryValue === null) return null;
    return moistureFromMasses(wetValue, dryValue);
  }, [wetMass, dryMass]);

  return (
    <>
      <div>
        <p className="kicker">QA</p>
        <h1>Compaction</h1>
        <p>
          Density ratio is field dry density divided by maximum dry density, to AS 1289.5.4.1. A Hilf report (AS 1289.5.7.1) or a nuclear gauge (AS 1289.5.8.1) already gives you a ratio. This page checks that number. It does not rerun the Hilf procedure, and one test does not close a TMR lot.
        </p>
      </div>
      <Formula lines={COMPACTION_FORMULA} />
      <div className="card stack">
        <h2>From a wet density</h2>
        <TextField label="Field wet density" unit="t/m³" value={wet} onChange={setWet} placeholder="2.05" />
        <TextField label="Moisture content" unit="%" value={moisture} onChange={setMoisture} placeholder="12" />
        <TextField label="Maximum dry density" unit="t/m³" value={mdd} onChange={setMdd} placeholder="1.85" />
        <TextField label="Target" unit="%" value={target} onChange={setTarget} hint="Often 95% or 98% standard. Confirm the zone in the spec. TMR also uses 70% density index for cohesionless material, which is a different test." />
        <button type="button" className="btn" onClick={() => { setWet('2.05'); setMoisture('12'); setMdd('1.85'); setTarget('98'); }}>
          Fill the worked example
        </button>
        {showResult(fromWet, (value) => [
          { label: 'Field dry density', value: `${formatFixed(value.fieldDryTPerM3, 3)} t/m³` },
          { label: 'Density ratio', value: `${formatFixed(value.ratioPercent, 1)} %` },
          { label: 'Field check', value: value.pass ? 'Pass' : 'Fail', tone: value.pass ? 'pass' : 'fail' },
        ])}
      </div>
      <div className="card stack">
        <h2>Reported Hilf or nuclear ratio</h2>
        <TextField label="Density ratio on the report" unit="%" value={reported} onChange={setReported} placeholder="97.2" />
        {showResult(fromReport, (value) => [
          { label: 'Against the target above', value: value.pass ? 'Pass' : 'Fail', tone: value.pass ? 'pass' : 'fail' },
        ])}
      </div>
      <div className="card stack">
        <h2>Moisture from a sample</h2>
        <TextField label="Wet mass" unit="g" value={wetMass} onChange={setWetMass} placeholder="1200" inputMode="decimal" />
        <TextField label="Dry mass" unit="g" value={dryMass} onChange={setDryMass} placeholder="1071.4" />
        {showResult(fromMass, (value) => [{ label: 'Moisture content', value: `${formatFixed(value, 1)} %` }])}
        <p className="fine">If the report already gives a dry density, type that density as the wet density and set moisture to 0.</p>
      </div>
    </>
  );
}

function TruckCalc() {
  const [volume, setVolume] = useState('');
  const [truck, setTruck] = useState('12');
  const [cycle, setCycle] = useState('');
  const [trucks, setTrucks] = useState('1');
  const result = useMemo(() => {
    const values = [volume, truck, cycle, trucks].map(parseLooseNumber);
    if (values.some((value) => value === null)) return null;
    return truckLoads({ volumeM3: values[0] as number, truckM3: values[1] as number, cycleMin: values[2] as number, trucks: values[3] as number });
  }, [volume, truck, cycle, trucks]);

  return (
    <>
      <div>
        <p className="kicker">Haul</p>
        <h1>Loads and cycle time</h1>
        <p>Cycle time is load, haul, dump and return. Elapsed time assumes the trucks keep rolling and nobody is waiting on a spotter.</p>
      </div>
      <Formula lines={TRUCK_FORMULA} />
      <div className="card stack">
        <TextField label="Loose volume" unit="m³" value={volume} onChange={setVolume} placeholder="50" />
        <TextField label="Truck body" unit="m³" value={truck} onChange={setTruck} />
        <TextField label="Round trip" unit="min" value={cycle} onChange={setCycle} placeholder="25" />
        <TextField label="Trucks in the circuit" value={trucks} onChange={setTrucks} inputMode="numeric" />
        <button type="button" className="btn" onClick={() => { setVolume('50'); setTruck('12'); setCycle('25'); setTrucks('2'); }}>
          Fill the worked example
        </button>
      </div>
      {showResult(result, (value) => [
        { label: 'Exact loads', value: formatFixed(value.exactLoads, 2) },
        { label: 'Loads to send', value: String(value.loads) },
        { label: 'Last load', value: `${formatNumber(value.lastLoadM3)} m³` },
        { label: 'Truck-hours', value: formatHours(value.truckHours) },
        { label: 'Elapsed', value: formatHours(value.elapsedHours) },
      ])}
    </>
  );
}

function ConcreteCalc() {
  const [shape, setShape] = useState<'pit' | 'headwall'>('pit');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [wallT, setWallT] = useState('0.15');
  const [wallH, setWallH] = useState('');
  const [base, setBase] = useState('0.20');
  const [lid, setLid] = useState('0');
  const [openL, setOpenL] = useState('0');
  const [openW, setOpenW] = useState('0');
  const [apronL, setApronL] = useState('0');
  const [apronW, setApronW] = useState('0');
  const [apronT, setApronT] = useState('0.15');
  const [wingL, setWingL] = useState('0');
  const [wingH, setWingH] = useState('0');
  const [wingT, setWingT] = useState('0.15');
  const [waste, setWaste] = useState('5');

  const result = useMemo(() => {
    const wasteFactor = (parseLooseNumber(waste) ?? NaN) / 100;
    if (!Number.isFinite(wasteFactor)) return null;
    if (shape === 'pit') {
      const values = [length, width, wallT, wallH, base, lid, openL, openW].map(parseLooseNumber);
      if (values.some((value) => value === null)) return null;
      return pitConcrete({
        externalLengthM: values[0] as number,
        externalWidthM: values[1] as number,
        wallThicknessM: values[2] as number,
        wallHeightM: values[3] as number,
        baseThicknessM: values[4] as number,
        lidThicknessM: values[5] as number,
        openingLengthM: values[6] as number,
        openingWidthM: values[7] as number,
        wasteFactor,
      });
    }
    const values = [length, wallH, wallT, apronL, apronW, apronT, wingL, wingH, wingT].map(parseLooseNumber);
    if (values.some((value) => value === null)) return null;
    return headwallConcrete({
      wallLengthM: values[0] as number,
      wallHeightM: values[1] as number,
      wallThicknessM: values[2] as number,
      apronLengthM: values[3] as number,
      apronWidthM: values[4] as number,
      apronThicknessM: values[5] as number,
      wingLengthM: values[6] as number,
      wingHeightM: values[7] as number,
      wingThicknessM: values[8] as number,
      wasteFactor,
    });
  }, [shape, length, width, wallT, wallH, base, lid, openL, openW, apronL, apronW, apronT, wingL, wingH, wingT, waste]);

  return (
    <>
      <div>
        <p className="kicker">Concrete</p>
        <h1>Pits and headwalls</h1>
        <p>External sizes. Wall volume deducts the opening inside the walls so the corners are not counted twice. A waste percentage is a rule of thumb for the order, not a spec allowance.</p>
      </div>
      <Formula lines={CONCRETE_FORMULA} />
      <div className="card stack">
        <Segmented label="Shape" value={shape} onChange={setShape} options={[{ value: 'pit', label: 'Pit' }, { value: 'headwall', label: 'Headwall' }]} />
        <TextField label={shape === 'pit' ? 'External length' : 'Wall length'} unit="m" value={length} onChange={setLength} placeholder={shape === 'pit' ? '1.8' : '2.4'} />
        {shape === 'pit' ? <TextField label="External width" unit="m" value={width} onChange={setWidth} placeholder="1.2" /> : null}
        <TextField label="Wall thickness" unit="m" value={wallT} onChange={setWallT} />
        <TextField label="Wall height" unit="m" value={wallH} onChange={setWallH} placeholder={shape === 'pit' ? '1.5' : '1.2'} />
        {shape === 'pit' ? (
          <>
            <TextField label="Base thickness" unit="m" value={base} onChange={setBase} />
            <TextField label="Lid thickness" unit="m" value={lid} onChange={setLid} hint="Use 0 if the grate sits on the walls with no slab." />
            <TextField label="Lid opening length" unit="m" value={openL} onChange={setOpenL} />
            <TextField label="Lid opening width" unit="m" value={openW} onChange={setOpenW} />
          </>
        ) : (
          <>
            <TextField label="Apron length" unit="m" value={apronL} onChange={setApronL} placeholder="2.4" />
            <TextField label="Apron width" unit="m" value={apronW} onChange={setApronW} placeholder="1.0" />
            <TextField label="Apron thickness" unit="m" value={apronT} onChange={setApronT} />
            <TextField label="Each wing length" unit="m" value={wingL} onChange={setWingL} placeholder="1.0" />
            <TextField label="Each wing height" unit="m" value={wingH} onChange={setWingH} placeholder="0.8" />
            <TextField label="Wing thickness" unit="m" value={wingT} onChange={setWingT} />
          </>
        )}
        <TextField label="Waste allowance" unit="%" value={waste} onChange={setWaste} hint="Rule of thumb. Set to 0 to see the net volume only." />
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (shape === 'pit') {
              setLength('1.8'); setWidth('1.2'); setWallT('0.15'); setWallH('1.5'); setBase('0.20'); setLid('0'); setOpenL('0'); setOpenW('0'); setWaste('5');
            } else {
              setLength('2.4'); setWallH('1.2'); setWallT('0.2'); setApronL('2.4'); setApronW('1'); setApronT('0.15'); setWingL('1'); setWingH('0.8'); setWingT('0.15'); setWaste('0');
            }
          }}
        >
          Fill the worked example
        </button>
      </div>
      {showResult(result, (value) => [
        ...value.parts.filter((part) => part.m3 > 0).map((part) => ({ label: part.label, value: `${formatFixed(part.m3, 3)} m³` })),
        { label: 'Net', value: `${formatFixed(value.netM3, 3)} m³` },
        { label: 'Order', value: `${formatFixed(value.orderM3, 3)} m³` },
      ])}
    </>
  );
}
