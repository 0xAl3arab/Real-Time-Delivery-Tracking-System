export function errorHandler(err, req, res, _next) {
  console.error(err);

  const status = err.status || 500;
  let message = err.message || "Request failed";
  if (status === 500) {
    message = "Internal server error";
  }

  const response = { error: message };
  if (err.details) {
    response.details = err.details;
  }

  res.status(status).json(response);
}
