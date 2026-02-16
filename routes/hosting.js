const express = require("express");
const router = express.Router();
const User = require("../models/user");
const { isLoggedIn } = require("../middleware.js");
const Listing = require("../models/listing.js");
const Booking = require("../models/booking.js");

const DEFAULT_COORDINATES = [77.209, 28.6139];

router.get("/hostform", isLoggedIn, (req, res) => {
  if (req.user.isHost) {
    req.flash("info", "You are already a host!");
    return res.redirect("/hosting");
  }
  res.render("hosting/hostForm");
});

router.get("/mylistings", isLoggedIn, async (req, res) => {
  const listings = await Listing.find({ owner: req.user._id })
    .select("title image price")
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
    res.redirect("/hostform");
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

  const safeBookings = bookings.filter((booking) => booking.user && booking.listing);
  res.render("hosting/OwnerDashboard", { bookings: safeBookings });
});

router.get("/mylistings/:id", isLoggedIn, async (req, res) => {
  const { id } = req.params;

  try {
    const listing = await Listing.findById(id)
      .select("title description image price location country geometry owner reviews")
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
