/**
 * Every unfinished piece of Assetline throws this error. The task ID points
 * at the entry in docs/TASKS.md that covers the missing work.
 */
export class NotImplementedError extends Error {
  readonly taskId: string;

  constructor(taskId: string, what: string) {
    super(`not implemented: ${what} (${taskId})`);
    this.name = "NotImplementedError";
    this.taskId = taskId;
  }
}

export function notImplemented(taskId: string, what: string): never {
  throw new NotImplementedError(taskId, what);
}

export function isNotImplemented(err: unknown): err is NotImplementedError {
  return err instanceof NotImplementedError;
}
