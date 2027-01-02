// Runs first in the room and in each of its threads. Node lets a thread choose its own options, and so its own rights: here each one gets those of the room, whatever was asked for.
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import threads from "node:worker_threads";

const Real = threads.Worker;
const { construct } = Reflect;
const env = { NODE_OPTIONS: process.env["NODE_OPTIONS"] };

function Worker(file: string | URL, options?: threads.WorkerOptions): threads.Worker {
  return construct(Real, [file, { ...options, execArgv: [], env }]) as threads.Worker;
}
Worker.prototype = Real.prototype;
// Else a thread that runs would hand out the real one.
Object.defineProperty(Real.prototype, "constructor", { value: Worker });
Object.defineProperty(threads, "Worker", { value: Worker });

// Node lets everybody end other programs, slow them down, or open them for looking in.
for (const name of ["kill", "_kill", "_debugProcess"])
  Object.defineProperty(process, name, { value: undefined });
Object.defineProperty(os, "setPriority", { value: undefined });
syncBuiltinESMExports();
