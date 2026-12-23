import { MongoClient, Db } from "mongodb";
import { env } from "./env.js";

const client = new MongoClient(env.mongodbUri);

await client.connect();
await client.db().command({ ping: 1 });

export const db: Db = client.db();
export const mongoClient = client;

export const usersCollection = () => db.collection("user");
export const sessionsCollection = () => db.collection("session");
export const donationRequestsCollection = () => db.collection("donationrequests");
export const fundingsCollection = () => db.collection("fundings");

await Promise.all([
  donationRequestsCollection().createIndex({ requesterId: 1, createdAt: -1 }),
  donationRequestsCollection().createIndex({ status: 1, createdAt: -1 }),
  fundingsCollection().createIndex({ tranId: 1 }, { unique: true }),
  fundingsCollection().createIndex({ status: 1, createdAt: -1 }),
  usersCollection().createIndex({ role: 1, status: 1, bloodGroup: 1, district: 1, upazila: 1 }),
]).catch((error) => {
  console.warn("Database index setup was skipped:", error instanceof Error ? error.message : error);
});
