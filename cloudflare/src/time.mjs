/** Formato de data do SQLite (UTC): 'YYYY-MM-DD HH:MM:SS'. */
export const ts = (date) => date.toISOString().slice(0, 19).replace('T', ' ');
export const parseTs = (s) => new Date(String(s).replace(' ', 'T') + 'Z');
export const addMs = (date, ms) => new Date(date.getTime() + ms);
export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
