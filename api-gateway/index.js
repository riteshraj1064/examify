import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import cors from 'cors';
import dotenv from 'dotenv';
import morgan from 'morgan';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5005;

// Middleware
app.use(morgan('dev'));

// Robust CORS Configuration
const allowedOrigins = process.env.ALLOWED_ORIGINS 
    ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim()) 
    : ['*'];

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl)
        if (!origin || allowedOrigins.includes('*')) return callback(null, true);
        if (allowedOrigins.indexOf(origin) !== -1) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    credentials: true
}));

// Health Check
app.get('/health', (req, res) => {
    res.json({
        status: 'API Gateway is running',
        timestamp: new Date(),
        uptime: process.uptime()
    });
});

// Proxy Rules
// 1. Main Backend
app.use('/api/main', createProxyMiddleware({
    target: process.env.MAIN_SERVER_URL || 'http://localhost:5000',
    changeOrigin: true,
    pathRewrite: {
        '^/api/main': '/api', // rewrite /api/main to /api
    },
    onProxyReq: (proxyReq, req, res) => {
        // Fix for body parsing in POST/PUT requests
        if (req.body) {
            let bodyData = JSON.stringify(req.body);
            proxyReq.setHeader('Content-Length', Buffer.byteLength(bodyData));
            proxyReq.write(bodyData);
        }
    }
}));

// 2. Payment Microservice
app.use('/api/payment', createProxyMiddleware({
    target: process.env.PAYMENT_SERVER_URL || 'http://localhost:5002',
    changeOrigin: true,
    pathRewrite: {
        '^/api/payment': '/api/payment', // rewrite /api/payment to /api/payment
    }
}));

// 3. Notification Microservice
app.use('/api/notification', createProxyMiddleware({
    target: process.env.NOTIFICATION_SERVER_URL || 'http://localhost:5001',
    changeOrigin: true,
    pathRewrite: {
        '^/api/notification': '/', // rewrite /api/notification to /
    }
}));

app.listen(PORT, () => {
    console.log(`🚀 API Gateway running on http://localhost:${PORT}`);
    console.log(`🔗 Main Server: ${process.env.MAIN_SERVER_URL || 'http://localhost:5000'}`);
    console.log(`🔗 Payment Server: ${process.env.PAYMENT_SERVER_URL || 'http://localhost:5002'}`);
    console.log(`🔗 Notification Server: ${process.env.NOTIFICATION_SERVER_URL || 'http://localhost:5001'}`);
});
