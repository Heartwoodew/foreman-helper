import { describe, expect, it } from 'vitest';
import { chunkString, joinChunks } from './chunks.ts';
import { parseCal, parseDxf, parseJxl, parseLandXml, parsePointList, summarise } from './trimble.ts';

describe('Trimble folder import', () => {
  it('reads northing-first and easting-first lists, on MGA and on the local grid', () => {
    const north = parsePointList('p.csv', 'P,N,E,Z,Code\n1,6932255.974,498655.790,46.2,MH\n', 'csv');
    expect(Math.hypot((north.points[0]?.n ?? 0) - 32255.974, (north.points[0]?.e ?? 0) - 8655.79)).toBeGreaterThan(0.5);
    expect(Math.hypot((north.points[0]?.n ?? 0) - 32255.974, (north.points[0]?.e ?? 0) - 8655.79)).toBeLessThan(1.5);
    expect(north.points[0]?.mgaN).toBeCloseTo(6932255.974, 2);
    const east = parsePointList('p.txt', 'P,E,N,Z,Code\n2,8654.010,32300.598,45.1,FI\n', 'txt');
    expect(east.points[0]?.e).toBeCloseTo(8654.01, 2);
    expect(east.points[0]?.n).toBeCloseTo(32300.598, 2);
    expect(east.note).toContain('Arcos local');
  });

  it('groups DXF linework by layer', () => {
    const dxf = `0
SECTION
2
ENTITIES
0
LINE
8
STORM
10
8650
20
32300
30
0
11
8660
21
32310
31
0
0
POINT
8
PITS
10
8655
20
32305
30
1
0
ENDSEC
0
EOF
`;
    const parsed = parseDxf('site.dxf', dxf);
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0]?.layer).toBe('STORM');
    expect(parsed.points[0]?.layer).toBe('PITS');
    expect(parsed.points[0]?.e).toBeCloseTo(8655, 2);
  });

  it('reads a LandXML surface, a pipe and a job file', () => {
    const xml = `<LandXML><Surfaces><Surface name="FG"><Definition><Pnts><P id="1">32300.0 8650.0 46.0</P></Pnts></Definition></Surface></Surfaces><PipeNetworks><PipeNetwork><Pipe name="SW1"></Pipe></PipeNetwork></PipeNetworks></LandXML>`;
    const land = parseLandXml('site.xml', xml);
    expect(land.surfaces).toBe(1);
    expect(land.pipes).toBe(1);
    expect(land.points[0]?.n).toBeCloseTo(32300, 1);
    const jxl = `<JobFile><Point><Name>A1</Name><Code>MH</Code><Grid><North>32310.5</North><East>8660.25</East><Elevation>44.2</Elevation></Grid></Point></JobFile>`;
    const job = parseJxl('job.jxl', jxl);
    expect(job.points[0]).toMatchObject({ name: 'A1', code: 'MH' });
    expect(job.points[0]?.e).toBeCloseTo(8660.25, 2);
    const cal = parseCal('site.cal', '1 32300.0 8650.0 46.0 32301.0 8651.0 46.1\n');
    expect(cal.points.length).toBeGreaterThan(0);
    const summary = summarise([land, job, cal]);
    expect(summary.points).toBeGreaterThan(1);
    expect(summary.surfaces).toBe(1);
    expect(summary.pipes).toBe(1);
  });

  it('notes a binary calibration and rejoins chunks', () => {
    const binary = parseCal('site.cal', 'CAL\u0000\u0001\u0002'.repeat(40));
    expect(binary.note).toMatch(/binary/i);
    const parts = chunkString('abcdefghij', 3);
    expect(parts).toEqual(['abc', 'def', 'ghi', 'j']);
    expect(joinChunks(parts)).toBe('abcdefghij');
  });
});
