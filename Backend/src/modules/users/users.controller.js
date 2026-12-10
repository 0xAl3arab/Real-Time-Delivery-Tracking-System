import * as usersService from "./users.service.js";

export async function listUsers(req, res) {
  await usersService.notImplemented();
  res.status(501).json({ error: "Users module not implemented yet" });
}
