import { Router } from "express";
import { requireAuth } from "../../middleware/authMiddleware.js";
import { getMe, login, logout } from "./auth.controller.js";

const router = Router();

router.post("/login", login);
router.post("/logout", logout);
router.get("/me", requireAuth, getMe);

export default router;
