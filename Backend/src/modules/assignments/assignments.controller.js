import * as assignmentsService from "./assignments.service.js";
import {
  validateAssignInput,
  validateCourierPackagesParams,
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
  const packages = await assignmentsService.assignPackages(input);
  res.json({ packages });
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
