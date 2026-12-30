/** 讀 numpy 存的 .npz：它就是一個 zip，裡面每個 .npy 是一個數列。 */
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

export interface Table {
  readonly shape: readonly number[];
  readonly values: Float32Array | Float64Array | Uint8Array;
}

const END_OF_ZIP = 0x06054b50;
const DEFLATED = 8;

export function readNpz(file: string): ReadonlyMap<string, Table> {
  const zip = readFileSync(file);
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || zip.readUInt32LE(end) !== END_OF_ZIP) throw new Error(`${file} 不是 .npz`);
  const tables = new Map<string, Table>();
  let entry = zip.readUInt32LE(end + 16);
  for (let count = zip.readUInt16LE(end + 10); count > 0; count--) {
    const [method, size] = [zip.readUInt16LE(entry + 10), zip.readUInt32LE(entry + 20)];
    const [name, extra, comment] = [28, 30, 32].map((at) => zip.readUInt16LE(entry + at)) as [number, number, number];
    const header = zip.readUInt32LE(entry + 42);
    const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
    const packed = zip.subarray(start, start + size);
    tables.set(zip.toString('utf8', entry + 46, entry + 46 + name).replace(/\.npy$/, ''), readNpy(method === DEFLATED ? inflateRawSync(packed) : packed));
    entry += 46 + name + extra + comment;
  }
  return tables;
}

function readNpy(data: Buffer): Table {
  const wide = data[6]! >= 2; // 第 2 版之後，標頭的長度用 4 個位元組
  const from = wide ? 12 : 10;
  const body = from + (wide ? data.readUInt32LE(8) : data.readUInt16LE(8));
  const header = data.toString('latin1', from, body);
  const type = /'descr': '([^']+)'/.exec(header)?.[1];
  const shape = (/'shape': \(([^)]*)\)/.exec(header)?.[1] ?? '').split(',').filter((size) => size.trim()).map(Number);
  if (header.includes("'fortran_order': True")) throw new Error('不支援 Fortran 的排列順序');
  const bytes = Uint8Array.from(data.subarray(body)).buffer; // 複製一份，位置才會對齊
  if (type === '<f4') return { shape, values: new Float32Array(bytes) };
  if (type === '<f8') return { shape, values: new Float64Array(bytes) };
  if (type === '|b1' || type === '|u1') return { shape, values: new Uint8Array(bytes) };
  throw new Error(`不支援的數字格式：${type}`);
}
