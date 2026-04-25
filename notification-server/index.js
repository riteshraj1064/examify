import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { startBroker } from "./mqttBroker.js";
import { connectDB } from "./config/db.js";
import os from "os";

dotenv.config();

const app = express();
const PORT = process.env.NOTIFICATION_SERVER_PORT || 5001;

global.apiHits = global.apiHits || 0;
app.use((req, res, next) => {
    global.apiHits++;
    next();
});

const allowedOrigins = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : ['http://localhost:3000', 'http://localhost:8081'];
app.use(cors({ origin: allowedOrigins }));

app.use(express.json());

// Detailed system health endpoint
app.get("/health", (req, res) => {
    try {
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;
        
        res.status(200).json({
            success: true,
            data: {
                server: "Notification Microservice",
                status: "Operational",
                apiHits: global.apiHits,
                memory: {
                    totalMb: (totalMem / 1024 / 1024).toFixed(2),
                    usedMb: (usedMem / 1024 / 1024).toFixed(2),
                    freeMb: (freeMem / 1024 / 1024).toFixed(2),
                    usagePercent: ((usedMem / totalMem) * 100).toFixed(2)
                },
                processMemory: {
                    rssMb: (process.memoryUsage().rss / 1024 / 1024).toFixed(2)
                },
                cpu: {
                    cores: os.cpus().length,
                    loadAvg: os.loadavg()
                },
                uptime: {
                    osSeconds: os.uptime(),
                    processSeconds: process.uptime()
                },
                timestamp: new Date()
            }
        });
    } catch(err) {
        res.status(500).json({ success: false, message: "Error collecting stats" });
    }
});

app.listen(PORT, async () => {
    console.log(`Notification Microservice running on port ${PORT}`);
    
    // Connect to MongoDB
    await connectDB();
    
    // Start internal Aedes MQTT broker and consumer
    await startBroker();
});
