import { parsePositiveInt } from "../../utils/validation.js";

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function parseCoordinate(value, min, max, label) {
  if (value === undefined) return undefined;
  if (value === null) return null;

  const num = Number(value);
  if (typeof value === "boolean" || !Number.isFinite(num) || num < min || num > max) {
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

export function validatePackageCoordinates(body) {
  const latitude = parseCoordinate(body?.latitude, -90, 90, "latitude");
  const longitude = parseCoordinate(body?.longitude, -180, 180, "longitude");
  if (latitude === undefined || longitude === undefined || latitude === null || longitude === null) {
    throw badRequest("Both latitude and longitude are required");
  }
  return { latitude, longitude };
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

  if (typeof customerName !== "string" || !customerName.trim()) {
    throw badRequest("customerName is required");
  }
  if (typeof customerPhone !== "string" || !customerPhone.trim()) {
    throw badRequest("customerPhone is required");
  }
  if (typeof address !== "string" || !address.trim()) {
    throw badRequest("address is required");
  }
  if (typeof city !== "string" || !city.trim()) {
    throw badRequest("city is required");
  }

  const parsedLat = parseCoordinate(latitude, -90, 90, "latitude");
  const parsedLng = parseCoordinate(longitude, -180, 180, "longitude");
  if ((parsedLat === null) !== (parsedLng === null)) {
    throw badRequest("Provide both latitude and longitude, or leave both empty");
  }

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

  const parsedProductPrice = productPrice === undefined
    ? 0
    : parseNonNegativeNumber(productPrice, "productPrice");
  const collected = amountToCollect ?? price ?? 0;
  const parsedPrice =
    collected === undefined ? 0 : parseNonNegativeNumber(collected, "amountToCollect");

  const method = paymentMethod === undefined ? "COD" : String(paymentMethod).trim().toUpperCase();
  if (method !== "COD") {
    throw badRequest("Only COD paymentMethod is supported in v1");
  }

  return {
    shopId: parsedShopId,
    customerName: customerName.trim(),
    customerPhone: customerPhone.trim(),
    address: address.trim(),
    city: city.trim(),
    latitude: parsedLat ?? null,
    longitude: parsedLng ?? null,
    description: typeof description === "string" && description.trim() ? description.trim() : null,
    weightKg: parsedWeight,
    price: parsedPrice,
    productPrice: parsedProductPrice,
    amountToCollect: parsedPrice,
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

  const parsedPage = page === undefined ? 1 : parsePositiveInt(page);
  if (!parsedPage) {
    throw badRequest("page must be a positive integer");
  }

  const parsedLimit = limit === undefined ? 10 : parsePositiveInt(limit);
  if (!parsedLimit || parsedLimit > 100) {
    throw badRequest("limit must be an integer between 1 and 100");
  }

  return {
    status: parsedStatus,
    shopId: parsedShopId,
    city: parsedCity,
    search: parsedSearch,
    page: parsedPage,
    limit: parsedLimit,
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
    courierId: parsedCourierId,
    city: parsedCity,
    page: parsedPage,
    limit: parsedLimit,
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
    if (typeof customerName !== "string" || !customerName.trim()) {
      throw badRequest("customerName cannot be empty");
    }
    data.customerName = customerName.trim();
  }

  if (customerPhone !== undefined) {
    if (typeof customerPhone !== "string" || !customerPhone.trim()) {
      throw badRequest("customerPhone cannot be empty");
    }
    data.customerPhone = customerPhone.trim();
  }

  if (address !== undefined) {
    if (typeof address !== "string" || !address.trim()) {
      throw badRequest("address cannot be empty");
    }
    data.address = address.trim();
  }

  if (city !== undefined) {
    if (typeof city !== "string" || !city.trim()) {
      throw badRequest("city cannot be empty");
    }
    data.city = city.trim();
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

  if (productPrice !== undefined) {
    data.productPrice = parseNonNegativeNumber(productPrice, "productPrice");
  }

  const collected = amountToCollect ?? price;
  if (collected !== undefined) {
    data.price = parseNonNegativeNumber(collected, "amountToCollect");
    data.amountToCollect = data.price;
  }

  if (Object.keys(data).length === 0) {
    throw badRequest("No valid fields provided to update");
  }

  return data;
}
