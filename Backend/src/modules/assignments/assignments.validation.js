import { parsePositiveInt } from "../../utils/validation.js";

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function parsePackageIds(packageIds) {
  if (!Array.isArray(packageIds) || packageIds.length === 0) {
    throw badRequest("packageIds must be a non-empty array");
  }

  const parsed = packageIds.map((id) => parsePositiveInt(id));
  if (parsed.some((id) => !id)) {
    throw badRequest("All packageIds must be positive integers");
  }

  return [...new Set(parsed)];
}

export function validateUnassignedQuery(query) {
  const { shopId, city, page, limit } = query || {};

  let parsedShopId;
  if (shopId !== undefined) {
    parsedShopId = parsePositiveInt(shopId);
    if (!parsedShopId) {
      throw badRequest("shopId filter must be a positive integer");
    }
  }

  let parsedCity;
  if (city !== undefined) {
    if (typeof city !== "string") {
      throw badRequest("city filter must be a string");
    }
    if (city.trim()) {
      parsedCity = city.trim();
    }
  }

  const parsedPage = page === undefined ? 1 : parsePositiveInt(page);
  if (!parsedPage) {
    throw badRequest("page must be a positive integer");
  }

  const parsedLimit = limit === undefined ? 10 : parsePositiveInt(limit);
  if (!parsedLimit || parsedLimit > 100) {
    throw badRequest("limit must be an integer between 1 and 100");
  }

  return {
    shopId: parsedShopId,
    city: parsedCity,
    page: parsedPage,
    limit: parsedLimit,
  };
}

export function validateAssignInput(body) {
  const { courierId, packageIds } = body || {};

  const parsedCourierId = parsePositiveInt(courierId);
  if (!parsedCourierId) {
    throw badRequest("Valid courierId is required");
  }

  return {
    courierId: parsedCourierId,
    packageIds: parsePackageIds(packageIds),
  };
}

export function validateCreateRunInput(body) {
  const courierId = parsePositiveInt(body?.courierId);
  if (!courierId) throw badRequest("Valid courierId is required");
  return { courierId, packageIds: parsePackageIds(body?.packageIds) };
}

export function validateRunPackageList(body) {
  return { packageIds: parsePackageIds(body?.packageIds) };
}

export function validateRunId(rawId) {
  const runId = parsePositiveInt(rawId);
  if (!runId) throw badRequest("Invalid run ID");
  return runId;
}

export function validateUnassignInput(body) {
  const { packageIds } = body || {};
  return {
    packageIds: parsePackageIds(packageIds),
  };
}

export function validateCourierPackagesParams(params, query) {
  const courierId = parsePositiveInt(params?.courierId);
  if (!courierId) {
    throw badRequest("Invalid courierId");
  }

  let status;
  if (query?.status !== undefined) {
    if (typeof query.status !== "string" || !query.status.trim()) {
      throw badRequest("status filter cannot be empty");
    }
    status = query.status.trim().toUpperCase();
  }

  return { courierId, status };
}
