import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as usersController from "./users.controller.js";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));
router.get("/", usersController.listUsers);

export default router;
