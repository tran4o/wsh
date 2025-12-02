export class BufferQueue {
  constructor(emitFn, pauseResumeSrc = null, maxSize = 4 * 1024 * 1024) {
    this.buf = null;
    this.processing = false;
    this.emitFn = emitFn;
    this.src = pauseResumeSrc;
    this.maxSize = maxSize;
  }

  append(chunk) {
    this.buf = this.buf ? Buffer.concat([this.buf, chunk]) : chunk;
    
    if (this.buf.length > this.maxSize && this.src?.pause) {
      this.src.pause();
    }

    if (!this.processing) {
      this.processing = true;
      this._processNext();
    }
  }

  _processNext() {
    if (!this.buf) {
      this.processing = false;
      return;
    }

    const data = this.buf;
    this.buf = null;

    this.emitFn(data, () => {
      if (this.buf) {
        this._processNext();
      } else {
        this.processing = false;
        this.src?.resume?.();
      }
    });
  }
}
