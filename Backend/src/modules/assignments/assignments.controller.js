import * as assignmentsService from "./assignments.service.js";
import {
  validateAssignInput,
  validateCreateRunInput,
  validateCourierPackagesParams,
  validateRunId,
  validateRunPackageList,
  validateUnassignedQuery,
  validateUnassignInput,
} from "./assignments.validation.js";

export async function listUnassigned(req, res) {
  const filters = validateUnassignedQuery(req.query);
  const result = await assignmentsService.listUnassignedPackages(filters);
  res.json(result);
}

export async function assignPackages(req, res) {
  const input = validateAssignInput(req.body);
  const result = await assignmentsService.assignPackages(input);
  res.status(201).json(result);
}

export async function unassignPackages(req, res) {
  const input = validateUnassignInput(req.body);
  const packages = await assignmentsService.unassignPackages(input);
  res.json({ packages });
}

export async function reassignPackages(req, res) {
  const input = validateAssignInput(req.body);
  const packages = await assignmentsService.reassignPackages(input);
  res.json({ packages });
}

export async function listCourierPackages(req, res) {
  const filters = validateCourierPackagesParams(req.params, req.query);
  const result = await assignmentsService.listCourierPackages(filters);
  res.json(result);
}

export async function getCourierOpenRun(req, res) {
  const { courierId } = validateCourierPackagesParams(req.params, {});
  const run = await assignmentsService.getCourierOpenRun(courierId);
  res.json({ run });
}

export async function listCourierRuns(req, res) {
  const runs = await assignmentsService.listCourierRuns();
  res.json({ runs });
}

export async function createCourierRun(req, res) {
  const input = validateCreateRunInput(req.body);
  const run = await assignmentsService.createCourierRun(input);
  res.status(201).json({ run });
}

export async function replaceCourierRunPackages(req, res) {
  const runId = validateRunId(req.params.runId);
  const { packageIds } = validateRunPackageList(req.body);
  const run = await assignmentsService.replaceCourierRunPackages({ runId, packageIds });
  res.json({ run });
}

export async function cancelCourierRun(req, res) {
  const runId = validateRunId(req.params.runId);
  const result = await assignmentsService.cancelCourierRun(runId);
  res.json(result);
}
