import mongoose, { Schema } from "mongoose";
import { envelopeDesignSchema } from "@cofre/shared";

const membershipSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
  role: { type: String, enum: ["owner", "collaborator"], required: true }
}, { _id: false });

export const User = mongoose.model("User", new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  memberships: { type: [membershipSchema], default: [] }
}, { timestamps: true }));

const eventSettingsSchema = new Schema({
  timezone: { type: String, default: "America/Bogota" },
  unlockAt: { type: Date },
  allowEarlyOpenForOwner: { type: Boolean, default: false }
}, { _id: false });

const eventSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  slug: { type: String, trim: true, lowercase: true },
  guestInviteTokenHash: { type: String, select: false },
  guestInviteGuestId: { type: Schema.Types.ObjectId, ref: "Guest" },
  chestAccessTokenHash: { type: String, select: false },
  coupleNames: { type: String, required: true, trim: true, maxlength: 120 },
  date: { type: Date, required: true },
  settings: { type: eventSettingsSchema, default: () => ({}) },
  welcomeMessage: { type: String, default: "", maxlength: 1000 },
  createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
eventSchema.index({ slug: 1 }, { unique: true, sparse: true });
eventSchema.index({ guestInviteTokenHash: 1 }, { unique: true, sparse: true });
eventSchema.index({ chestAccessTokenHash: 1 }, { unique: true, sparse: true });
export const Event = mongoose.model("Event", eventSchema);

export const Invitation = mongoose.model("Invitation", new Schema({
  eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true, index: true },
  guestName: { type: String, required: true, trim: true, maxlength: 120 },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date },
  revokedAt: { type: Date },
  guestId: { type: Schema.Types.ObjectId, ref: "Guest", required: true }
}, { timestamps: true }));

const guestSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  isGeneralInvite: { type: Boolean, default: false }
}, { timestamps: true });
guestSchema.index({ eventId: 1 });
guestSchema.index(
  { eventId: 1, isGeneralInvite: 1 },
  { unique: true, partialFilterExpression: { isGeneralInvite: true } }
);
export const Guest = mongoose.model("Guest", guestSchema);

const mediaAssetSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, required: true, index: true },
  guestId: { type: Schema.Types.ObjectId, required: true },
  publicId: { type: String, required: true, unique: true },
  resourceType: { type: String, enum: ["image", "video"], required: true },
  format: { type: String },
  bytes: { type: Number },
  duration: { type: Number },
  expiresAt: { type: Date },
  status: { type: String, enum: ["pending", "ready"], default: "pending" }
}, { timestamps: true });
mediaAssetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });
export const MediaAsset = mongoose.model("MediaAsset", mediaAssetSchema);

const envelopeSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, required: true },
  guestId: { type: Schema.Types.ObjectId, required: true },
  guestName: { type: String, required: true },
  operationId: { type: String, required: true },
  message: { type: String, required: true, maxlength: 5000 },
  design: {
    type: Schema.Types.Mixed,
    required: true,
    validate: {
      validator: (value: unknown) => envelopeDesignSchema.safeParse(value).success,
      message: "Invalid envelope design"
    }
  },
  assetIds: { type: [Schema.Types.ObjectId], default: [] }
}, { timestamps: true });
envelopeSchema.index({ eventId: 1, operationId: 1 }, { unique: true });
envelopeSchema.index({ eventId: 1, createdAt: -1 });
export const Envelope = mongoose.model("Envelope", envelopeSchema);

const favoriteSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, required: true },
  envelopeId: { type: Schema.Types.ObjectId, ref: "Envelope", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });
favoriteSchema.index({ eventId: 1, envelopeId: 1, userId: 1 }, { unique: true });
export const Favorite = mongoose.model("Favorite", favoriteSchema);
