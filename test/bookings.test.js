// Booking tests. Run with:  npm test
// Uses a throwaway in-memory MongoDB, so your real database is never touched.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server-core");

const Booking = require("../models/booking.js");
const Listing = require("../models/listing.js");
const { createBooking, cancelBooking, getBookedNights, BookingError, DATES_TAKEN } = require("../services/bookings.js");
const { parseDay, validateBooking } = require("../utils/bookingRules.js");

// A fixed "today" so the tests give the same result on any day.
const TODAY = parseDay("2030-01-10");
const guest = new mongoose.Types.ObjectId();
const otherGuest = new mongoose.Types.ObjectId();
const host = new mongoose.Types.ObjectId();
let mongo;
let listing;

const book = (checkIn, checkOut, extra = {}) =>
  createBooking({ userId: guest, listingId: listing._id, checkIn, checkOut, guests: 2, today: TODAY, ...extra });

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Booking.init(); // builds the unique index before any test runs
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Booking.deleteMany({});
  await Listing.deleteMany({});
  listing = await Listing.create({
    title: "Test cabin",
    price: 1500,
    maxGuests: 4,
    owner: host,
    geometry: { type: "Point", coordinates: [0, 0] },
  });
});

test("rejects a check-in date in the past", async () => {
  await assert.rejects(book("2030-01-09", "2030-01-12"), { message: "Check-in date cannot be in the past." });
});

test("allows check-in today", async () => {
  const b = await book("2030-01-10", "2030-01-11");
  assert.equal(b.nights.length, 1);
});

test("rejects check-out before (or on) check-in", async () => {
  await assert.rejects(book("2030-01-15", "2030-01-12"), { message: "Check-out must be after check-in." });
  await assert.rejects(book("2030-01-15", "2030-01-15"), { message: "Check-out must be after check-in." });
});

test("rejects an overlapping range", async () => {
  await book("2030-01-15", "2030-01-18"); // nights 15, 16, 17
  await assert.rejects(
    createBooking({ userId: otherGuest, listingId: listing._id, checkIn: "2030-01-17", checkOut: "2030-01-20", guests: 1, today: TODAY }),
    { message: DATES_TAKEN }
  );
  assert.equal(await Booking.countDocuments(), 1);
});

test("allows back-to-back bookings (one checks out the day the next checks in)", async () => {
  await book("2030-01-15", "2030-01-18");
  const next = await createBooking({ userId: otherGuest, listingId: listing._id, checkIn: "2030-01-18", checkOut: "2030-01-20", guests: 1, today: TODAY });
  assert.ok(next._id);
  assert.equal(await Booking.countDocuments(), 2);
});

test("two identical requests at the same moment: exactly one succeeds", async () => {
  const results = await Promise.allSettled([
    book("2030-02-01", "2030-02-05"),
    book("2030-02-01", "2030-02-05"),
  ]);
  const ok = results.filter((r) => r.status === "fulfilled");
  const failed = results.filter((r) => r.status === "rejected");
  assert.equal(ok.length, 1);
  assert.equal(failed.length, 1);
  assert.ok(failed[0].reason instanceof BookingError);
  assert.equal(failed[0].reason.message, DATES_TAKEN);
  assert.equal(await Booking.countDocuments(), 1);
});

test("price comes from the database, not the form", async () => {
  const b = await book("2030-01-15", "2030-01-18", { totalPrice: 1 });
  assert.equal(b.totalPrice, 3 * 1500);
});

test("guests must be a whole number within the listing's limit", async () => {
  await assert.rejects(book("2030-01-15", "2030-01-16", { guests: 0 }), /Guests must be/);
  await assert.rejects(book("2030-01-15", "2030-01-16", { guests: 5 }), /Guests must be/);
  await assert.rejects(book("2030-01-15", "2030-01-16", { guests: 1.5 }), /Guests must be/);
});

test("stays longer than 30 nights are rejected", async () => {
  await assert.rejects(book("2030-01-15", "2030-02-15"), /at most 30 nights/);
});

test("hosts cannot book their own listing", async () => {
  await assert.rejects(book("2030-01-15", "2030-01-16", { userId: host }), { message: "You cannot book your own listing." });
});

test("invalid dates like 30 February are rejected", () => {
  assert.ok(validateBooking({ checkIn: "2030-02-30", checkOut: "2030-03-02", guests: 1 }, { today: TODAY }).error);
});

test("cancelling: only the owner, and only before check-in day", async () => {
  const upcoming = await book("2030-01-15", "2030-01-18");
  await assert.rejects(cancelBooking({ bookingId: upcoming._id, userId: otherGuest, today: TODAY }), /only cancel your own/);

  // On check-in day the stay has started, so it can't be cancelled.
  await assert.rejects(cancelBooking({ bookingId: upcoming._id, userId: guest, today: parseDay("2030-01-15") }), /already started or ended/);

  await cancelBooking({ bookingId: upcoming._id, userId: guest, today: TODAY });
  assert.equal(await Booking.countDocuments(), 0);
});

test("booked-nights endpoint data lists upcoming nights only", async () => {
  await book("2030-01-10", "2030-01-12"); // nights 10, 11
  assert.deepEqual(await getBookedNights(listing._id, parseDay("2030-01-11")), ["2030-01-11"]);
});
