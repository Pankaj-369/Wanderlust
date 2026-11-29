const express = require("express");
const router = express.Router();
const User = require("../models/user");
const { isLoggedIn, isHost } = require("../middleware.js");
const Listing = require("../models/listing.js");
const Booking = require("../models/booking.js");
const { hostCancelBooking, BookingError } = require("../services/bookings.js");
const { todayUTC, showDay, bookingStage, STAGE_ORDER } = require("../utils/bookingRules.js");

const DEFAULT_COORDINATES = [77.209, 28.6139];
const sameDay = (a, b) => a.getTime() === b.getTime();
const { newSinceDate } = require("../utils/hostBadge.js");

// Become a host (open to any logged-in user)
router.get("/hostform", isLoggedIn, (req, res) => {
  if (req.user.isHost) {
    req.flash("success", "You are already a host!"); // only success/error flashes are displayed
    return res.redirect("/hosting");
  }
  res.render("hosting/hostForm");
});

router.post("/hostform", isLoggedIn, async (req, res) => {
  const { phone, experience, idType, idNumber, bio } = req.body;

  try {
    const userId = req.user._id;

    await User.findByIdAndUpdate(userId, {
      isHost: true,
      phone,
      experience,
      idType,
      idNumber,
      bio,
    });

    req.flash("success", "You are now a host! Add your first listing.");
    res.redirect("/hosting/mylistings");
  } catch (err) {
    console.error("Error updating user to host:", err);
    req.flash("error", "Something went wrong. Please try again.");
    res.redirect("/hosting/hostform");
  }
});

// Everything below is for hosts only.
router.use(isLoggedIn, isHost);

// All reservations on this host's listings, newest first, with their stage.
async function loadReservations(hostId, today) {
  const listingIds = (await Listing.find({ owner: hostId }).select("_id").lean()).map((l) => l._id);
  if (!listingIds.length) return { listingIds, reservations: [] };

  const bookings = await Booking.find({ listing: { $in: listingIds } })
    .select("listing user checkIn checkOut guests totalPrice status cancelledBy cancelReason cancelledAt createdAt")
    .populate({ path: "user", select: "username email" })
    .populate({ path: "listing", select: "title image location country" })
    .sort({ createdAt: -1 })
    .lean();

  const reservations = bookings
    .filter((b) => b.user && b.listing)
    .map((b) => ({
      ...b,
      stage: bookingStage(b, today),
      nights: Math.round((b.checkOut - b.checkIn) / 86400000),
    }));
  return { listingIds, reservations };
}

// Today: what needs the host's attention right now.
router.get("/", async (req, res) => {
  const today = todayUTC();
  const lastSeen = newSinceDate(req.user);
  const { listingIds, reservations } = await loadReservations(req.user._id, today);

  const active = reservations.filter((r) => r.stage !== "cancelled");
  const byCheckIn = (a, b) => a.checkIn - b.checkIn;
  const twoWeeksAgo = new Date(Date.now() - 14 * 86400000);

  const isFresh = (r) => r.createdAt > lastSeen;
  const sections = {
    fresh: active.filter(isFresh),
    checkingIn: active.filter((r) => sameDay(r.checkIn, today)),
    checkingOut: active.filter((r) => sameDay(r.checkOut, today)),
    stayingNow: active.filter((r) => r.stage === "in-progress" && !sameDay(r.checkIn, today)),
    // Already shown under "New" above, so not repeated here.
    upcoming: active.filter((r) => r.stage === "upcoming" && !isFresh(r)).sort(byCheckIn).slice(0, 5),
    cancelled: reservations.filter((r) => r.stage === "cancelled" && r.cancelledAt > twoWeeksAgo).slice(0, 5),
  };

  const stats = {
    listings: listingIds.length,
    upcoming: active.filter((r) => r.stage !== "completed").length,
    earnings: active.reduce((sum, r) => sum + (r.totalPrice || 0), 0),
  };

  // Opening Today counts as "seen", so the badge resets.
  await User.updateOne({ _id: req.user._id }, { $set: { hostLastSeenAt: new Date() } });
  res.locals.newReservations = 0;

  res.render("hosting/today", { sections, stats, showDay, hadVisitedBefore: !!req.user.hostLastSeenAt });
});

// Every reservation, current and upcoming first.
router.get("/reservations", async (req, res) => {
  const today = todayUTC();
  const { reservations } = await loadReservations(req.user._id, today);
  reservations.sort((a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || a.checkIn - b.checkIn);
  res.render("hosting/reservations", { reservations, showDay });
});

// Host cancels a reservation (before check-in day), with a reason the guest sees.
router.post("/reservations/:id/cancel", async (req, res) => {
  try {
    await hostCancelBooking({ bookingId: req.params.id, hostId: req.user._id, reason: req.body.reason });
  } catch (err) {
    if (!(err instanceof BookingError)) throw err;
    req.flash("error", err.message);
    return res.redirect("/hosting/reservations");
  }
  req.flash("success", "Reservation cancelled. The guest will see your reason in their trips.");
  res.redirect("/hosting/reservations");
});

router.get("/mylistings", async (req, res) => {
  const listings = await Listing.find({ owner: req.user._id })
    .select("title image price location country category maxGuests")
    .lean();
  res.render("hosting/mylistings", { Listings: listings });
});

router.get("/mylistings/:id", async (req, res) => {
  const { id } = req.params;

  try {
    const listing = await Listing.findById(id)
      .select("title description image price maxGuests location country geometry owner reviews")
      .populate({
        path: "reviews",
        select: "rating comment author",
        populate: {
          path: "author",
          select: "username",
        },
        options: { sort: { _id: -1 } },
      })
      .populate({ path: "owner", select: "username" })
      .lean();

    if (!listing) {
      req.flash("error", "Listing you requested does not exist!");
      return res.redirect("/hosting");
    }

    if (String(listing.owner?._id) !== String(req.user._id)) {
      req.flash("error", "Unauthorized access to listing.");
      return res.redirect("/hosting");
    }

    if (
      !listing.geometry ||
      !Array.isArray(listing.geometry.coordinates) ||
      (listing.geometry.coordinates[0] === 0 && listing.geometry.coordinates[1] === 0)
    ) {
      listing.geometry = { type: "Point", coordinates: DEFAULT_COORDINATES };
    }

    res.render("listings/show", { listing, isHostRoute: true });
  } catch (err) {
    console.error("Error loading listing:", err.message);
    req.flash("error", "Something went wrong.");
    res.redirect("/hosting");
  }
});

module.exports = router;
