// Booking logic used by routes/booking.js and by the tests.
const mongoose = require("mongoose");
const Booking = require("../models/booking.js");
const Listing = require("../models/listing.js");
const { validateBooking, todayUTC, formatDay } = require("../utils/bookingRules.js");

const DEFAULT_MAX_GUESTS = 10;
const DATES_TAKEN = "Those dates were just booked. Please pick other dates.";

// An error with a message that is safe to show the user.
class BookingError extends Error {}

async function createBooking({ userId, listingId, checkIn, checkOut, guests, today = todayUTC() }) {
  if (!mongoose.isValidObjectId(listingId)) throw new BookingError("Listing not found.");

  // Price and guest limit come from the database, never from the form.
  const listing = await Listing.findById(listingId).select("owner price maxGuests").lean();
  if (!listing) throw new BookingError("Listing not found.");
  if (String(listing.owner) === String(userId)) throw new BookingError("You cannot book your own listing.");

  const maxGuests = listing.maxGuests || DEFAULT_MAX_GUESTS; // .lean() skips schema defaults
  const result = validateBooking({ checkIn, checkOut, guests }, { maxGuests, today });
  if (result.error) throw new BookingError(result.error);

  try {
    return await Booking.create({
      user: userId,
      listing: listingId,
      checkIn: result.checkIn,
      checkOut: result.checkOut,
      nights: result.nights,
      guests: result.guests,
      totalPrice: result.nights.length * listing.price,
    });
  } catch (err) {
    // E11000 = the unique index found a night that is already booked.
    if (err.code === 11000) throw new BookingError(DATES_TAKEN);
    throw err;
  }
}

// Only the owner can cancel, and only before check-in day.
// Done in one delete with all conditions, so it can't be raced.
async function cancelBooking({ bookingId, userId, today = todayUTC() }) {
  if (!mongoose.isValidObjectId(bookingId)) throw new BookingError("Booking not found.");

  const { deletedCount } = await Booking.deleteOne({
    _id: bookingId,
    user: userId,
    checkIn: { $gt: today },
  });
  if (deletedCount === 1) return;

  // Nothing deleted: work out why, to show a helpful message.
  const booking = await Booking.findById(bookingId).select("user").lean();
  if (!booking) throw new BookingError("Booking not found.");
  if (String(booking.user) !== String(userId)) throw new BookingError("You can only cancel your own bookings.");
  throw new BookingError("This stay has already started or ended, so it can't be cancelled.");
}

// Upcoming booked nights for a listing, as ["2026-12-03", ...].
async function getBookedNights(listingId, today = todayUTC()) {
  if (!mongoose.isValidObjectId(listingId)) return [];
  const bookings = await Booking.find({ listing: listingId, nights: { $gte: today } })
    .select("nights")
    .lean();
  const days = new Set();
  for (const b of bookings) {
    for (const night of b.nights) {
      if (night >= today) days.add(formatDay(night));
    }
  }
  return [...days].sort();
}

module.exports = { createBooking, cancelBooking, getBookedNights, BookingError, DATES_TAKEN, DEFAULT_MAX_GUESTS };
