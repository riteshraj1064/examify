import { Aedes } from "aedes";
import net from "net";
import mqtt from "mqtt";
import { sendPushNotification, sendPushBatch } from "./services/pushService.js";
import { sendEmail } from "./services/emailService.js";

const MQTT_PORT = process.env.MQTT_PORT || 1883;

export async function startBroker() {
    // Aedes v1.0+ migration: Use the static createBroker method from the Aedes class
    const broker = await Aedes.createBroker();

    broker.authenticate = (client, username, password, callback) => {
        const envUser = process.env.MQTT_USERNAME || 'admin';
        const envPass = process.env.MQTT_PASSWORD || 'secret';

        if (username === envUser && password?.toString() === envPass) {
            callback(null, true);
        } else {
            const error = new Error('Auth error');
            error.returnCode = 4;
            callback(error, null);
        }
    };

    const server = net.createServer(broker.handle);

    server.listen(MQTT_PORT, () => {
        console.log("🚀 MQTT Broker running on port", MQTT_PORT);
    });

    const localMqttUrl = process.env.MQTT_URL || `mqtt://localhost:${MQTT_PORT}`;
    const localClient = mqtt.connect(localMqttUrl, {
        username: process.env.MQTT_USERNAME || 'admin',
        password: process.env.MQTT_PASSWORD || 'secret'
    });

    localClient.on("connect", () => {
        localClient.subscribe("notifications", (err) => {
            if (err) {
                console.error("Subscription error:", err);
            } else {
                console.log("✅ Local MQTT Client subscribed to 'notifications' topic");
            }
        });
    });

    localClient.on("message", async (topic, message) => {
        if (topic !== "notifications") return;

        try {
            const { type, payload } = JSON.parse(message.toString());
            console.log("📨 Received notification request:", type);

            switch (type) {
                case "email":
                    console.log("Email request received");
                    await sendEmail(payload);
                    break;
                case "push":
                    await sendPushNotification(payload);
                    break;
                case "push_batch":
                    await sendPushBatch(payload.tokens, payload);
                    break;
                default:
                    console.warn("Unknown notification type:", type);
            }
        } catch (err) {
            console.error("Error processing message:", err);
        }
    });

    server.on("error", console.error);
    localClient.on("error", console.error);
}