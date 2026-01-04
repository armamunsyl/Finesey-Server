const express = require("express");
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const jwt = require("jsonwebtoken");
require('dotenv').config();
const cors = require('cors');
const app = express();
const port = process.env.PORT || 3000;

//fineaseDB
//e4cE4MZnrztUWi2y



app.use(cors());
app.use(express.json())

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.zazcspq.mongodb.net/?appName=Cluster0`;

const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

app.get('/', (req, res) => {
    res.send("user server is available");
})

async function run() {
    try {
        // await client.connect();
        const db = client.db("fineaseDB");
        const transactionCollection = db.collection("transactions");
        const userCollection = db.collection("users");

        const verifyJWT = (req, res, next) => {
            const authHeader = req.headers.authorization;
            if (!authHeader) {
                return res.status(401).send({ message: "Unauthorized access" });
            }

            const token = authHeader.split(" ")[1];
            jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
                if (err) {
                    return res.status(403).send({ message: "Forbidden access" });
                }
                req.decoded = decoded;
                next();
            });
        };

        const verifyAdminOrDemo = async (req, res, next) => {
            const email = req.decoded?.email;
            if (!email) {
                return res.status(401).send({ message: "Unauthorized access" });
            }
            const user = await userCollection.findOne({ email });
            if (!user || !["admin", "demo-admin"].includes(user.role)) {
                return res.status(403).send({ message: "Forbidden access" });
            }
            next();
        };

        app.get("/", (req, res) => {
            res.send("FinEase server is running successfully!");
        });

        app.post("/jwt", (req, res) => {
            const { email } = req.body;
            if (!email) {
                return res.status(400).send({ message: "Email is required" });
            }

            const token = jwt.sign({ email }, process.env.JWT_SECRET, {
                expiresIn: "1h",
            });
            res.send({ token });
        });

        app.post("/users", verifyJWT, async (req, res) => {
            const { email, name, photoURL } = req.body || {};
            if (!email || email !== req.decoded.email) {
                return res.status(403).send({ message: "Forbidden access" });
            }

            const updateDoc = {
                $set: {
                    name: name || "",
                    photoURL: photoURL || "",
                },
                $setOnInsert: {
                    email,
                    role: "user",
                    createdAt: new Date(),
                },
            };

            const result = await userCollection.updateOne(
                { email },
                updateDoc,
                { upsert: true }
            );
            res.send(result);
        });

        app.get("/users/role", verifyJWT, async (req, res) => {
            const email = req.query.email;
            if (!email || email !== req.decoded.email) {
                return res.status(403).send({ message: "Forbidden access" });
            }
            const user = await userCollection.findOne({ email });
            res.send({ role: user?.role || "user" });
        });

        app.get("/users", verifyJWT, verifyAdminOrDemo, async (req, res) => {
            const result = await userCollection
                .find({})
                .sort({ createdAt: -1 })
                .toArray();
            res.send(result);
        });

        app.patch("/users/:id/role", verifyJWT, verifyAdminOrDemo, async (req, res) => {
            const id = req.params.id;
            const { role } = req.body || {};
            if (!["admin", "demo-admin", "user"].includes(role)) {
                return res.status(400).send({ message: "Invalid role" });
            }
            const result = await userCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: { role } }
            );
            res.send(result);
        });

        app.delete("/users/:id", verifyJWT, verifyAdminOrDemo, async (req, res) => {
            const id = req.params.id;
            const result = await userCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });

        app.get("/users/analytics", verifyJWT, verifyAdminOrDemo, async (req, res) => {
            const pipeline = [
                { $match: { createdAt: { $type: "date" } } },
                {
                    $group: {
                        _id: {
                            year: { $year: "$createdAt" },
                            month: { $month: "$createdAt" },
                        },
                        count: { $sum: 1 },
                    },
                },
                { $sort: { "_id.year": 1, "_id.month": 1 } },
            ];

            const raw = await userCollection.aggregate(pipeline).toArray();
            const data = raw.map((item) => ({
                month: `${item._id.year}-${String(item._id.month).padStart(2, "0")}`,
                count: item.count,
            }));
            res.send(data);
        });

        app.post("/transactions", verifyJWT, async (req, res) => {
            const transaction = req.body;
            if (transaction.userEmail !== req.decoded.email) {
                return res.status(403).send({ message: "Forbidden access" });
            }
            const result = await transactionCollection.insertOne(transaction);
            res.send(result);
        });

        app.get("/transactions", verifyJWT, async (req, res) => {
            const email = req.query.email;
            if (!email || email !== req.decoded.email) {
                return res.status(403).send({ message: "Forbidden access" });
            }
            const query = { userEmail: email };
            const result = await transactionCollection.find(query).sort({ date: -1 }).toArray();
            res.send(result);
        });

        app.patch("/transactions/:id", verifyJWT, async (req, res) => {
            const id = req.params.id;
            const updatedData = req.body;
            const filter = { _id: new ObjectId(id) };
            const existing = await transactionCollection.findOne(filter);
            if (!existing) {
                return res.status(404).send({ message: "Transaction not found" });
            }
            if (existing.userEmail !== req.decoded.email) {
                return res.status(403).send({ message: "Forbidden access" });
            }

            const updateDoc = {
                $set: {
                    type: updatedData.type,
                    category: updatedData.category,
                    amount: updatedData.amount,
                    description: updatedData.description,
                    date: updatedData.date,
                }
            }

            const result = await transactionCollection.updateOne(filter, updateDoc);
            res.send(result);
        });

        app.delete("/transactions/:id", verifyJWT, async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };
            const existing = await transactionCollection.findOne(query);
            if (!existing) {
                return res.status(404).send({ message: "Transaction not found" });
            }
            if (existing.userEmail !== req.decoded.email) {
                return res.status(403).send({ message: "Forbidden access" });
            }
            const result = await transactionCollection.deleteOne(query);
            res.send(result);
        });

        // console.log("✅ MongoDB connected & FinEase routes active!");
    } finally {
    }
}
run().catch(console.dir);


app.listen(port, () => {
    // console.log(`finease server is running on port: ${port}`)
});
