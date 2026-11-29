const Listing = require("./models/listing");
const Review = require("./models/review.js");
const {listingSchema,reviewSchema}=require("./schema.js");
const ExpressError = require('./utils/ExpressError.js');

module.exports.isLoggedIn=(req,res,next)=>{
     if(!req.isAuthenticated()){
        req.session.redirectUrl=req.originalUrl;
        req.flash("error","you are not logged in ");
        return res.redirect("/login");
    }
    next();
}

// Host-only pages. Use after isLoggedIn. Non-hosts are sent to the become-a-host form.
module.exports.isHost=(req,res,next)=>{
    if(!req.user || !req.user.isHost){
        req.flash("error","Become a host to list your place and manage reservations.");
        return res.redirect("/hosting/hostform");
    }
    next();
}

module.exports.saveRedirectUrl=(req,res,next)=>{
    if(req.session.redirectUrl){
        res.locals.redirectUrl=req.session.redirectUrl;
    }
    next();
};

module.exports.isOwner=async(req,res,next)=>{
    const {id}=req.params;
    let listing= await Listing.findById(id).select("owner").lean();
    if(!listing || String(listing.owner) !== String(res.locals.currUser._id)){
        req.flash("error","You are not the Owner of this listing");
        return res.redirect(`/listings/${id}`);
    }
    next();
};

module.exports.validateListing= (req,res,next)=>{
     let {error}=listingSchema.validate(req.body);
    if(error){
        let errMsg=error.details.map((el)=> el.message).join(",");
        throw new ExpressError(400,errMsg);
    }
    else{
        next();
    }
};

module.exports.validateReview= (req,res,next)=>{
     let {error}=reviewSchema.validate(req.body);
    if(error){
        let errMsg=error.details.map((el)=> el.message).join(",");
        throw new ExpressError(400,errMsg);
    }
    else{
        next();
    }
};

module.exports.isReviewAuthor=async(req,res,next)=>{
    const {id,reviewid}=req.params;
    let review= await Review.findById(reviewid).select("author").lean();
    if(!review || String(review.author) !== String(res.locals.currUser._id)){
        req.flash("error","You are not the Author of this Review");
        return res.redirect(`/listings/${id}`);
    }
    next();
};
