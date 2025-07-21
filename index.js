const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const app = express();
dotenv.config();

const PORT = process.env.PORT || 5000;
const { MongoClient, ServerApiVersion } = require("mongodb");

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

async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();

    const database = client.db("newspaperDB");
    const newsCollection = database.collection("news");
    const usersCollection = database.collection("users");

    // user API
    app.post("/users", async (req, res) => {
      const user = req.body;
      try {
        const result = await usersCollection.insertOne(user);
        res.status(201).send(result);
      } catch (err) {
        console.error("❌ Error inserting user:", err);
        res.status(500).send({ message: "Server Error" });
      }
    });

    app.get("/users", async (req, res) => {
      try {
        const users = await usersCollection.find().toArray();
        res.status(200).send(users);
      } catch (err) {
        console.error("❌ Error getting users:", err);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // single user data by email
    app.get("/users/:email", async (req, res) => {
      const email = req.params.email;
      try {
        const user = await usersCollection.findOne({ email });
        if (!user) {
          return res.status(404).send({ message: "User not found" });
        }
        res.status(200).send(user);
      } catch (err) {
        console.error("❌ Error getting user:", err);
        res.status(500).send({ message: "Server Error" });
      }
      
    });

    // user role API
    app.get("/users/:email/role", async (req, res) => {
      const email = req.params.email;
      try {
        const user = await usersCollection.findOne({ email });
        if (!user) {
          return res.status(404).send({ message: "User not found" });
        }
        res.status(200).send({ role: user.role });
      } catch (err) {
        console.error("❌ Error getting user role:", err);
        res.status(500).send({ message: "Server Error" });
      }
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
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