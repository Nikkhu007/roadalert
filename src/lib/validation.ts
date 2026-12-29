import { z } from "zod";
import {
  HAZARD_CATEGORIES,
  HAZARD_SEVERITIES,
  HAZARD_STATUSES,
  MAP_BOUNDS,
  MAX_PAGE_SIZE,
  DEFAULT_PAGE_SIZE,
} from "./constants";

export const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address")
    .max(160, "Email is too long"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(60, "Display name is too long"),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(160),
  password: z.string().min(1, "Password is required").max(128),
});

export const createHazardSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Give a short clear warning (min 5 chars)")
    .max(100, "Keep title under 100 characters"),
  description: z
    .string()
    .trim()
    .max(400, "Keep details under 400 characters")
    .optional()
    .default(""),
  category: z.enum(HAZARD_CATEGORIES),
  severity: z.enum(HAZARD_SEVERITIES),
  lat: z
    .number()
    .finite()
    .min(MAP_BOUNDS.minLat - 0.1, "Location outside supported Pune/PCMC corridor")
    .max(MAP_BOUNDS.maxLat + 0.1, "Location outside supported Pune/PCMC corridor"),
  lng: z
    .number()
    .finite()
    .min(MAP_BOUNDS.minLng - 0.1, "Location outside supported Pune/PCMC corridor")
    .max(MAP_BOUNDS.maxLng + 0.1, "Location outside supported Pune/PCMC corridor"),
  area: z.string().trim().min(2, "Select or enter an area").max(60),
  landmark: z.string().trim().max(120).optional().default(""),
  ttlMinutes: z.number().int().min(15).max(1440).optional(),
});

export const voteSchema = z.object({
  vote: z.enum(["confirm", "clear"]),
});

export const updateHazardStatusSchema = z.object({
  status: z.enum(["active", "resolved", "removed"]),
  reason: z.string().trim().max(200).optional().default(""),
});

export const hazardQuerySchema = z.object({
  q: z.string().trim().max(80).optional().default(""),
  category: z.enum([...HAZARD_CATEGORIES, "all"]).optional().default("all"),
  severity: z.enum([...HAZARD_SEVERITIES, "all"]).optional().default("all"),
  status: z.enum([...HAZARD_STATUSES, "all"]).optional().default("active"),
  area: z.string().trim().max(60).optional().default(""),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .optional()
    .default(DEFAULT_PAGE_SIZE),
});
