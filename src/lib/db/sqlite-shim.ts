/**
 * SQLite async shim.
 *
 * Wraps the synchronous SQLite repo functions as async, so they share identical
 * signatures with the Supabase repo. This lets the facade (@/lib/data) treat
 * both backends uniformly: callers always `await` repo calls, regardless of
 * which backend is active.
 *
 * `await syncValue` just returns the value, so wrapping is zero-cost.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- shim forwards arbitrary signatures */

import * as sqlite from "./repo";

export const getRoles = async () => sqlite.getRoles();
export const getRoleByKey = async (key: any) => sqlite.getRoleByKey(key);
export const getUserByEmail = async (email: string) => sqlite.getUserByEmail(email);
export const getUserById = async (id: string) => sqlite.getUserById(id);
export const getUserByPhone = async (phone: string) => sqlite.getUserByPhone(phone);
export const touchUserSignIn = async (id: string) => sqlite.touchUserSignIn(id);
export const listUsers = async () => sqlite.listUsers();

export const getCountries = async () => sqlite.getCountries();
export const getProvinces = async (countryId?: string) => sqlite.getProvinces(countryId);
export const getCities = async (provinceId?: string) => sqlite.getCities(provinceId);
export const getChurches = async () => sqlite.getChurches();
export const getChurchById = async (id: string) => sqlite.getChurchById(id);

export const getNetworkLeaders = async () => sqlite.getNetworkLeaders();
export const getMinistries = async () => sqlite.getMinistries();
export const getMemberMinistries = async (id: string) => sqlite.getMemberMinistries(id);

export const countMembers = async (q?: any) => sqlite.countMembers(q ?? {});
export const listMembers = async (q?: any) => sqlite.listMembers(q ?? {});
export const getMemberById = async (id: string) => sqlite.getMemberById(id);
export const getMemberByCode = async (code: string) => sqlite.getMemberByCode(code);

export const getServices = async (churchId?: string) => sqlite.getServices(churchId);
export const getEvents = async (churchId?: string, limit?: number) => sqlite.getEvents(churchId, limit);
export const getEventById = async (id: string) => sqlite.getEventById(id);
export const ensureEvent = async (opts: any) => sqlite.ensureEvent(opts);

export const recordCheckin = async (opts: any) => sqlite.recordCheckin(opts);
export const getRecentAttendance = async (opts: any = {}) => sqlite.getRecentAttendance(opts);
export const getMemberAttendance = async (id: string, limit?: number) => sqlite.getMemberAttendance(id, limit);

export const getGlobalStats = async () => sqlite.getGlobalStats();
export const getChurchStats = async (id: string) => sqlite.getChurchStats(id);
export const getAttendanceTrend = async (days?: number, churchId?: string) => sqlite.getAttendanceTrend(days, churchId);
export const getGrowthTrend = async (days?: number, churchId?: string) => sqlite.getGrowthTrend(days, churchId);
export const getCampusBreakdown = async () => sqlite.getCampusBreakdown();
export const getStatusBreakdown = async (churchId?: string) => sqlite.getStatusBreakdown(churchId);

export const writeAudit = async (opts: any) => sqlite.writeAudit(opts);
export const getAuditLogs = async (limit?: number) => sqlite.getAuditLogs(limit);
export const getAttendanceSummaries = async () => sqlite.getAttendanceSummaries();
