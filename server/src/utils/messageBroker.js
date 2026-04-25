import mqtt from "mqtt";
import dotenv from "dotenv";
dotenv.config();

let client = null;
const MQTT_URL = process.env.MQTT_URL || "mqtt://localhost:1883";
const TOPIC = "notifications";
console.log(MQTT_URL, process.env.MQTT_USERNAME, process.env.MQTT_PASSWORD);

export const connectMessageBroker = async () => {
    return new Promise((resolve) => {
        const options = {
            username: process.env.MQTT_USERNAME || 'admin',
            password: process.env.MQTT_PASSWORD || 'secret'
        };
        client = mqtt.connect(MQTT_URL, options);

        client.on("connect", () => {
            console.log("✅ Main Backend connected to Notification MQTT Broker");
            resolve();
        });

        client.on("error", (err) => {
            console.error("Main Backend MQTT Error:", err.message);
            // Non-fatal, just log it. Client auto-reconnects.
        });
    });
};

export const sendNotificationToQueue = async (type, payload) => {
    if (!client || !client.connected) {
        console.warn("MQTT client not ready. Message might be queued internally or dropped.");
    }

    const message = JSON.stringify({ type, payload });
    // Publish to the 'notifications' topic
    client.publish(TOPIC, message, (err) => {
        if (err) console.error("Error publishing notification:", err);
        else console.log(`Notification sent to broker (${type})`);
    });
};
