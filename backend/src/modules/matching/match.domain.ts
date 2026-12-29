import type { MatchStatus } from '@prisma/client';
import { AppError } from '../../shared/errors/AppError.js';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export class StudentPair {
  readonly studentAId: string;
  readonly studentBId: string;

  constructor(first: string, second: string) {
    const a = first.toLowerCase();
    const b = second.toLowerCase();
    if (!uuid.test(a) || !uuid.test(b)) throw new AppError(422, 'Invalid student UUID.');
    if (a === b) throw new AppError(422, 'You cannot interact with your own profile.');
    [this.studentAId, this.studentBId] = a < b ? [a, b] : [b, a];
    Object.freeze(this);
  }

  get lockKey(): string {
    return `${this.studentAId}:${this.studentBId}`;
  }

  contains(accountId: string): boolean {
    const id = accountId.toLowerCase();
    return id === this.studentAId || id === this.studentBId;
  }

  toKey() {
    return { studentAId: this.studentAId, studentBId: this.studentBId };
  }
}

export class Match {
  // A new candidate has no database id and cannot be messaged before establishment.
  constructor(
    private readonly _id: string | null,
    private readonly _pair: StudentPair,
    private _status: MatchStatus = 'DA_HUY'
  ) {}

  get id() { return this._id; }
  get pair() { return this._pair; }
  get status() { return this._status; }

  /** True only for a transition that needs a write and a new match notification. */
  establishOrRestore(hasMutualLike: boolean, isBlocked: boolean): boolean {
    if (!hasMutualLike || isBlocked || this.isActiveForMessaging()) return false;
    this._status = 'DA_GHEP_DOI';
    return true;
  }

  markActive(): void {
    if (!this.isActiveForMessaging()) throw new AppError(409, 'Match is cancelled.');
    this._status = 'DANG_HOAT_DONG';
  }

  cancel(): boolean {
    if (!this.isActiveForMessaging()) return false;
    this._status = 'DA_HUY';
    return true;
  }

  isActiveForMessaging(): boolean {
    return this._status === 'DA_GHEP_DOI' || this._status === 'DANG_HOAT_DONG';
  }
}
