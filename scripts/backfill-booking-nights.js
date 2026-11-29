// One-time script: adds the `nights` list to bookings created before it existed.
// Run once after deploying:   node scripts/backfill-booking-nights.js
// It reads ATLASDB_URL from .env (or the environment) and is safe to run twice.
//
// Old bookings had no double-booking protection, so some may overlap.
// Those are listed at the end for you to sort out by hand. They are not changed.
require("dotenv").config();
const mongoose = require("mongoose");
const Booking = require("../models/booking.js");
const { nightsBetween, formatDay } = require("../utils/bookingRules.js");

const toUtcMidnight = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

async function run() {
  await mongoose.connect(process.env.ATLASDB_URL);
  await Booking.init(); // make sure the unique index exists first

  // Cancelled bookings have no nights on purpose (their dates are free again), so skip them.
  const old = await Booking.find({ nights: { $exists: false }, status: { $ne: "cancelled" } }).lean();
  console.log(`Found ${old.length} booking(s) without nights.`);

  let updated = 0;
  const problems = [];
  for (const b of old) {
    const nights = nightsBetween(toUtcMidnight(b.checkIn), toUtcMidnight(b.checkOut));
    const label = `${b._id} (listing ${b.listing}, ${formatDay(b.checkIn)} to ${formatDay(b.checkOut)})`;
    if (nights.length === 0) {
      problems.push(`${label}: check-out is not after check-in`);
      continue;
    }
    try {
      await Booking.updateOne({ _id: b._id }, { $set: { nights } });
      updated++;
    } catch (err) {
      if (err.code !== 11000) throw err;
      problems.push(`${label}: overlaps another booking`);
    }
  }

  console.log(`Updated ${updated} booking(s).`);
  if (problems.length) {
    console.log(`\n${problems.length} booking(s) need a manual look:`);
    problems.forEach((p) => console.log("  - " + p));
  }
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
