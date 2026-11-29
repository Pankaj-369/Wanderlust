if(process.env.NODE_ENV != "production"){
    require("dotenv").config();
}

const express = require('express');
const app = express();
const mongoose = require('mongoose');
const path = require('path');
const methodoverride = require('method-override');
const ejsMate = require('ejs-mate');
const ExpressError = require('./utils/ExpressError.js');
const session= require("express-session");
const MongoStore= require("connect-mongo");

const listingsRouter= require("./routes/listing.js");
const reviewsRouter= require("./routes/review.js");
const userRouter= require("./routes/user.js");
const bookingRoutes= require("./routes/booking.js");
const hostingRoutes= require("./routes/hosting.js");

const flash=require("connect-flash");  // to flash message on time 
const passport=require("passport");
const localStrategy=require("passport-local");
const User=require("./models/user.js");

const dbUrl= process.env.ATLASDB_URL;

if(!dbUrl){
    console.error("ATLASDB_URL is not set. Add it to the environment variables.");
    process.exit(1);
}

main().then(()=>{
    console.log('Connected to MongoDB');
}).catch((err)=>{
    console.error("Could not connect to MongoDB. Check that ATLASDB_URL is correct and the Atlas cluster exists.");
    console.error(err.message);
    process.exit(1);
})

async function main(){
    await mongoose.connect(dbUrl);
}
app.use(methodoverride('_method'));
app.set('view engine', 'ejs');
app.set('views',path.join(__dirname,'views'))
app.disable("x-powered-by");
app.use(express.urlencoded({extended:true}));
app.engine('ejs', ejsMate);
// Changes on every deploy. Added to CSS/JS links as ?v=... so browsers fetch
// fresh files after a deploy instead of reusing the 7-day cached copy.
app.locals.assetVersion = (process.env.RENDER_GIT_COMMIT || Date.now().toString(36)).slice(0, 8);

app.use(express.static(path.join(__dirname,"/public"), {
    etag: true,
    lastModified: true,
    maxAge: "7d",
}));
app.use(express.json());
const port = process.env.PORT || 3000 

// Keepalive/health probe endpoint with no DB-backed middleware.
app.get("/health", (req, res) => {
    res.status(200).type("text/plain").send("ok");
});

const store=MongoStore.create({
    mongoUrl:dbUrl,
    crypto:{
        secret:process.env.SECRET
    },
    touchAfter:24 * 3600,
});

store.on("error",(err)=>{
    console.log("Error in mongo session store",err);
})

const sessionOptions={
    store,
    secret:process.env.SECRET,
    resave:false,
    // Avoid creating MongoDB sessions for anonymous visitors.
    saveUninitialized:false,
    cookie:{
        expires:Date.now() + 7 * 24 * 60 * 60 * 1000,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly:true,
    },
};


app.use(session(sessionOptions));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());
passport.use(new localStrategy(User.authenticate()));

passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use((req,res,next)=>{
    res.locals.success=req.flash("success");
    res.locals.error=req.flash("error");
    res.locals.currUser=req.user;
  res.locals.showHostNavbar = false; 

    next();
});

// app.get("/demouser",async(req,res)=>{
//     let fakeUser=new User({
//         email:"user@gmail.com",
//         username:"fakeuser",
//     });

//    let registeredUser= await User.register(fakeUser,"helloworld");
//    res.send(registeredUser);
//     // this register method checks if the username is unique by itself
// })

app.use("/listings",listingsRouter);
app.use("/listings/:id/reviews",reviewsRouter);
app.use("/",userRouter);
app.use("/",bookingRoutes);
app.use("/hosting",hostingRoutes);

app.get('/', (req, res) => {
  res.redirect('/listings');
});




app.use((req,res,next)=>{
    next(new ExpressError(404,"Page not found!"))
})

app.use((err,req,res,next)=>{
    let {statusCode=500,message="Something went wrong"}=err;
    res.render("error.ejs",{message});
});



app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
})




















// app.get('/listings', async (req, res) => {
    
//     const samplelisting =new Listing({
//         title: 'Sample Listing',
//         description: 'This is a sample listing description.',
//         price: 1000,
//         location: 'Sample Location',
//         country: 'Sample Country'
//     })
//     await samplelisting.save().then(()=>{
//         res.send('Sample Listing Added')
//         console.log('Sample Listing Added');
//     }).catch((err) => {
//         console.error('Error adding sample listing:', err);
// });

// });
