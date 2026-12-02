/**
 * Order-independent fingerprint of a set of records: each record line is
 * hashed to 64 bits (two 32-bit FNV-1a lanes) and the hashes are summed
 * lane by lane modulo 2^32. Two runs that produce the same records in any order agree.
 */
export class Fingerprint {
  private lo = 0n;
  private hi = 0n;
  count = 0;

  add(line: string): void {
    let a = 0x811c9dc5;
    let b = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < line.length; i++) {
      const c = line.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul(b ^ c, 0x0100019d);
    }
    this.lo = (this.lo + BigInt(a >>> 0)) & 0xffffffffn;
    this.hi = (this.hi + BigInt(b >>> 0)) & 0xffffffffn;
    this.count++;
  }

  merge(other: Fingerprint): void {
    this.lo = (this.lo + other.lo) & 0xffffffffn;
    this.hi = (this.hi + other.hi) & 0xffffffffn;
    this.count += other.count;
  }

  hex(): string {
    return this.hi.toString(16).padStart(8, "0") + this.lo.toString(16).padStart(8, "0");
  }
}
