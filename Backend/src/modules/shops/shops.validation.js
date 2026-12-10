import { parsePositiveInt } from "../../utils/validation.js";

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

export function validateShopId(rawId) {
  const id = parsePositiveInt(rawId);
  if (!id) {
    throw badRequest("Invalid shop ID");
  }
  return id;
}

export function validateCreateShop(body) {
  const { name, phone, address } = body || {};

  if (typeof name !== "string" || !name.trim()) {
    throw badRequest("Shop name is required");
  }
  if (typeof phone !== "string" || !phone.trim()) {
    throw badRequest("Shop phone is required");
  }
  if (typeof address !== "string" || !address.trim()) {
    throw badRequest("Shop address is required");
  }

  return {
    name: name.trim(),
    phone: phone.trim(),
    address: address.trim(),
  };
}

export function validateListShopsQuery(query) {
  const { isActive, search, page, limit } = query || {};

  let parsedIsActive;
  if (isActive !== undefined) {
    if (isActive !== "true" && isActive !== "false") {
      throw badRequest("isActive filter must be 'true' or 'false'");
    }
    parsedIsActive = isActive === "true";
  }

  let parsedSearch;
  if (search !== undefined) {
    if (typeof search !== "string") {
      throw badRequest("search must be a string");
    }
    const trimmed = search.trim();
    if (trimmed) {
      parsedSearch = trimmed;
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
    isActive: parsedIsActive,
    search: parsedSearch,
    page: parsedPage,
    limit: parsedLimit,
  };
}

export function validateUpdateShop(body) {
  const { name, phone, address } = body || {};
  const data = {};

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      throw badRequest("Shop name cannot be empty");
    }
    data.name = name.trim();
  }

  if (phone !== undefined) {
    if (typeof phone !== "string" || !phone.trim()) {
      throw badRequest("Shop phone cannot be empty");
    }
    data.phone = phone.trim();
  }

  if (address !== undefined) {
    if (typeof address !== "string" || !address.trim()) {
      throw badRequest("Shop address cannot be empty");
    }
    data.address = address.trim();
  }

  if (Object.keys(data).length === 0) {
    throw badRequest("At least one of name, phone, or address must be provided");
  }

  return data;
}

export function validateUpdateShopStatus(body) {
  const { isActive } = body || {};

  if (typeof isActive !== "boolean") {
    throw badRequest("isActive must be a boolean");
  }

  return { isActive };
}
