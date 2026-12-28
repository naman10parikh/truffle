// server-exit.test.ts: when stdin closes, the server stays until its last answer has left the pipe.

import { it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";

it("does not exit while an answer is still being written", async () => {
  const stdin = Object.assign(new EventEmitter(), { setEncoding() {}, resume() {}, pause() {} });
  vi.spyOn(process, "stdin", "get").mockReturnValue(stdin as unknown as typeof process.stdin);
  const exit = vi.spyOn(process, "exit").mockReturnValue(undefined as never);
  const sent: Array<() => void> = []; // a slow pipe: a write is done only when its callback runs
  vi.spyOn(process.stdout, "write").mockImplementation(((_text: string, done?: () => void) => sent.push(() => done?.()) > 0) as never);
  await import("./server.js");

  stdin.emit("data", '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n');
  stdin.emit("end");
  await new Promise(setImmediate);
  expect(sent.length).toBeGreaterThan(0);
  expect(exit).not.toHaveBeenCalled();

  sent.forEach((finish) => finish());
  expect(exit).toHaveBeenCalledWith(0);
});
