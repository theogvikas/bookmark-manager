// A "cursor" here is just the bookmark's createdAt timestamp + id,
// packed into a base64 string. It's opaque to the client on purpose:
// they just pass back whatever string we gave them as `endCursor`.

type CursorPayload = {
  createdAt: string;
  id: string;
};

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

export function decodeCursor(cursor: string): CursorPayload {
  try {
    const json = Buffer.from(cursor, "base64").toString("utf-8");
    const parsed = JSON.parse(json);
    if (!parsed.createdAt || !parsed.id) throw new Error("bad shape");
    return parsed as CursorPayload;
  } catch {
    throw new Error(`Invalid cursor: "${cursor}"`);
  }
}
