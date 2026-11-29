const Listing = require("../models/listing");
const ExpressError = require("../utils/ExpressError.js");

const LIST_CARD_FIELDS = "title image price location country category";
const DEFAULT_COORDINATES = [77.209, 28.6139];

const SORTS = {
  recommended: null,
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  newest: { _id: -1 },
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports.index = async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const sort = SORTS[req.query.sort] !== undefined ? req.query.sort : "recommended";
  const filter = {};

  if (q) {
    // Search matches any part of the title, city or country, ignoring case.
    const re = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ title: re }, { location: re }, { country: re }];
  } else if (category) {
    filter.category = category;
  }

  let query = Listing.find(filter)
    .select(`${LIST_CARD_FIELDS} reviews`)
    .populate({ path: "reviews", select: "rating" });
  if (SORTS[sort]) query = query.sort(SORTS[sort]);
  const docs = await query.lean();

  const listings = docs.map(({ reviews = [], ...listing }) => {
    const ratings = reviews.map((r) => r && r.rating).filter((n) => typeof n === "number");
    return {
      ...listing,
      reviewCount: ratings.length,
      avgRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
    };
  });

  res.render("listings/index.ejs", {
    Listings: listings,
    category: q ? "" : category,
    q,
    sort,
  });
};

module.exports.searchListings = async (req, res) => {
  const query = (req.query.q || "").trim();
  const filter = query ? { title: query } : {};

  const listings = await Listing.find(filter).select(LIST_CARD_FIELDS).lean();
  res.render("listings/dum.ejs", { Listings: listings });
};

module.exports.renderNewForm = async (req, res) => {
  res.render("hosting/new.ejs");
};

module.exports.showListing = async (req, res) => {
  const { id } = req.params;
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
    .populate({
      path: "owner",
      select: "username",
    })
    .lean();

  if (!listing) {
    req.flash("error", "Listing you requested for does not exist!");
    return res.redirect("/listings");
  }

  if (
    !listing.geometry ||
    !Array.isArray(listing.geometry.coordinates) ||
    (listing.geometry.coordinates[0] === 0 && listing.geometry.coordinates[1] === 0)
  ) {
    listing.geometry = { type: "Point", coordinates: DEFAULT_COORDINATES };
  }

  res.render("listings/show.ejs", { listing, isHostRoute: false });
};

module.exports.createListing = async (req, res) => {
  const url = req.file.path;
  const filename = req.file.filename;

  const query = req.body.listing.location;
  let lon;
  let lat;

  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`,
    {
      headers: {
        "User-Agent": "wanderlust-app/1.0 (pankaj.kandpal24@gmail.com)",
      },
    }
  );

  const data = await response.json();

  if (data.length > 0) {
    lat = parseFloat(data[0].lat);
    lon = parseFloat(data[0].lon);
  } else {
    req.flash("error", "Could not locate the given address.");
    return res.redirect("/listings/new");
  }

  const coordinates = {
    type: "Point",
    coordinates: [lon, lat],
  };

  const newlisting = new Listing(req.body.listing);
  newlisting.owner = req.user._id;
  newlisting.image = { url, filename };
  newlisting.geometry = coordinates;
  await newlisting.save();

  req.flash("success", "New Listing Created");
  res.redirect("/listings");
};

module.exports.renderEditForm = async (req, res) => {
  const { id } = req.params;
  const listing = await Listing.findById(id)
    .select("title description image price maxGuests country location")
    .lean();

  if (!listing) {
    req.flash("error", "Listing you requested for does not exist!");
    return res.redirect("/listings");
  }

  let originalImageUrl = listing.image.url;
  originalImageUrl = originalImageUrl.replace("/upload", "/upload/w_250");
  res.render("listings/edit.ejs", { listing, originalImageUrl });
};

module.exports.updateListing = async (req, res) => {
  if (!req.body) {
    throw new ExpressError(400, "Send valid data for listing");
  }

  const { id } = req.params;
  const updatedListing = await Listing.findByIdAndUpdate(id, req.body.listing, {
    new: true,
    runValidators: true,
    runSettersOnQuery: true,
  });

  if (typeof req.file !== "undefined") {
    const url = req.file.path;
    const filename = req.file.filename;

    updatedListing.image = { url, filename };
    await updatedListing.save();
  }

  req.flash("success", "Listing Updated");
  res.redirect(`/listings/${id}`);
};

module.exports.destroyListing = async (req, res) => {
  const { id } = req.params;
  await Listing.findByIdAndDelete(id);
  req.flash("success", "Listing Deleted");
  res.redirect("/listings");
};
