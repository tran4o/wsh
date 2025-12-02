// Shared utilities for wsh

export const EVENT = {
  CLIENT_REGISTER: 'client-register',
  CLIENT_DATA: 'client-data',
  CLIENT_DISCONNECT: 'client-disconnect',
  WSH_CONNECT: 'wsh-connect',
  WSH_DATA: 'wsh-data',
  WSH_DISCONNECT: 'wsh-disconnect',
};

// Queue manager for ordered emission
export class EmitQueue {
  #queue = [];
  #processing = false;
  #seq = 0;

  emit(socket, event, data = {}, done) {
    this.#queue.push({ socket, event, data: { ...data, seq: this.#seq++ }, done });
    if (!this.#processing) this.#process();
  }

  #process = () => {
    const item = this.#queue.shift();
    if (!item) return this.#processing = false;
    
    this.#processing = true;
    item.socket.emit(item.event, item.data, () => {
      item.done?.();
      this.#process();
    });
  };
}

// Buffer accumulator with backpressure
export class BufferQueue {
  #buf = null;
  #processing = false;
  #emit;
  #src;
  #max;

  constructor(emitFn, src = null, maxSize = 4 * 1024 * 1024) {
    this.#emit = emitFn;
    this.#src = src;
    this.#max = maxSize;
  }

  append(chunk) {
    this.#buf = this.#buf ? Buffer.concat([this.#buf, chunk]) : chunk;
    if (this.#buf.length > this.#max && this.#src?.pause) this.#src.pause();
    if (!this.#processing) {
      this.#processing = true;
      this.#process();
    }
  }

  #process = () => {
    if (!this.#buf) return this.#processing = false;
    
    const data = this.#buf;
    this.#buf = null;
    this.#emit(data, () => {
      if (this.#buf) this.#process();
      else {
        this.#processing = false;
        this.#src?.resume?.();
      }
    });
  };
}
