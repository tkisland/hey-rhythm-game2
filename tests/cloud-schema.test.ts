import { expect, it } from 'vitest';
import { parseCloudConfig } from '../src/cloud-schema';
import { applyChartTiming, chartTimingSource, timedChartRankingKey, timingNanoseconds } from '../src/chart-timing';
import { parseCloudTiming, timingData } from '../src/cloud-timing';
import { DEFAULT_SONG } from '../src/songs';
import type { Chart } from '../src/chart';

const chart: Chart = {
  videoId:DEFAULT_SONG.videoId,title:DEFAULT_SONG.title,bpm:120,
  midiOrigin:11,beatOrigin:11.5,startTime:12,
  tempoChanges:[{time:13,bpm:150}],
  notes:[{id:1,type:'hold',gimmick:'slide',lane:0,time:12,sourceTime:12.01,endTime:14,sourceEndTime:14.01,path:[{time:13,lane:3}]}],
};

it('accepts only the required public Web SDK configuration fields', () => {
  const config = {apiKey:'public-web-key',authDomain:'sample-project.firebaseapp.com',projectId:'sample-project',appId:'1:123:web:abc'};
  expect(parseCloudConfig(JSON.stringify({...config,private_key:'never include this'}))).toEqual(config);
  expect(parseCloudConfig(null)).toBeNull();
  expect(parseCloudConfig('')).toBeNull();
  for (const invalid of [{...config,authDomain:'https://example.com/path'},{...config,projectId:'../other-project'},{...config,apiKey:''}]) {
    expect(() => parseCloudConfig(invalid)).toThrow();
  }
});

it('shifts the entire chart from the original MIDI position using its exact time fields', () => {
  const shifted = applyChartTiming(chart,timingNanoseconds(11.125));
  expect(shifted).toEqual({
    ...chart,midiOrigin:11.125,beatOrigin:11.625,startTime:12.125,
    tempoChanges:[{time:13.125,bpm:150}],
    notes:[{...chart.notes[0],time:12.125,sourceTime:12.135,endTime:14.125,sourceEndTime:14.135,path:[{time:13.125,lane:3}]}],
  });
  expect(applyChartTiming(chart,timingNanoseconds(11))).toBe(chart);
  expect(() => applyChartTiming(chart,timingNanoseconds(7199))).toThrow();
  expect(() => applyChartTiming({...chart,notes:[{...chart.notes[0],time:0.5}]},timingNanoseconds(10))).toThrow();
  expect(() => applyChartTiming(chart,1.5)).toThrow();
});

it('validates the timing record, rejects earlier MIDI versions and preserves the unadjusted ranking key',async()=>{
  const source = await chartTimingSource(DEFAULT_SONG.id,chart);
  const updated = await chartTimingSource(DEFAULT_SONG.id,{...chart,notes:[{...chart.notes[0],lane:1}]});
  const originNs = timingNanoseconds(11.125);
  const data = {...timingData(source,'normal',originNs),revision:1};
  expect(JSON.parse(data.json)).toEqual({originNs});
  expect(parseCloudTiming(data,source,'normal')).toMatchObject({originNs,revision:1,chart:{startTime:12.125}});
  expect(() => parseCloudTiming(data,updated,'normal')).toThrow();
  for (const invalid of [{...data,videoId:'abcdefghijk'},{...data,revision:0},{...data,noteCount:2},
    {...data,songId:DEFAULT_SONG.id},{...data,json:source.json},{...data,json:'{"originNs":null}'},
    {...data,json:'{"originNs":-1}'},{...data,revision:Number.MAX_SAFE_INTEGER+1}]) {
    expect(() => parseCloudTiming(invalid,source,'normal')).toThrow();
  }
  expect(timedChartRankingKey(source,timingNanoseconds(11))).toBe(source.json);
  expect(timedChartRankingKey(source,originNs)).not.toBe(timedChartRankingKey(updated,originNs));
});
