let seq = 0;

export const queueEmit = (socket, event, data = {}, onDone) => {
  if (!socket._emitQueue) {
    socket._emitQueue = [];
    socket._emitting = false;
  }

  data.seq = seq++;
  socket._emitQueue.push({ event, data, onDone });

  if (socket._emitting) return;
  
  socket._emitting = true;
  processNext();

  function processNext() {
    const item = socket._emitQueue.shift();
    if (!item) {
      socket._emitting = false;
      return;
    }

    socket.emit(item.event, item.data, () => {
      item.onDone?.();
      processNext();
    });
  }
};
