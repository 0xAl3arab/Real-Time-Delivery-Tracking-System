import { parsePositiveInt } from "../../utils/validation.js";

const HISTORY_STATUSES = ["DELIVERED", "FAILED", "RETURNED"];

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function parseDateBoundary(raw, isEnd) {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || !raw.trim()) {
    throw badRequest("Date filter must be a valid date string");
  }

  const trimmed = raw.trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const date = new Date(
    isDateOnly
      ? `${trimmed}${isEnd ? "T23:59:59.999Z" : "T00:00:00.000Z"}`
      : trimmed
  );

  if (Number.isNaN(date.getTime())) {
    throw badRequest(`Invalid date: ${raw}`);
  }

  return date;
}

export function validateDateRangeQuery(query) {
  const startDate = parseDateBoundary(query?.startDate, false);
  const endDate = parseDateBoundary(query?.endDate, true);

  if (startDate && endDate && startDate > endDate) {
    throw badRequest("startDate cannot be after endDate");
  }

  return { startDate, endDate };
}

export function validateCashQuery(query) {
  const { startDate, endDate } = validateDateRangeQuery(query);
  const courierIdRaw = query?.courierId;

  let courierId;
  if (courierIdRaw !== undefined) {
    courierId = parsePositiveInt(courierIdRaw);
    if (!courierId) {
      throw badRequest("courierId filter must be a positive integer");
    }
  }

  return { startDate, endDate, courierId };
}

export function validateHistoryQuery(query) {
  const { courierId, shopId, status, page, limit } = query || {};
  const { startDate, endDate } = validateDateRangeQuery(query);

  let parsedCourierId;
  if (courierId !== undefined) {
    parsedCourierId = parsePositiveInt(courierId);
    if (!parsedCourierId) {
      throw badRequest("courierId filter must be a positive integer");
    }
  }

  let parsedShopId;
  if (shopId !== undefined) {
    parsedShopId = parsePositiveInt(shopId);
    if (!parsedShopId) {
      throw badRequest("shopId filter must be a positive integer");
    }
  }

  let parsedStatus;
  if (status !== undefined) {
    if (typeof status !== "string" || !status.trim()) {
      throw badRequest("status filter cannot be empty");
    }
    parsedStatus = status.trim().toUpperCase();
    if (!HISTORY_STATUSES.includes(parsedStatus)) {
      throw badRequest("status filter must be DELIVERED, FAILED, or RETURNED");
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
    startDate,
    endDate,
    courierId: parsedCourierId,
    shopId: parsedShopId,
    status: parsedStatus,
    page: parsedPage,
    limit: parsedLimit,
  };
}
