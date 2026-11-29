# Wanderlust

A stay-booking site in the style of Airbnb. Guests can browse places, book dates and leave reviews. Hosts can list their own places and keep track of who's coming.

I started it to learn Express and MongoDB properly, and kept adding to it: search, a booking flow that can't double-book, a separate hosting area, and so on.

**Live demo:** https://wanderlust-1-p9xv.onrender.com

It runs on Render's free plan, so the first visit after a while can take up to a minute while the server wakes up.

![Listings page](docs/listings.jpg)

## What it does

**As a guest**
- Browse listings, filter by category, sort by price, and search by city, country or name
- See a listing's photos, location on a map and reviews
- Pick dates on a calendar where already-booked nights are greyed out, then book
- See your trips (upcoming, in progress, completed or cancelled) and cancel before check-in
- Save favourites (stored in your browser)

**As a host**
- Sign up as a host, then add, edit and delete listings with a photo upload
- A "Today" page with check-ins, check-outs, guests staying now and new reservations
- A badge on "Switch to hosting" when new bookings come in, so you notice them while browsing as a guest
- Cancel a reservation with a reason, which the guest sees in their trips

![Booking calendar](docs/booking.jpg)

## How bookings work

This is the part I spent the most time on.

- **No double bookings.** Every booking stores the nights it covers, and MongoDB has a unique index on `(listing, night)`. If two people try to book the same night at the same moment, the database accepts one and rejects the other. It doesn't rely on checking first and then saving.
- **The price is calculated on the server** from the listing's price in the database. Whatever total the browser sends is ignored.
- **The server checks every booking:** no past dates, check-out after check-in, 1–30 nights, and guests within the listing's limit. "Today" is worked out in India time.
- **Cancelling keeps the booking as history** and frees the dates so someone else can book them.

These rules are covered by tests in `test/bookings.test.js`.

![Host dashboard](docs/host-today.jpg)

## Tech

- Node.js 22, Express 5
- MongoDB with Mongoose
- EJS templates (ejs-mate for layouts), Bootstrap 5, a bit of vanilla JS
- Passport (local strategy) for login, sessions stored in MongoDB
- Cloudinary + Multer for image uploads
- Leaflet + MapTiler for maps, OpenStreetMap Nominatim for turning an address into coordinates
- flatpickr for the booking calendar
- `node:test` + mongodb-memory-server for tests

## Running it locally

You'll need Node.js 22, a MongoDB database (a free MongoDB Atlas cluster works, or MongoDB installed locally) and a free Cloudinary account for photo uploads.

```bash
git clone https://github.com/Pankaj-369/Wanderlust.git
cd Wanderlust
npm install
cp .env.example .env      # then fill in the values
```

| Variable | What it's for |
|---|---|
| `ATLASDB_URL` | MongoDB connection string |
| `SECRET` | Any long random string, used to sign sessions |
| `CLOUD_NAME`, `CLOUD_API_KEY`, `CLOUD_API_SECRET` | From your Cloudinary dashboard |
| `PORT` | Optional, defaults to 3000 |

Add some sample listings (this **deletes existing listings**, so only use it on a dev database):

```bash
node init/index.js
```

It creates a `demohost` account that owns the sample listings and prints its password once. Log in with it to try the hosting side.

Start the app:

```bash
npm start
```

Then open http://localhost:3000.

## Tests

```bash
npm test
```

The first run downloads a MongoDB binary for the in-memory test database, so it takes a minute or two. After that it's quick. The tests never touch your real database.

## Project structure

```
index.js            app setup: sessions, passport, routes, error handler
routes/             listings, reviews, users, bookings, hosting
controllers/        listing and user logic
services/bookings.js   create / cancel bookings (used by routes and tests)
utils/bookingRules.js  date and guest rules, no database code
models/             Listing, Review, User, Booking
views/              EJS pages; layouts/ and includes/ hold the shared parts
public/             CSS and browser JS
init/               sample data and the seed script
scripts/            one-off maintenance scripts
test/               tests
```

## Deploying

I deploy on Render as a web service:

- Build command: `npm install`
- Start command: `node index.js`
- Add the same environment variables as in `.env`

If you're upgrading a database that already had bookings from before the double-booking protection, run this once:

```bash
node scripts/backfill-booking-nights.js
```

## Known gaps

- There are no payments. A booking is confirmed straight away.
- No emails or notifications. Hosts see new bookings through the badge and the Today page.
- The MapTiler key is in `public/js/map.js`. Map keys are visible in the browser anyway, but it should really come from config.
- "Today" is always India time, so someone booking from another time zone around midnight may see dates shift by a day.

Listing photos in the sample data are from Unsplash.
