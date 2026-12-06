export function resolveProfileRole(profile) {
  if (["super_admin", "admin", "dono", "gp"].includes(profile.role)) {
    return profile.role;
  }

  if (["admin", "dono", "super_admin", "gp"].includes(profile.cargo)) {
    return profile.cargo;
  }

  return profile.role || profile.cargo || "consultor";
}
