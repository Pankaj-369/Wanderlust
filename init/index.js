// Fills the database with the sample listings in init/data.js.
//
//   node init/index.js
//
// Uses ATLASDB_URL from your .env. WARNING: it deletes all existing listings first,
// so only run it on a development database.
//
// The listings are owned by a "demohost" account, created on the first run.
// Its password is printed once; log in with it to see the host side.
require("dotenv").config();
const crypto = require("crypto");
const mongoose = require("mongoose");
const initData = require("./data.js");
const Listing = require("../models/listing.js");
const User = require("../models/user.js");

async function getDemoHost() {
  const existing = await User.findOne({ username: "demohost" });
  if (existing) return existing;
  const password = crypto.randomBytes(6).toString("hex");
  const host = await User.register(new User({ username: "demohost", email: "demohost@example.com", isHost: true }), password);
  console.log(`Created host account -> username: demohost  password: ${password}`);
  return host;
}

async function main() {
  if (!process.env.ATLASDB_URL) throw new Error("Set ATLASDB_URL in your .env first.");
  await mongoose.connect(process.env.ATLASDB_URL);
  const host = await getDemoHost();

  await Listing.deleteMany({});
  await Listing.insertMany(
    initData.data.map((listing) => ({
      ...listing,
      owner: host._id,
      // The map falls back to a default spot when coordinates are [0, 0].
      geometry: { type: "Point", coordinates: [0, 0] },
    }))
  );
  console.log(`Added ${initData.data.length} listings.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
