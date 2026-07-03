/**
 * Unified data-access facade.
 *
 * The app imports ALL data functions from "@/lib/data" instead of directly
 * from the SQLite or Supabase repo. This facade picks the right backend at
 * runtime based on USE_SUPABASE and forwards every call.
 *
 * Both backends expose identical async signatures, so callers always `await`.
 * Switching backends is purely an env-var change (USE_SUPABASE=true).
 */

import { USE_SUPABASE } from "@/lib/supabase/client";
import * as sqlite from "@/lib/db/sqlite-shim";
import * as supabase from "@/lib/db/supabase-repo";

const impl = USE_SUPABASE ? supabase : sqlite;

// Re-export every function through the active implementation.
export const getRoles = impl.getRoles;
export const getRoleByKey = impl.getRoleByKey;
export const getUserByEmail = impl.getUserByEmail;
export const getUserById = impl.getUserById;
export const getUserByPhone = impl.getUserByPhone;
export const touchUserSignIn = impl.touchUserSignIn;
export const listUsers = impl.listUsers;

export const getCountries = impl.getCountries;
export const getProvinces = impl.getProvinces;
export const getCities = impl.getCities;
export const getChurches = impl.getChurches;
export const getChurchById = impl.getChurchById;

export const getNetworkLeaders = impl.getNetworkLeaders;
export const getMinistries = impl.getMinistries;
export const getMemberMinistries = impl.getMemberMinistries;

export const countMembers = impl.countMembers;
export const listMembers = impl.listMembers;
export const getMemberById = impl.getMemberById;
export const getMemberByCode = impl.getMemberByCode;

export const getServices = impl.getServices;
export const getEvents = impl.getEvents;
export const getEventById = impl.getEventById;
export const ensureEvent = impl.ensureEvent;

export const recordCheckin = impl.recordCheckin;
export const getRecentAttendance = impl.getRecentAttendance;
export const getMemberAttendance = impl.getMemberAttendance;

export const getGlobalStats = impl.getGlobalStats;
export const getChurchStats = impl.getChurchStats;
export const getAttendanceTrend = impl.getAttendanceTrend;
export const getGrowthTrend = impl.getGrowthTrend;
export const getCampusBreakdown = impl.getCampusBreakdown;
export const getStatusBreakdown = impl.getStatusBreakdown;

export const writeAudit = impl.writeAudit;
export const getAuditLogs = impl.getAuditLogs;
export const getAttendanceSummaries = impl.getAttendanceSummaries;
