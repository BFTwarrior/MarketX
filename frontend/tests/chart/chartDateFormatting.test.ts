import assert from "node:assert/strict";
import test from "node:test";
import type { UTCTimestamp } from "lightweight-charts";
import { makeTimeFormatter, makeTickMarkFormatter } from "../../src/components/chart/chartTheme";

test("makeTimeFormatter formats intraday floating crosshair tooltip correctly for all six languages", () => {
  const ts = 1791711600; // 2026-10-11T09:40:00Z -> in Asia/Shanghai (UTC+8) it is 17:40
  const tz = "Asia/Shanghai";

  const zhFormatter = makeTimeFormatter("15m", tz, "zh");
  assert.equal(zhFormatter(ts), "周日 2026-10-11  17:40");
  assert.equal(zhFormatter(Date.parse("2026-12-11T16:00:00Z") / 1000), "周六 2026-12-12  00:00");

  const zhTwFormatter = makeTimeFormatter("15m", tz, "zh-TW");
  assert.equal(zhTwFormatter(ts), "10月11日  17:40");

  assert.equal(makeTimeFormatter("15m", tz, "ko")(ts), "10월 11일  17:40");

  const jaFormatter = makeTimeFormatter("15m", tz, "ja");
  assert.equal(jaFormatter(ts), "10月11日  17:40");

  const viFormatter = makeTimeFormatter("15m", tz, "vi");
  assert.equal(viFormatter(ts), "11 thg 10  17:40");

  const enFormatter = makeTimeFormatter("15m", tz, "en");
  assert.equal(enFormatter(ts), "11 Oct  17:40");
});

test("makeTimeFormatter formats daily crosshair tooltip correctly for all six languages", () => {
  const ts = 1791711600;
  const tz = "Asia/Shanghai";

  const zhFormatter = makeTimeFormatter("1D", tz, "zh");
  assert.equal(zhFormatter(ts), "2026年10月11日");

  const zhTwFormatter = makeTimeFormatter("1D", tz, "zh-TW");
  assert.equal(zhTwFormatter(ts), "2026年10月11日");

  assert.equal(makeTimeFormatter("1D", tz, "ko")(ts), "2026년 10월 11일");

  const jaFormatter = makeTimeFormatter("1D", tz, "ja");
  assert.equal(jaFormatter(ts), "2026年10月11日");

  const viFormatter = makeTimeFormatter("1D", tz, "vi");
  assert.equal(viFormatter(ts), "11 thg 10, 2026");

  const enFormatter = makeTimeFormatter("1D", tz, "en");
  assert.equal(enFormatter(ts), "11 Oct '26");
});

test("makeTickMarkFormatter formats time scale tick marks correctly for all six languages", () => {
  const ts = 1791711600 as UTCTimestamp;
  const tz = "Asia/Shanghai";

  // TradingView's axis contract (measured from cn.tradingview.com screenshots):
  //   Year -> plain `2023`   Month -> localized name for October   DayOfMonth -> plain `24`   Time -> `17:40`
  // The year/day suffixes are deliberately absent: Lightweight Charts sizes the tick
  // interval from the widest label, so extra suffixes thin out both the ticks and
  // the vertical grid lines drawn at them.

  // zh (Simplified Chinese)
  const zhTick = makeTickMarkFormatter(tz, "zh");
  assert.equal(zhTick(ts, 0, "zh-CN"), "2026"); // Year: plain, no year
  assert.equal(zhTick(ts, 1, "zh-CN"), "10月"); // Month
  assert.equal(zhTick(ts, 2, "zh-CN"), "11");   // Day of month: plain, no day
  assert.equal(zhTick(ts, 3, "zh-CN"), "17:40"); // Time
  assert.equal(zhTick(ts, 4, "zh-CN"), "17:40:00"); // Time with seconds

  // zh-TW (Traditional Chinese)
  const zhTwTick = makeTickMarkFormatter(tz, "zh-TW");
  assert.equal(zhTwTick(ts, 0, "zh-TW"), "2026");
  assert.equal(zhTwTick(ts, 1, "zh-TW"), "10月");
  assert.equal(zhTwTick(ts, 2, "zh-TW"), "11");
  assert.equal(zhTwTick(ts, 3, "zh-TW"), "17:40");

  assert.equal(makeTickMarkFormatter(tz, "ko")(ts, 1, "ko-KR"), "10월");

  // ja (Japanese)
  const jaTick = makeTickMarkFormatter(tz, "ja");
  assert.equal(jaTick(ts, 0, "ja-JP"), "2026");
  assert.equal(jaTick(ts, 1, "ja-JP"), "10月");
  assert.equal(jaTick(ts, 2, "ja-JP"), "11");
  assert.equal(jaTick(ts, 3, "ja-JP"), "17:40");

  // vi (Vietnamese)
  const viTick = makeTickMarkFormatter(tz, "vi");
  assert.equal(viTick(ts, 0, "vi-VN"), "2026");
  assert.equal(viTick(ts, 1, "vi-VN"), "thg 10");
  assert.equal(viTick(ts, 2, "vi-VN"), "11");
  assert.equal(viTick(ts, 3, "vi-VN"), "17:40");

  // en (English)
  const enTick = makeTickMarkFormatter(tz, "en");
  assert.equal(enTick(ts, 0, "en-US"), "2026");
  assert.equal(enTick(ts, 1, "en-US"), "Oct");
  assert.equal(enTick(ts, 2, "en-US"), "11");
  assert.equal(enTick(ts, 3, "en-US"), "17:40");
});
