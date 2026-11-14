/** Erro de domínio: código estável + status HTTP. Nunca inclua segredos em `extra`. */
export class DomainError extends Error {
  constructor(code, status = 400, extra = undefined) {
    super(code);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}
export const fail = (code, status = 400, extra) => { throw new DomainError(code, status, extra); };
export const isUniqueViolation = (e) => /UNIQUE constraint failed/i.test(String(e && e.message));
