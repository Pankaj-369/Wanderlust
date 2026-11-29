// The "2 new" badge hosts see on "Switch to hosting".
const Booking = require("../models/booking.js");

// Reservations after this date count as new: the host's last visit to Today,
// or the last 7 days if they have never opened it.
function newSinceDate(user) {
  return user.hostLastSeenAt || new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
}

// Middleware: puts the count in res.locals.newReservations for the navbar.
// One indexed count per page, and only for hosts.
async function hostBadge(req, res, next) {
  res.locals.newReservations = 0;
  if (req.method !== "GET" || !req.user || !req.user.isHost) return next();
  try {
    res.locals.newReservations = await Booking.countDocuments({
      host: req.user._id,
      status: { $ne: "cancelled" },
      createdAt: { $gt: newSinceDate(req.user) },
    });
  } catch (err) {
    console.error("Could not count new reservations:", err.message); // the page still loads
  }
  next();
}

module.exports = { hostBadge, newSinceDate };
