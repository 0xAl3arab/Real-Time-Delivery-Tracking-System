import { loginWithCredentials } from "./auth.service.js";
import { validateLoginInput } from "./auth.validation.js";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 24 * 60 * 60 * 1000,
};

export async function login(req, res) {
  const credentials = validateLoginInput(req.body);
  const { user, token } = await loginWithCredentials(credentials);

  res.cookie("token", token, COOKIE_OPTIONS);
  res.json({ user });
}

export function logout(req, res) {
  res.clearCookie("token", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  res.json({ message: "Logged out successfully" });
}

export function getMe(req, res) {
  res.json({ user: req.user });
}
