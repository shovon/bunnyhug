// Generic helper: runs tasks one at a time, in the order they were given. Knows nothing of the collection.
// The writes of one server run through it, so concurrent requests cannot lose each other's changes.
let queue: Promise<unknown> = Promise.resolve()

export function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task)
  queue = run.catch(() => undefined)
  return run
}
