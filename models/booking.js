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
  createdAt: {
    type: Date,
    default: Date.now
  }
});

bookingSchema.index({ user: 1 });
bookingSchema.index({ listing: 1 });
bookingSchema.index({ createdAt: -1 });

// No double booking: the same listing can never have the same night twice.
// MongoDB checks this itself, so two requests at the same moment cannot both win.
// The partial filter skips old bookings saved before `nights` existed
// (run scripts/backfill-booking-nights.js to add nights to them).
bookingSchema.index(
  { listing: 1, nights: 1 },
  { unique: true, partialFilterExpression: { nights: { $exists: true } } }
);

const Booking = mongoose.model("Booking", bookingSchema);
module.exports = Booking;
