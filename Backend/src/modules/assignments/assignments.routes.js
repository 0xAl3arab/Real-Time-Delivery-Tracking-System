import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as assignmentsController from "./assignments.controller.js";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

router.get("/unassigned", assignmentsController.listUnassigned);
router.post("/assign", assignmentsController.assignPackages);
router.post("/unassign", assignmentsController.unassignPackages);
router.post("/reassign", assignmentsController.reassignPackages);
router.get("/runs", assignmentsController.listCourierRuns);
router.get("/courier/:courierId", assignmentsController.listCourierPackages);
router.get("/courier/:courierId/run", assignmentsController.getCourierOpenRun);
router.post("/runs", assignmentsController.createCourierRun);
router.put("/runs/:runId/packages", assignmentsController.replaceCourierRunPackages);
router.delete("/runs/:runId", assignmentsController.cancelCourierRun);

export default router;
