import type { Drawing } from "../../src/types/drawing";

export const legacy: Drawing = {
  id: "legacy-fib",
  tool: "fib",
  color: "#2962ff",
  lineWidth: 1.5,
  points: [
    { time: 10, price: 100 },
    { time: 20, price: 120 },
  ],
};
