const express=require("express")
const router=express.Router();
const wrapAsync = require('../utils/wrapasync.js');
const {isLoggedIn, isHost, isOwner, validateListing}=require("../middleware.js");
const listingController = require("../controllers/listings.js");
const multer  = require('multer')
const {storage} = require('../cloudConfig.js')
const upload = multer({ storage })

router.route("/")
.get(wrapAsync( listingController.index))
.post(isLoggedIn,
    isHost,
    upload.single('listing[image]'), // must run first: it reads the multipart form into req.body
    validateListing,
    wrapAsync(listingController.createListing)
);
router.get('/search', wrapAsync(listingController.searchListings))

//new route
router.get('/new',isLoggedIn,isHost,listingController.renderNewForm);

router.route("/:id")
.get(wrapAsync( listingController.showListing))
.put( isLoggedIn ,
    isOwner,
    upload.single('listing[image]'),
    validateListing ,
    wrapAsync(listingController.updateListing)
)
.delete(
    isLoggedIn,
    isOwner,
    wrapAsync(listingController.destroyListing)
);



//edit route


router.get('/edit/:id',
    isLoggedIn,
    isOwner,
    wrapAsync( listingController.renderEditForm));


module.exports= router;
