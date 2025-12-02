const globalQueue = { tasks: [], running: false };

export const queueTask = (fn, queue = globalQueue) => {
  if (!queue.tasks) {
    queue.tasks = [];
    queue.running = false;
  }

  queue.tasks.push(fn);

  if (queue.running) return;

  queue.running = true;
  processNext();

  function processNext() {
    const task = queue.tasks.shift();
    if (!task) {
      queue.running = false;
      return;
    }
    task(processNext);
  }
};
