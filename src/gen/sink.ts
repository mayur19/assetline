import { closeSync, mkdirSync, openSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { Fingerprint } from "../util/fingerprint.js";

/**
 * Buffered line writer that splits a table into numbered chunk files and
 * keeps a fingerprint and count of every line written.
 */
export class TableSink {
  readonly fp = new Fingerprint();
  private fd = -1;
  private buf: string[] = [];
  private bufLen = 0;
  private chunk = 0;
  private inChunk = 0;
  readonly files: string[] = [];

  constructor(
    private readonly root: string,
    readonly table: string,
    private readonly ext: string,
    private readonly linesPerChunk: number,
    private readonly header: string | null,
  ) {}

  write(line: string): void {
    if (this.fd < 0 || this.inChunk >= this.linesPerChunk) this.rotate();
    this.fp.add(line);
    this.buf.push(line, "\n");
    this.bufLen += line.length + 1;
    this.inChunk++;
    if (this.bufLen > 1 << 20) this.flush();
  }

  private rotate(): void {
    this.closeFile();
    const name = `${this.table}/part-${String(this.chunk).padStart(5, "0")}.${this.ext}`;
    const path = join(this.root, name);
    mkdirSync(dirname(path), { recursive: true });
    this.fd = openSync(path, "w");
    this.files.push(name);
    this.chunk++;
    this.inChunk = 0;
    if (this.header) {
      this.buf.push(this.header, "\n");
      this.bufLen += this.header.length + 1;
    }
  }

  private flush(): void {
    if (this.fd < 0 || this.buf.length === 0) return;
    writeSync(this.fd, this.buf.join(""));
    this.buf = [];
    this.bufLen = 0;
  }

  private closeFile(): void {
    if (this.fd < 0) return;
    this.flush();
    closeSync(this.fd);
    this.fd = -1;
  }

  close(): { table: string; count: number; fingerprint: string; files: string[] } {
    if (this.fd < 0) this.rotate();
    this.closeFile();
    return { table: this.table, count: this.fp.count, fingerprint: this.fp.hex(), files: this.files };
  }
}
