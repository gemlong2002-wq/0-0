import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../lib.js';
test('網址', () => {
  for (const u of ['https://www.youtube.com/watch?v=abcdefghijk&t=3','https://youtu.be/abcdefghijk?si=x','https://m.youtube.com/watch?app=x&v=abcdefghijk','https://youtube.com/shorts/abcdefghijk','abcdefghijk']) assert.equal(L.parseYouTube(u),'abcdefghijk',u);
  assert.equal(L.parseYouTube('https://example.com'),null);
  assert.equal(L.parseYouTube('rec-1766660000000'),null);
});
test('時間格式', () => { assert.equal(L.lrcTime(61.239),'[01:01.24]'); assert.equal(L.lrcTime(59.999),'[01:00.00]'); assert.equal(L.fmt(125),'2:05'); });
test('尾句被切斷時留給下一段', () => {
  const c=[{timestamp:[0,10],text:'甲'},{timestamp:[10,24],text:'乙'},{timestamp:[24,null],text:'丙'}];
  let r=L.digest(c,30,false); assert.equal(r.segs.length,2); assert.equal(r.advance,24);
  r=L.digest(c,30,true); assert.equal(r.segs.length,3); assert.equal(r.segs[2].end,30);
});
test('單句也一定會往前走', () => assert.equal(L.digest([{timestamp:[0,null],text:'甲'}],30,false).advance,30));
test('雜訊過濾不誤刪歌詞', () => {
  for (const t of ['請不吝點贊訂閱','字幕由Amara提供','♪♪','谢谢观看']) assert.ok(L.isJunk(t),t);
  for (const t of ['今天天氣很好','我想對你說謝謝','thanks for the love']) assert.ok(!L.isJunk(t),t);
});
test('長句拆分保留全部文字與時間', () => {
  const r=L.splitSegment({start:0,end:10,text:'一二三四五六七八 九十一二三四五六'},true);
  assert.equal(r.length,2); assert.equal(r[1].end,10); assert.equal(r[1].start,5);
});
test('重複上限與時間對應', () => {
  const a=[]; for(let i=0;i<9;i++) L.pushLine(a,{t:i,text:'啦'}); assert.equal(a.length,4);
  assert.equal(L.mapTime([{a:0,v:0},{a:10,v:60}],12),62); assert.equal(L.mapTime([],3),3);
});
test('去掉音符與音樂標記', () => assert.deepEqual(L.digest([{timestamp:[0,3],text:'♪ hello ♪'},{timestamp:[3,9],text:'[music]'}],30,true).segs.map(s=>s.text),['hello']));
test('接縫：從最後一句結束處接著聽', () => {
  assert.equal(L.digest([{timestamp:[0,10],text:'a'},{timestamp:[10,26],text:'b'}],30,false).advance,26);
  const r=L.digest([{timestamp:[0,10],text:'a'},{timestamp:[24,29.5],text:'b'}],30,false); assert.equal(r.advance,24); assert.equal(r.segs.length,1);
});
test('找出空白與被拉長的句子', () => {
  assert.deepEqual(L.findGaps([{start:0,end:4,text:'one two three'},{start:15,end:19,text:'four five six'}],20),[[4,15]]);
  assert.equal(L.findGaps([{start:0,end:30,text:'one two'}],30).length,1);
});
test('重聽只補新句子', async () => {
  const f=await L.fillGaps([{start:0,end:4,text:'one two three'},{start:15,end:19,text:'four five six'}],19,async()=>[{timestamp:[0,1],text:'three'},{timestamp:[2,6],text:'new words here'},{timestamp:[6,8],text:'Thank you.'}]);
  assert.deepEqual(f.map(x=>[x.start,x.text]),[[6,'new words here']]);
});
test('降取樣：長度、音量、高頻濾除、接縫連續', () => {
  const run=(f,rate,chunk)=>{const o=[],r=new L.Resampler(rate,b=>o.push(...b));for(let i=0;i<rate*2;i+=chunk)r.push(Float32Array.from({length:chunk},(_,k)=>Math.sin(2*Math.PI*f*(i+k)/rate)));return o;};
  for (const rate of [44100,48000]) {
    const a=run(1000,rate,441), b=run(1000,rate,1024);
    assert.ok(Math.abs(a.length-32000)<=3200); assert.ok(Math.abs(L.rms(a)-0.707)<0.01);
    for(let i=0;i<Math.min(a.length,b.length);i++) assert.ok(Math.abs(a[i]-b[i])<1e-4);
    assert.ok(L.rms(run(12000,rate,480).slice(1600))<0.02);
  }
});

test('重寫後的空白處用舊歌詞補，已有的不重複', () => {
  const fresh = [{ t: 10, text: 'first line here' }, { t: 40, text: 'second line here' }];
  const old = [{ t: 9.5, text: 'First line' }, { t: 25, text: 'only the old one heard this' }, { t: 41, text: 'wrong words now' }];
  assert.deepEqual(L.keepOld(fresh, old).map(l => l.t), [10, 25, 40]);
  assert.deepEqual(L.keepOld(fresh, []), fresh);
});
