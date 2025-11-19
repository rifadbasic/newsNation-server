const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const app = express();
dotenv.config();
const { ObjectId } = require("mongodb");
const PORT = process.env.PORT || 5000;
const { MongoClient, ServerApiVersion } = require("mongodb");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

const admin = require("firebase-admin");

// key conversion
const decoder = Buffer.from(process.env.FB_SERVICE_KEY, "base64").toString(
  "utf8"
);
var serviceAccount = require("./firebase-admin-key.json");

// middlewares
app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.xrkcnh7.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

// const serviceAccount = require("./firebase-admin-key.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();

    const database = client.db("newspaperDB");
    const newsCollection = database.collection("news");
    const usersCollection = database.collection("users");
    const publisherCollection = database.collection("publisher");
    const tagCollection = database.collection("tags");
    const paymentCollection = database.collection("payments");

    // castom middleware for axios
    const verifyToken = async (req, res, next) => {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const token = authHeader.split(" ")[1];
      try {
        const decoded = await admin.auth().verifyIdToken(token);
        req.decodedToken = decoded;
        next();
      } catch (error) {
        return res.status(401).json({ message: "Unauthorized", error });
      }
    };

    // admin verification middleware
    const verifyAdmin = async (req, res, next) => {
      const email = req.decodedToken.email;
      const query = { email };
      const user = await usersCollection.findOne(query);
      if (!user || user.role !== "admin" && user.status !== "premium") {
        return res.status(403).send({ message: "forbidden access" });
      }
      next();
    };

    const verifyPremiumUser = async (req, res, next) => {
      const email = req.decodedToken.email;
      const query = { email };
      const user = await usersCollection.findOne(query);
      if (!user && user.status !== "premium") {
        return res.status(403).send({ message: "forbidden access" });
      }
      next();
    };


    const verifyStandardUser = async (req, res, next) => {
      const email = req.decodedToken.email;
      const query = { email };
      const user = await usersCollection.findOne(query);
      if (!user && user.status !== "standard" && user.status !== "premium") {
        return res.status(403).send({ message: "forbidden access" });
      }
      next();
    };

    // GET user by email
    app.get("/users/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.decodedToken.email;
      if (email !== decodedEmail) {
        return res.status(403).json({ message: "Forbidden access" });
      }
      const user = await usersCollection.findOne({ email });
      if (user) {
        res.status(200).json(user);
      } else {
        res.status(404).json({ message: "User not found" });
      }
    });

    app.get("/profile/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.decodedToken.email;
      if (email !== decodedEmail) {
        return res.status(403).json({ message: "Forbidden access" });
      }
      const user = await usersCollection.findOne({ email });
      if (user) {
        res.status(200).json(user);
      } else {
        res.status(404).json({ message: "User not found" });
      }
    });

    app.get("/profile/:id", verifyToken, async (req, res) => {
      try {
        const id = req.params.id;
        const userIdFromToken = req.decodedToken._id; // assuming your JWT stores _id here

        if (id !== userIdFromToken) {
          return res.status(403).json({ message: "Forbidden access" });
        }

        // Convert id string to ObjectId for Mongo query
        const user = await usersCollection.findOne({ _id: new ObjectId(id) });

        if (!user) return res.status(404).json({ message: "User not found" });

        res.status(200).json(user);
      } catch (error) {
        console.error("Profile fetch error:", error);
        res.status(500).json({ message: "Server error" });
      }
    });

    app.put("/profile/:id", verifyToken, async (req, res) => {
      try {
        const idParam = req.params.id;
        const userIdFromToken = req.decodedToken._id;
        const updateData = req.body;

        // Check if it's a valid ObjectId
        let query;
        if (ObjectId.isValid(idParam)) {
          // ObjectId update
          if (idParam !== userIdFromToken) {
            return res.status(403).json({ message: "Forbidden access" });
          }
          query = { _id: new ObjectId(idParam) };
        } else {
          // Email update
          if (idParam !== req.decodedToken.email) {
            return res.status(403).json({ message: "Forbidden access" });
          }
          query = { email: idParam };
        }

        const result = await usersCollection.updateOne(query, {
          $set: updateData,
        });

        if (result.matchedCount === 0) {
          return res.status(404).json({ message: "User not found" });
        }

        const updatedUser = await usersCollection.findOne(query);
        res.status(200).json(updatedUser);
      } catch (error) {
        console.error("Profile update error:", error);
        res.status(500).json({ message: "Profile update failed" });
      }
    });

    app.get("/subscriptions/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.decodedToken.email;
      if (email !== decodedEmail) {
        return res.status(403).json({ message: "Forbidden access" });
      }
      const user = await usersCollection.findOne({ email });
      if (user) {
        res.status(200).json(user);
      } else {
        res.status(404).json({ message: "User not found" });
      }
    });

    // subscriptions/${id}
    app.get("/users/subscriptions/:id", verifyToken, async (req, res) => {
      const decodedEmail = req.decodedToken.email;
      const id = req.params.id;

      const user = await usersCollection.findOne({ _id: new ObjectId(id) });

      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      if (user.email !== decodedEmail) {
        return res.status(403).json({ message: "Forbidden access" });
      }

      res.status(200).json(user);
    });

    // POST user (only if not exists)
    app.post("/users", async (req, res) => {
      const email = req.body.email;
      const existingUser = await usersCollection.findOne({ email });
      if (existingUser) {
        return res
          .status(200)
          .send({ message: "User already exists", inserted: false });
      }
      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.send(result);
    });

    app.get("/users", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const { page = 1, limit = 10, search = "" } = req.query;

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const filter = {};
        if (search) {
          filter.name = { $regex: search, $options: "i" }; // case-insensitive search
        }

        const [users, total] = await Promise.all([
          usersCollection
            .find(filter)
            .skip(skip)
            .limit(parseInt(limit))
            .toArray(),
          usersCollection.countDocuments(filter),
        ]);

        res.status(200).send({
          users,
          total,
          page: parseInt(page),
          totalPages: Math.ceil(total / limit),
        });
      } catch (err) {
        console.error("❌ Error getting users:", err);
        res.status(500).send({ message: "Server Error" });
      }
    });

    app.get("/user", async (req, res) => {
      const users = await usersCollection.find().toArray();
      res.send(users);
    });

    // GET user by email
    app.get("/users/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.decodedToken.email;
      if (email.toLowerCase() !== decodedEmail.toLowerCase()) {
        return res.status(403).json({ message: "Forbidden access" });
      }
      const user = await usersCollection.findOne({
        email: email.toLowerCase(),
      });
      if (user) {
        res.status(200).json(user);
      } else {
        res.status(404).json({ message: "User not found" });
      }
    });

    // user role API
    app.get("/users/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const decodedEmail = req.decodedToken?.email;

      if (email !== decodedEmail) {
        return res.status(403).json({ message: "Forbidden" });
      }

      try {
        const user = await usersCollection.findOne({ email });

        if (!user) {
          return res
            .status(404)
            .json({ role: null, message: "User not found" });
        }

        if (!user.status) {
          return res
            .status(404)
            .json({ role: null, message: "User role not found" });
        }

        res.json({ role: user.role });
      } catch (error) {
        console.error("❌ Error fetching user role:", error);
        res.status(500).json({ message: "Server error" });
      }
    });

    // PUT /users/admin/:id
    app.put("/users/admin/:id", async (req, res) => {
      const id = req.params.id;
      const updateDoc = {
        $set: {
          role: "admin",
          user_status: "premium",
        },
      };

      const result = await usersCollection.updateOne(
        { _id: new ObjectId(id) },
        updateDoc
      );
      res.send(result);
    });

    // PUT /users/remove-admin/:id
    app.put("/users/remove-admin/:id", async (req, res) => {
      const id = req.params.id;
      const updateDoc = {
        $set: {
          role: "user",
          user_status: "free",
        },
      };

      try {
        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          updateDoc
        );
        res.send(result);
      } catch (error) {
        console.error("❌ Error removing admin:", error);
        res.status(500).send({ message: "Server error" });
      }
    });

    // publisher CRUD operations
    app.post("/publishers", async (req, res) => {
      try {
        const publisher = req.body;
        const result = await publisherCollection.insertOne(publisher);
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: "Failed to insert publisher" });
      }
    });

    // get all publishers
    app.get("/publishers/all", async (req, res) => {
      try {
        const result = await publisherCollection.find().toArray();
        res.send(result);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch publishers" });
      }
    });

    // ✅ GET /publishers?page=1&limit=8&search=prothom
    app.get("/publishers", verifyToken, async (req, res) => {
      try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 8;
        const search = req.query.search || "";

        const query = {
          name: { $regex: search, $options: "i" }, // case-insensitive
        };

        const total = await publisherCollection.countDocuments(query);
        const publishers = await publisherCollection
          .find(query)
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray();

        res.send({
          total,
          publishers,
        });
      } catch (err) {
        res.status(500).send({ error: "Failed to get publishers" });
      }
    });

    // delete publisher by id
    app.delete("/publishers/:id", async (req, res) => {
      const id = req.params.id;
      try {
        const result = await publisherCollection.deleteOne({
          _id: new ObjectId(id),
        });
        res.send(result);
      } catch (err) {
        res.status(500).send({ error: "Failed to delete publisher" });
      }
    });

    // news CRUD operations
    app.post("/articles", async (req, res) => {
      try {
        const article = req.body;
        article.views = 0;
        article.status = "pending";
        article.isPremium = false;
        const result = await newsCollection.insertOne(article);
        res.send(result);
      } catch (err) {
        console.error("❌ Error inserting article:", err);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // GET all articles
    app.get("/articles/all", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const {
          page = 1,
          limit = 10,
          search = "",
          publisher,
          tags,
        } = req.query;

        const filter = {};

        if (search) {
          filter.title = { $regex: search, $options: "i" }; // case-insensitive
        }

        if (publisher) {
          filter.publisher = publisher;
        }

        if (tags) {
          const tagArray = tags.split(",");
          filter.tags = { $in: tagArray };
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [articles, total] = await Promise.all([
          newsCollection
            .find(filter)
            .sort({ date: -1 }) // 🔥 Sort newest first
            .skip(skip)
            .limit(parseInt(limit))
            .toArray(),
          newsCollection.countDocuments(filter),
        ]);

        res.status(200).send({
          articles,
          total,
          page: parseInt(page),
          totalPages: Math.ceil(total / limit),
        });
      } catch (err) {
        console.error("❌ Error with pagination/filtering:", err);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // GET /articles/all-user
    app.get("/articles/all-user", verifyToken, async (req, res) => {
      try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 6;
        const search = req.query.search || "";
        const publisher = req.query.publisher || "";
        const tags = req.query.tags ? req.query.tags.split(",") : [];

        const query = {
          status: "approved",
        };

        if (search) {
          query.title = { $regex: search, $options: "i" };
        }

        if (publisher) {
          query.publisher = publisher;
        }

        if (tags.length > 0) {
          query.tags = { $in: tags };
        }

        const skip = (page - 1) * limit;

        const articlesCursor = newsCollection
          .find(query)
          .sort({ views: -1 }) // 🔥 Show most viewed first
          .skip(skip)
          .limit(limit);

        const totalCount = await newsCollection.countDocuments(query);
        const articles = await articlesCursor.toArray();

        res.status(200).json({
          articles,
          totalPages: Math.ceil(totalCount / limit),
          currentPage: page,
        });
      } catch (err) {
        console.error("Error fetching articles:", err);
        res.status(500).json({ message: "Internal server error" });
      }
    });

    // GET article by email
    app.get("/articles", verifyToken, async (req, res) => {
      try {
        const { email, page = 1, limit = 10 } = req.query;
        const pageNumber = parseInt(page);
        const pageSize = parseInt(limit);

        const query = { email: email };

        const totalCount = await newsCollection.countDocuments(query);
        const articles = await newsCollection
          .find(query)
          .skip((pageNumber - 1) * pageSize)
          .limit(pageSize)
          .sort({ createdAt: -1 })
          .toArray();

        res.send({ articles, totalCount });
      } catch (err) {
        res.status(500).send({ error: "Failed to fetch user articles." });
      }
    });
    // GET /premiumNews

    app.get("/premiumNews", verifyToken, verifyPremiumUser, async (req, res) => {
      try {
        const { page = 1, limit = 6, search = "", tag } = req.query;
        const query = { status: "approved", isPremium: true };

        if (search) {
          query.title = { $regex: search, $options: "i" };
        }

        if (tag) {
          query.tags = tag; // Make sure tags field in DB is an array of strings
        }

        const total = await newsCollection.countDocuments(query);
        const articles = await newsCollection
          .find(query)
          .sort({ createdAt: -1 })
          .skip((parseInt(page) - 1) * parseInt(limit))
          .limit(parseInt(limit))
          .toArray();

        res.send({ total, articles });
      } catch (err) {
        console.error("Error fetching premium news:", err);
        res.status(500).send({ message: "Internal Server Error" });
      }
    });

    // GET /articles/:id/details
    app.get("/articles/:id/details", verifyToken, verifyStandardUser, async (req, res) => {
      try {
        const { id } = req.params;
        const article = await newsCollection.findOne({
          _id: new ObjectId(id),
          status: "approved",
        });
        if (!article)
          return res.status(404).json({ message: "Article not found" });

        // increment views
        await newsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $inc: { views: 1 } }
        );

        // fetch again or merge views + article
        article.views = (article.views || 0) + 1;
        res.json(article);
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Server error" });
      }
    });

    // server.js or articles route
    app.get("/articles/trending", async (req, res) => {
      const trendingArticles = await newsCollection
        .find({ status: "approved" })
        .sort({ views: -1 }) // Highest view first
        .limit(6) // Top 6 trending
        .toArray();

      res.send(trendingArticles);
    });

    // ✅ APPROVE ARTICLE
    app.patch("/articles/approve/:id", async (req, res) => {
      const id = req.params.id;
      const result = await newsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: "approved" } }
      );
      res.send(result);
    });

    // ✅ DECLINE ARTICLE
    app.patch("/articles/decline/:id", async (req, res) => {
      const id = req.params.id;
      const result = await newsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: "declined" } }
      );
      res.send(result);
    });

    // ✅ MAKE PREMIUM
    app.patch("/articles/premium/:id", async (req, res) => {
      const id = req.params.id;
      const result = await newsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { isPremium: true } }
      );
      res.send(result);
    });

    // ✅ REMOVE PREMIUM (MAKE PUBLIC)
    app.patch("/articles/public/:id", async (req, res) => {
      const id = req.params.id;
      const result = await newsCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { isPremium: false } }
      );
      res.send(result);
    });

    // ✅ DELETE ARTICLE
    app.delete("/articles/:id", async (req, res) => {
      const id = req.params.id;
      const result = await newsCollection.deleteOne({ _id: new ObjectId(id) });
      res.send(result);
    });

    // PATCH /articles/:id
    app.patch("/articles/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const updateData = req.body;

        const result = await newsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateData }
        );

        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to update article", error });
      }
    });

    // DELETE /articles/:id
    app.delete("/articles/:id", async (req, res) => {
      try {
        const { id } = req.params;

        const result = await newsCollection.deleteOne({
          _id: new ObjectId(id),
        });

        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to delete article", error });
      }
    });

    // CRUD tags
    // 🧩 POST a new tag
    app.post("/tag", async (req, res) => {
      const { name } = req.body;
      if (!name) return res.status(400).json({ message: "Tag name required" });

      try {
        const exists = await tagCollection.findOne({ name });
        if (exists)
          return res.status(409).json({ message: "Tag already exists" });

        const result = await tagCollection.insertOne({ name });
        res.status(201).json(result);
      } catch (err) {
        res.status(500).json({ message: "Server error" });
      }
    });

    // ✅ GET all tags (fixed path!)
    app.get("/tag/all", async (req, res) => {
      try {
        const tags = await tagCollection.find().toArray();
        res.status(200).json(tags);
      } catch (err) {
        res.status(500).json({ message: "Failed to fetch tags" });
      }
    });

    // CDAD payment collection

    app.post("/create-payment-intent", async (req, res) => {
      const { amount, email, name } = req.body;

      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: parseInt(amount) * 100,
          currency: "bdt",
          payment_method_types: ["card"],
          metadata: { email, name },
        });

        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        console.error("Payment Intent Error:", error);
        res.status(500).send({ error: "Payment creation failed" });
      }
    });

    app.post("/payments", async (req, res) => {
      const payment = req.body;
      const result = await paymentCollection.insertOne(payment);
      res.send(result);
    });

    // PATCH /users/premium
    app.patch("/users/premium", async (req, res) => {
      const { email, amount, transactionId } = req.body;

      let status = "active";
      if (parseInt(amount) === 999) {
        status = "standard";
      } else if (parseInt(amount) === 1999) {
        status = "premium";
      } else if (parseInt(amount) === 0) {
        status = "free";
      }

      const result = await usersCollection.updateOne(
        { email: email },
        {
          $set: {
            user_status: status,
            transactionId,
            subscriptionDate: new Date(),
          },
        }
      );

      res.send(result);
    });

    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log(
    //   "Pinged your deployment. You successfully connected to MongoDB!"
    // );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Newspaper Server is running");
});
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
