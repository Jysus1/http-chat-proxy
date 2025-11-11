// Serialización básica de Strings e ints de Java
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type NodeBuffer = any;

// Serializa un String de Java
export function serializeJavaString(str: string): NodeBuffer {
  // @ts-ignore
  const Buffer = globalThis.Buffer || require("buffer").Buffer;
  const utf8Bytes = Buffer.from(str, "utf8");
  const length = utf8Bytes.length;
  
  const buffer = Buffer.alloc(6 + length);
  let offset = 0;
  
  buffer.writeUInt16BE(0xACED, offset);
  offset += 2;
  
  buffer.writeUInt16BE(0x0005, offset);
  offset += 2;
  
  buffer.writeUInt8(0x74, offset);
  offset += 1;
  
  buffer.writeUInt16BE(length, offset);
  offset += 2;
  
  utf8Bytes.copy(buffer, offset);
  
  return buffer;
}

// Serializa un int de Java
export function serializeJavaInt(value: number): NodeBuffer {
  // @ts-ignore
  const Buffer = globalThis.Buffer || require("buffer").Buffer;
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(value, 0);
  return buffer;
}

// Deserializa un String de Java (simplificado)
export function deserializeJavaString(buffer: NodeBuffer): string {
  let offset = 4;
  
  if (buffer[offset] !== 0x74) {
    return buffer.toString("utf8");
  }
  offset += 1;
  
  const length = buffer.readUInt16BE(offset);
  offset += 2;
  
  return buffer.subarray(offset, offset + length).toString("utf8");
}

