const Listing = require("../models/listing");
const ExpressError = require("../utils/ExpressError.js");

const LIST_CARD_FIELDS = "title image price location country category";
const DEFAULT_COORDINATES = [77.209, 28.6139];

module.exports.index = async (req, res) => {
  const { category, q } = req.query;
  const filter = {};

  if (category) {
    filter.category = category;
  }

  if (q && q.trim()) {
    // Preserve existing behavior: explicit search takes precedence.
    delete filter.category;
    filter.title = q.trim();
  }

  const allListings = await Listing.find(filter).select(LIST_CARD_FIELDS).lean();
  res.render("listings/index.ejs", { Listings: allListings, category });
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
    .select("title description image price country location")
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
