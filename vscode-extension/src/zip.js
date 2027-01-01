'use strict';
const { crc32, deflateRawSync } = require('node:zlib');

const u16 = (value) => {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value);
  return buf;
};
const u32 = (value) => {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value);
  return buf;
};

// A zip archive from [{ name, data }] (no dependencies; fixed date so the output is reproducible).
const zip = (entries) => {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const raw = Buffer.from(data);
    const packed = deflateRawSync(raw);
    const nameBuf = Buffer.from(name);
    const common = [u16(20), u16(0x0800), u16(8), u16(0), u16(0x21), u32(crc32(raw)), u32(packed.length), u32(raw.length), u16(nameBuf.length), u16(0)];
    const local = Buffer.concat([u32(0x04034b50), ...common, nameBuf, packed]);
    centrals.push(Buffer.concat([u32(0x02014b50), u16(20), ...common, u16(0), u16(0), u16(0), u32(0), u32(offset), nameBuf]));
    locals.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(central.length), u32(offset), u16(0)]);
  return Buffer.concat([...locals, central, end]);
};

module.exports = { zip };
