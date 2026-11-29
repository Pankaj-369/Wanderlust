const mongoose = require("mongoose");
// const { string } = require("joi");

const bookingSchema = new mongoose.Schema({
  listing: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Listing",
    required: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  checkIn: {
    type: Date,
    required: true
  },
  checkOut: {
    type: Date,
    required: true
  },
  // One date (UTC midnight) per night stayed. The check-out day is not a night.
  // The unique index below uses this to stop double bookings.
  nights: {
    type: [Date],
    default: undefined, // don't save an empty list on old bookings
    validate: {
      validator: (v) => Array.isArray(v) && v.length > 0,
      message: "A booking needs at least one night",
    },
  },
  guests: {
    type: Number,
    required: true,
    min: 1
  },
  totalPrice: Number, // always calculated on the server
  // The listing's owner, copied here so the "new reservations" badge is one quick count.
  host: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  },
  // Bookings are confirmed instantly. Cancelling keeps the booking as history
  // but removes its `nights`, so the dates can be booked again.
  // Old bookings without a status count as confirmed.
  status: {
    type: String,
    enum: ["confirmed", "cancelled"],
    default: "confirmed"
  },
  cancelledAt: Date,
  cancelledBy: {
    type: String,
    enum: ["guest", "host"]
  },
  cancelReason: {
    type: String,
    maxlength: 300
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

bookingSchema.index({ user: 1 });
bookingSchema.index({ listing: 1 });
bookingSchema.index({ createdAt: -1 });
bookingSchema.index({ host: 1, createdAt: -1 });

// No double booking: the same listing can never have the same night twice.
// MongoDB checks this itself, so two requests at the same moment cannot both win.
// The partial filter skips bookings without `nights`: cancelled ones, and old ones
// saved before `nights` existed (run scripts/backfill-booking-nights.js for those).
bookingSchema.index(
  { listing: 1, nights: 1 },
  { unique: true, partialFilterExpression: { nights: { $exists: true } } }
);

const Booking = mongoose.model("Booking", bookingSchema);
module.exports = Booking;
