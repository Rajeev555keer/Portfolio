import { crc32 } from "node:zlib";

// Single ordinary text entry with a predictable byte count for storage mocks.
export function exampleZip(size = 150, name = "readme.txt", mode = 0o100644) {
  const path = Buffer.from(name);
  const text = Buffer.alloc(size - 98 - 2 * path.length, 65);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(crc32(text), 14);
  local.writeUInt32LE(text.length, 18);
  local.writeUInt32LE(text.length, 22);
  local.writeUInt16LE(path.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50);
  central.writeUInt16LE(0x0314, 4);
  local.copy(central, 6, 4, 30);
  central.writeUInt32LE(mode * 65536, 38);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + path.length, 12);
  end.writeUInt32LE(local.length + path.length + text.length, 16);
  return Buffer.concat([local, path, text, central, path, end]);
}
