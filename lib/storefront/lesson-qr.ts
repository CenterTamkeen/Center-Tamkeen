const uuidPattern = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const uuid = new RegExp(`^${uuidPattern}$`, "i");
const redeemPath = new RegExp(`^/lesson-qr/${uuidPattern}$`, "i");

export function isQrUuid(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

export function getLessonQrReturnPath(value: unknown) {
  return typeof value === "string" && redeemPath.test(value)
    ? value
    : undefined;
}
