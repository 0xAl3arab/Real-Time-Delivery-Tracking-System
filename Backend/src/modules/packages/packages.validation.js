import { badRequest, parsePagination, parsePositiveInt } from "../../utils/validation.js";

function requireText(value, message) {
  if (typeof value !== "string" || !value.trim()) {
    throw badRequest(message);
  }
  return value.trim();
}

function parseCoordinate(value, min, max, label) {
  if (value === undefined) return undefined;
  if (value === null) return null;

  const num = Number(value);
  if (
    typeof value === "boolean" ||
    (typeof value === "string" && !value.trim()) ||
    !Number.isFinite(num) ||
    num < min ||
    num > max
  ) {
    throw badRequest(`${label} must be a number between ${min} and ${max}`);
  }
  return num;
}

function parseNonNegativeNumber(value, label) {
  const num = Number(value);
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    typeof value === "boolean" ||
    !Number.isFinite(num) ||
    num < 0
  ) {
    throw badRequest(`${label} must be 0 or greater`);
  }
  return num;
}

export function validatePackageId(rawId) {
  const id = parsePositiveInt(rawId);
  if (!id) {
    throw badRequest("Invalid package ID");
  }
  return id;
}

export function validateTrackingNumber(rawTracking) {
  if (typeof rawTracking !== "string" || !rawTracking.trim()) {
    throw badRequest("Tracking number is required");
  }
  return rawTracking.trim().toUpperCase();
}

export function validateCreatePackage(body) {
  const {
    shopId,
    customerName,
    customerPhone,
    address,
    city,
    latitude,
    longitude,
    description,
    weightKg,
    price,
    amountToCollect,
    productPrice,
    paymentMethod,
  } = body || {};

  const parsedShopId = parsePositiveInt(shopId);
  if (!parsedShopId) {
    throw badRequest("Valid shopId is required");
  }

  const cleanCustomerName = requireText(customerName, "customerName is required");
  const cleanCustomerPhone = requireText(customerPhone, "customerPhone is required");
  const cleanAddress = requireText(address, "address is required");
  const cleanCity = requireText(city, "city is required");

  const parsedLat = parseCoordinate(latitude, -90, 90, "latitude");
  const parsedLng = parseCoordinate(longitude, -180, 180, "longitude");

  if (description !== undefined && description !== null && typeof description !== "string") {
    throw badRequest("description must be a string");
  }

  const parsedWeight = Number(weightKg);
  if (
    weightKg === undefined ||
    weightKg === null ||
    typeof weightKg === "boolean" ||
    !Number.isFinite(parsedWeight) ||
    parsedWeight <= 0
  ) {
    throw badRequest("weightKg must be greater than 0");
  }

  const collected = amountToCollect ?? price ?? productPrice;
  const parsedPrice =
    collected === undefined ? 0 : parseNonNegativeNumber(collected, "amountToCollect");

  const method = paymentMethod === undefined ? "COD" : String(paymentMethod).trim().toUpperCase();
  if (method !== "COD") {
    throw badRequest("Only COD paymentMethod is supported in v1");
  }

  return {
    shopId: parsedShopId,
    customerName: cleanCustomerName,
    customerPhone: cleanCustomerPhone,
    address: cleanAddress,
    city: cleanCity,
    latitude: parsedLat ?? null,
    longitude: parsedLng ?? null,
    description: typeof description === "string" && description.trim() ? description.trim() : null,
    weightKg: parsedWeight,
    price: parsedPrice,
    paymentMethod: "COD",
  };
}

export function validateListPackagesQuery(query) {
  const { status, shopId, city, search, page, limit } = query || {};

  let parsedStatus;
  if (status !== undefined) {
    if (typeof status !== "string" || !status.trim()) {
      throw badRequest("status filter cannot be empty");
    }
    parsedStatus = status.trim().toUpperCase();
  }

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

  let parsedSearch;
  if (search !== undefined) {
    if (typeof search !== "string") {
      throw badRequest("search must be a string");
    }
    if (search.trim()) {
      parsedSearch = search.trim();
    }
  }

  return {
    status: parsedStatus,
    shopId: parsedShopId,
    city: parsedCity,
    search: parsedSearch,
    ...parsePagination(page, limit),
  };
}

export function validateFailedPackagesQuery(query) {
  const { shopId, courierId, city, page, limit } = query || {};

  let parsedShopId;
  if (shopId !== undefined) {
    parsedShopId = parsePositiveInt(shopId);
    if (!parsedShopId) {
      throw badRequest("shopId filter must be a positive integer");
    }
  }

  let parsedCourierId;
  if (courierId !== undefined) {
    parsedCourierId = parsePositiveInt(courierId);
    if (!parsedCourierId) {
      throw badRequest("courierId filter must be a positive integer");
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

  return {
    shopId: parsedShopId,
    courierId: parsedCourierId,
    city: parsedCity,
    ...parsePagination(page, limit),
  };
}

export function validateUpdatePackage(body) {
  const {
    customerName,
    customerPhone,
    address,
    city,
    latitude,
    longitude,
    description,
    weightKg,
    price,
    amountToCollect,
    productPrice,
  } = body || {};

  const data = {};

  if (customerName !== undefined) {
    data.customerName = requireText(customerName, "customerName cannot be empty");
  }

  if (customerPhone !== undefined) {
    data.customerPhone = requireText(customerPhone, "customerPhone cannot be empty");
  }

  if (address !== undefined) {
    data.address = requireText(address, "address cannot be empty");
  }

  if (city !== undefined) {
    data.city = requireText(city, "city cannot be empty");
  }

  if (latitude !== undefined) {
    data.latitude = parseCoordinate(latitude, -90, 90, "latitude");
  }

  if (longitude !== undefined) {
    data.longitude = parseCoordinate(longitude, -180, 180, "longitude");
  }

  if (description !== undefined) {
    if (description !== null && typeof description !== "string") {
      throw badRequest("description must be a string or null");
    }
    data.description =
      typeof description === "string" && description.trim() ? description.trim() : null;
  }

  if (weightKg !== undefined) {
    const parsedWeight = Number(weightKg);
    if (
      weightKg === null ||
      typeof weightKg === "boolean" ||
      !Number.isFinite(parsedWeight) ||
      parsedWeight <= 0
    ) {
      throw badRequest("weightKg must be greater than 0");
    }
    data.weightKg = parsedWeight;
  }

  const collected = amountToCollect ?? price ?? productPrice;
  if (collected !== undefined) {
    data.price = parseNonNegativeNumber(collected, "amountToCollect");
  }

  if (Object.keys(data).length === 0) {
    throw badRequest("No valid fields provided to update");
  }

  return data;
}
