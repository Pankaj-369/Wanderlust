const express = require("express");
const router = express.Router();
const User = require("../models/user");
const { isLoggedIn } = require("../middleware.js");
const Listing = require("../models/listing.js");
const Booking = require("../models/booking.js");
const { todayUTC, stayStage, showDay } = require("../utils/bookingRules.js");

const DEFAULT_COORDINATES = [77.209, 28.6139];

router.get("/hostform", isLoggedIn, (req, res) => {
  if (req.user.isHost) {
    req.flash("success", "You are already a host!"); // only success/error flashes are displayed
    return res.redirect("/hosting");
  }
  res.render("hosting/hostForm");
});

router.get("/mylistings", isLoggedIn, async (req, res) => {
  const listings = await Listing.find({ owner: req.user._id })
    .select("title image price location country category maxGuests")
    .lean();
  res.render("hosting/mylistings", { Listings: listings });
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

    req.flash("success", "You are now a host!");
    res.redirect("/hosting");
  } catch (err) {
    console.error("Error updating user to host:", err);
    req.flash("error", "Something went wrong. Please try again.");
    res.redirect("/hosting/hostform");
  }
});

router.get("/", isLoggedIn, async (req, res) => {
  const hostListings = await Listing.find({ owner: req.user._id })
    .select("_id")
    .lean();

  const listingIds = hostListings.map((listing) => listing._id);
  const bookings = listingIds.length
    ? await Booking.find({ listing: { $in: listingIds } })
        .select("listing user checkIn checkOut guests totalPrice")
        .populate({ path: "user", select: "username email" })
        .populate({ path: "listing", select: "title image location country" })
        .lean()
    : [];

  const today = todayUTC();
  const safeBookings = bookings
    .filter((booking) => booking.user && booking.listing)
    .map((booking) => ({
      ...booking,
      stage: stayStage(booking.checkIn, booking.checkOut, today),
      nights: Math.round((booking.checkOut - booking.checkIn) / 86400000),
    }))
    .sort((a, b) => (a.stage === "completed") - (b.stage === "completed") || a.checkIn - b.checkIn);

  const stats = {
    listings: listingIds.length,
    upcoming: safeBookings.filter((b) => b.stage !== "completed").length,
    earnings: safeBookings.reduce((sum, b) => sum + (b.totalPrice || 0), 0),
  };

  res.render("hosting/OwnerDashboard", { bookings: safeBookings, stats, showDay });
});

router.get("/mylistings/:id", isLoggedIn, async (req, res) => {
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
