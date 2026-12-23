import { ObjectId } from "mongodb";

export function parseObjectId(value: unknown): ObjectId | null {
  if (typeof value !== "string" || !/^[0-9a-fA-F]{24}$/.test(value)) return null;
  return new ObjectId(value);
}
