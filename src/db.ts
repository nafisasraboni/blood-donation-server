import { AsyncLocalStorage } from "node:async_hooks";
import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";

export type DatabaseContext = { db: Db; client: MongoClient };

const requestContext = new AsyncLocalStorage<DatabaseContext>();

let nodeClient: MongoClient | null = null;

function getNodeDb(): Db {
  if (!nodeClient) {
    nodeClient = new MongoClient(env.mongodbUri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
  }
  // MongoClient.db() is synchronous and lazy; the driver connects on first operation.
  return nodeClient.db();
}

export function hasRequestContext(): boolean {
  return requestContext.getStore() !== undefined;
}

export function getDb(): Db {
  const context = requestContext.getStore();
  return context?.db ?? getNodeDb();
}

export function createRequestClient(): MongoClient {
  return new MongoClient(env.mongodbUri, {
    maxPoolSize: 2,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 7000,
    connectTimeoutMS: 7000,
    socketTimeoutMS: 20000,
  });
}

export function runWithDatabase<T>(context: DatabaseContext, operation: () => Promise<T> | T): Promise<T> {
  return Promise.resolve(requestContext.run(context, operation));
}

export const usersCollection = () => getDb().collection("user");
export const sessionsCollection = () => getDb().collection("session");
export const donationRequestsCollection = () => getDb().collection("donationrequests");
export const fundingsCollection = () => getDb().collection("fundings");

let indexesReady: Promise<void> | null = null;

export function ensureIndexes(): Promise<void> {
  if (indexesReady) return indexesReady;
  const db = getDb();
  indexesReady = Promise.all([
    db.collection("donationrequests").createIndex({ requesterId: 1, createdAt: -1 }),
    db.collection("donationrequests").createIndex({ status: 1, createdAt: -1 }),
    db.collection("fundings").createIndex({ tranId: 1 }, { unique: true }),
    db.collection("fundings").createIndex({ status: 1, createdAt: -1 }),
    db.collection("user").createIndex({ role: 1, status: 1, bloodGroup: 1, district: 1, upazila: 1 }),
  ])
    .then(() => undefined)
    .catch((error) => {
      indexesReady = null;
      console.warn("Database index setup was skipped:", error instanceof Error ? error.message : error);
    });
  return indexesReady;
}
