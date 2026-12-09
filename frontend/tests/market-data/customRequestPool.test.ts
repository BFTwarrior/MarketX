import assert from "node:assert/strict";
import test from "node:test";
import { CustomRequestPool } from "../../src/services/market-data/customRequestPool";
import { getCustomSourceHealth, setCustomSourceHealth, forgetCustomSourceHealth } from "../../src/services/market-data/customSourceHealth";

test("custom requests share a concurrency ceiling and queued cancellation never starts HTTP", async () => {
  const pool=new CustomRequestPool(2);
  let active=0,peak=0,started=0;
  const releases:Array<()=>void>=[];
  const work=()=>new Promise<number>(resolve=>{started++;active++;peak=Math.max(peak,active);releases.push(()=>{active--;resolve(1);});});
  const a=pool.run(work),b=pool.run(work);
  const controller=new AbortController();
  const canceled=pool.run(work,controller.signal);
  const rejection=assert.rejects(canceled,/取消/);
  controller.abort();
  const d=pool.run(work);
  await new Promise(setImmediate);
  assert.equal(started,2);
  releases.shift()!();
  await new Promise(setImmediate);
  assert.equal(started,3);
  while(releases.length)releases.shift()!();
  assert.deepEqual(await Promise.all([a,b,d]),[1,1,1]);
  await rejection;
  assert.equal(peak,2);
});

test("source health failures stay isolated by source ID", () => {
  try {
    setCustomSourceHealth("a","connected");
    setCustomSourceHealth("b","error","B offline");
    assert.equal(getCustomSourceHealth().a.status,"connected");
    assert.equal(getCustomSourceHealth().b.error,"B offline");
    forgetCustomSourceHealth("b");
    assert.equal(getCustomSourceHealth().b,undefined);
    assert.equal(getCustomSourceHealth().a.status,"connected");
  } finally { forgetCustomSourceHealth("a");forgetCustomSourceHealth("b"); }
});
