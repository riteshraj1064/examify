import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import mqtt from "mqtt";
import paymentRoutes from "./routes/paymentRoutes.js";

const app = express();

const allowedOrigins = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : ['http://localhost:3000', 'http://localhost:8081'];
app.use(cors({ origin: allowedOrigins }));

// Razorpay Webhooks require raw body for signature validation
app.use("/api/payment/webhook", express.raw({ type: "application/json" }));

app.use(express.json());

// ── Connect DB ──────────────────────────────────────────────────────
// IMPORTANT: We import models from the main server folder. Those models use 
// the Mongoose instance from '../server/node_modules'. We must connect 
// using THAT instance to avoid "buffering timed out" errors.
import { Plan } from "./models/Plan.js";
const mongooseInstance = Plan?.base || mongoose;

mongooseInstance.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/mydream")
    .then(() => console.log("✅ Payment Server: Connected to MongoDB (Shared Instance)"))
    .catch(err => console.error("❌ Payment Server: MongoDB connection error:", err));

// Also listen for general connection events on the default instance just in case
mongoose.connection.on('error', err => console.error('Default Mongoose Error:', err));

// Connect to MQTT Notification Broker
const MQTT_URL = process.env.MQTT_URL || "mqtt://localhost:1883";
const mqttOptions = {
    username: process.env.MQTT_USERNAME || 'admin',
    password: process.env.MQTT_PASSWORD || 'secret'
};
const mqttClient = mqtt.connect(MQTT_URL, mqttOptions);

mqttClient.on("connect", () => {
    console.log("✅ Payment Server: Connected to Notification MQTT Broker");
});

mqttClient.on("error", (err) => {
    console.error("Payment Server MQTT Error:", err.message);
});

// Expose mqttClient globally so controllers can access it
export { mqttClient };

app.get("/health", (req, res) => res.send("Payment server is healthy"));

app.use("/api/payment", paymentRoutes);

const PORT = process.env.PAYMENT_SERVER_PORT || 5002;
app.listen(PORT, () => {
    console.log(`Payment Server running on port ${PORT}`);
});
