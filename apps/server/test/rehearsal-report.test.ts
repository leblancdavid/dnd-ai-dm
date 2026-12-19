import assert from "node:assert/strict";
import test from "node:test";
import {rehearsalReport} from "../src/rehearsal-report";

test("a justified defeat counts; repairs, voluntary exits and absent tables remain visible",()=>{
  const row={id:"a",ending:"defeat",justified:true,minutes:55,repairs:0,
    seats:[{turn:true,enjoyment:5},{turn:false,enjoyment:null}]};
  const report=rehearsalReport(["a","b","c","d","e"],[row,{...row,id:"b",ending:"completed",repairs:1},
    {...row,id:"c",ending:"voluntary-exit"},{...row,id:"d",repairs:null}]);
  assert.equal(report.rate,0.2);
  assert.deepEqual(report.tables.map(t=>t.outcome),["justified-without-repair","needs-review","voluntary-exit","unknown","missing"]);
  assert.equal(report.missedTurns,4);
  assert.equal(report.ratings,4);
  assert.equal(report.meanEnjoyment,5);
  assert.throws(()=>rehearsalReport(["a"],[row,row]));
  assert.throws(()=>rehearsalReport(["b"],[row]));
  assert.equal(rehearsalReport(["a"],[]).meanEnjoyment,null);
});
