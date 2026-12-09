import test from "node:test";
import assert from "node:assert/strict";
import { connectionBadgeLabel } from "../../src/components/toolbar/connectionBadgeModel";

test("market status labels distinguish connected from connecting without legacy DOM translation",()=>{
  assert.equal(connectionBadgeLabel("connected","Connected","zh-CN"),"已连接");
  assert.equal(connectionBadgeLabel("connecting","Connecting","zh-CN"),"正在连接");
  assert.equal(connectionBadgeLabel("error","Error","zh-CN"),"连接失败");
  assert.equal(connectionBadgeLabel("connected","Connected","zh-TW"),"已連線");
  assert.equal(connectionBadgeLabel("connected","Connected","en"),"Connected");
});
