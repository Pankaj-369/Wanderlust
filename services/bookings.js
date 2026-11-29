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
      host: listing.owner,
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

// Marks a booking cancelled and removes its nights, which frees the dates.
// One update with all the conditions, so two clicks can't get around the rules.
function markCancelled(filter, today, extra) {
  return Booking.updateOne(
    { ...filter, status: { $ne: "cancelled" }, checkIn: { $gt: today } },
    { $set: { status: "cancelled", cancelledAt: new Date(), ...extra }, $unset: { nights: 1 } }
  );
}

// Explains why a cancel didn't go through.
async function whyNotCancelled(bookingId, canSee) {
  const booking = await Booking.findById(bookingId).select("user listing status").lean();
  if (!booking || !(await canSee(booking))) throw new BookingError("Booking not found.");
  if (booking.status === "cancelled") throw new BookingError("This booking is already cancelled.");
  throw new BookingError("This stay has already started or ended, so it can't be cancelled.");
}

// The guest who made the booking can cancel it before check-in day.
async function cancelBooking({ bookingId, userId, today = todayUTC() }) {
  if (!mongoose.isValidObjectId(bookingId)) throw new BookingError("Booking not found.");
  const { modifiedCount } = await markCancelled({ _id: bookingId, user: userId }, today, { cancelledBy: "guest" });
  if (modifiedCount === 1) return;
  await whyNotCancelled(bookingId, (b) => String(b.user) === String(userId));
}

// The listing's owner can cancel a reservation before check-in day, with a reason the guest sees.
async function hostCancelBooking({ bookingId, hostId, reason, today = todayUTC() }) {
  if (!mongoose.isValidObjectId(bookingId)) throw new BookingError("Booking not found.");
  const cleanReason = typeof reason === "string" ? reason.trim() : "";
  if (!cleanReason) throw new BookingError("Please tell the guest why you're cancelling.");
  if (cleanReason.length > 300) throw new BookingError("Please keep the reason under 300 characters.");

  // Checked against the listing's real owner, not just the copy on the booking.
  const booking = await Booking.findById(bookingId).select("listing").lean();
  const ownsListing = async (b) => !!(await Listing.exists({ _id: b.listing, owner: hostId }));
  if (!booking || !(await ownsListing(booking))) throw new BookingError("Booking not found.");

  const { modifiedCount } = await markCancelled({ _id: bookingId }, today, { cancelledBy: "host", cancelReason: cleanReason });
  if (modifiedCount === 1) return;
  await whyNotCancelled(bookingId, ownsListing);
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

module.exports = { createBooking, cancelBooking, hostCancelBooking, getBookedNights, BookingError, DATES_TAKEN, DEFAULT_MAX_GUESTS };
