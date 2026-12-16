import { Readable } from "node:stream";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { spec } from "node:test/reporters";

const retired = JSON.parse(readFileSync(new URL("./retiredTests.json", import.meta.url), "utf8"));

export function skipAudit() {
  const remaining = new Set(retired.map(item => JSON.stringify(item)));
  return ({ file, name, skip, todo }) => {
    if (!skip && !todo) return;
    const path = relative("tests", file ?? "").replaceAll("\\", "/");
    if (todo || !remaining.delete(JSON.stringify([path, name, skip]))) {
      throw Error("Unexpected skipped or pending test in " + path + ": " + name);
    }
  };
}

export default async function* verifiedReporter(events) {
  const verify = skipAudit();
  async function* checked() {
    for await (const event of events) {
      if (event.type === "test:pass") verify(event.data);
      yield event;
    }
  }
  yield* Readable.from(checked()).compose(spec());
}
