"use client";

import { apiFetch } from "@/app/lib/api";
import type { Profile, ProfileResponse } from "@/app/lib/types";

let cachedProfile: Profile | null | undefined;
let profileRequest: Promise<Profile | null> | null = null;

export function readCachedProfile(): Profile | null {
  return cachedProfile ?? null;
}

export function getCachedProfile(force = false): Promise<Profile | null> {
  if (!force && cachedProfile !== undefined) {
    return Promise.resolve(cachedProfile);
  }

  if (!force && profileRequest) {
    return profileRequest;
  }

  profileRequest = apiFetch<ProfileResponse>("/users/profile")
    .then((data) => {
      cachedProfile = data.profile;
      return cachedProfile;
    })
    .catch(() => {
      cachedProfile = null;
      return null;
    })
    .finally(() => {
      profileRequest = null;
    });

  return profileRequest;
}

export function clearProfileCache() {
  cachedProfile = undefined;
  profileRequest = null;
}
