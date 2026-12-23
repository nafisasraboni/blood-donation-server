import { MongoClient, Db } from "mongodb";
import { env } from "./env.js";

const client = new MongoClient(env.mongodbUri);

await client.connect();
await client.db().command({ ping: 1 });

export const db: Db = client.db();
export const mongoClient = client;

export const usersCollection = () => db.collection("user");
export const donationRequestsCollection = () => db.collection("donationrequests");
export const fundingsCollection = () => db.collection("fundings");
