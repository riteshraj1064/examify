import jwt from "jsonwebtoken";
import dotenv from "dotenv";
dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || "your_super_secret_jwt_key";

/**
 * Lightweight auth middleware for the payment server.
 * We do NOT hit the DB here — we just verify the JWT signature.
 * The user's id is extracted from the token payload and attached to req.user.
 */
export const protect = (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
        token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
        return res.status(401).json({ message: "Not authorized — no token provided" });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        // Attach minimal user info to the request
        req.user = {
            id: decoded.id,
            role: decoded.role || "USER",
        };
        next();
    } catch (err) {
        return res.status(401).json({ message: "Not authorized — invalid or expired token" });
    }
};
