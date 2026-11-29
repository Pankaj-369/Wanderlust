const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const Booking = require("../models/booking.js");
const Listing = require("../models/listing.js");
const { isLoggedIn } = require("../middleware.js");
const {
  createBooking,
  cancelBooking,
  getBookedNights,
  BookingError,
  DEFAULT_MAX_GUESTS,
} = require("../services/bookings.js");
const { todayUTC, formatDay, MAX_NIGHTS } = require("../utils/bookingRules.js");

// Shows a date stored as UTC midnight, e.g. "3 Dec 2026", on any server clock.
const showDay = (date) =>
  date.toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

// Booking form
router.get("/bookings/:id", isLoggedIn, async (req, res) => {
  const { id } = req.params;
  const listing = mongoose.isValidObjectId(id)
    ? await Listing.findById(id).select("title image price maxGuests location country owner").lean()
    : null;

  if (!listing) {
    req.flash("error", "Listing not found");
    return res.redirect("/listings");
  }
  if (String(listing.owner) === String(req.user._id)) {
    req.flash("error", "You cannot book your own listing.");
    return res.redirect(`/listings/${id}`);
  }

  res.render("bookings/bookingForm", {
    listing,
    maxGuests: listing.maxGuests || DEFAULT_MAX_GUESTS,
    maxNights: MAX_NIGHTS,
    today: formatDay(todayUTC()),
  });
});

// Booked nights for the date picker. Dates only, no guest details.
router.get("/bookings/:id/booked-nights", async (req, res) => {
  const nights = await getBookedNights(req.params.id);
  res.json({ nights });
});

// Create a booking. totalPrice from the form is ignored on purpose.
router.post("/bookings", isLoggedIn, async (req, res) => {
  const { listingId, checkIn, checkOut, guests } = req.body;

  try {
    await createBooking({ userId: req.user._id, listingId, checkIn, checkOut, guests });
  } catch (err) {
    if (!(err instanceof BookingError)) throw err; // real bugs go to the error handler
    req.flash("error", err.message);
    return res.redirect(mongoose.isValidObjectId(listingId) ? `/bookings/${listingId}` : "/listings");
  }

  req.flash("success", "Booking confirmed!");
  res.redirect("/my/bookings");
});

router.get("/my/bookings", isLoggedIn, async (req, res) => {
  const today = todayUTC();
  const bookings = await Booking.find({ user: req.user._id })
    .select("listing checkIn checkOut guests totalPrice")
    .populate({ path: "listing", select: "title image location country" })
    .sort({ checkIn: 1 })
    .lean();

  const safeBookings = bookings
    .filter((booking) => booking.listing)
    .map((booking) => {
      let stage = "upcoming";
      if (booking.checkOut <= today) stage = "completed";
      else if (booking.checkIn <= today) stage = "in-progress";
      const nights = Math.round((booking.checkOut - booking.checkIn) / 86400000);
      return { ...booking, stage, nights, canCancel: stage === "upcoming" };
    });

  // Upcoming and current stays first, finished ones last.
  safeBookings.sort((a, b) => (a.stage === "completed") - (b.stage === "completed"));

  res.render("bookings/mybookings", { bookings: safeBookings, showDay });
});

router.delete("/bookings/:id", isLoggedIn, async (req, res) => {
  try {
    await cancelBooking({ bookingId: req.params.id, userId: req.user._id });
  } catch (err) {
    if (!(err instanceof BookingError)) throw err;
    req.flash("error", err.message);
    return res.redirect("/my/bookings");
  }

  req.flash("success", "Booking cancelled successfully");
  res.redirect("/my/bookings");
});

module.exports = router;
