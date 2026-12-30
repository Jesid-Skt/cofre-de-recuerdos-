import mongoose from "mongoose";
import { env } from "./env.js";
import { Envelope, Event, Favorite, Guest, Invitation, MediaAsset, User } from "../modules/models.js";

export async function connectDatabase(): Promise<void> {
  const dbName = env.MONGODB_DB_NAME || "cofre_recuerdos";

  await mongoose.connect(env.MONGODB_URI, {
    autoIndex: env.NODE_ENV !== "production",
    dbName
  });

  await Promise.all([
    User.createIndexes(),
    Event.createIndexes(),
    Invitation.createIndexes(),
    Guest.createIndexes(),
    MediaAsset.createIndexes(),
    Envelope.createIndexes(),
    Favorite.createIndexes()
  ]);

  console.info("MongoDB connected", {
    database: mongoose.connection.name,
    eventsCollection: Event.collection.collectionName
  });
}
