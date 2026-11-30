import type { ReportStatus, WageReport } from '../types';

/**
 * Report workflow: draft → submitted → approved, or returned → (supplier corrects) → submitted again.
 * Shared by the screens and the API server, so both apply the same rules.
 *
 * `pending` is an older name for a report handed in and waiting for review ("Pending review"). Suppliers can no
 * longer set it, but records that have it are treated exactly like `submitted`.
 */

/** Waiting for a reviewer's decision. */
export const isAwaitingReview = (status: ReportStatus | undefined): boolean => status === 'submitted' || status === 'pending';

/** The supplier can no longer change the report or its documents. */
export const isReportLocked = (status: ReportStatus | undefined): boolean => isAwaitingReview(status) || status === 'approved';

/** Counts as handed in (completion figures, assessments shown). */
export const isReportComplete = (status: ReportStatus | undefined): boolean => isAwaitingReview(status) || status === 'approved';

export type ReviewDecision = 'approved' | 'returned';

/** Fields a reviewer may change. Everything else in the report must stay exactly as the supplier submitted it. */
export const REVIEW_FIELDS = ['status', 'reviewComment', 'reviewedBy', 'reviewedAt', 'updatedAt'] as const satisfies ReadonlyArray<keyof WageReport>;

/** The report without the review fields, for checking that a review changed nothing else. */
export function withoutReviewFields(report: WageReport): Omit<WageReport, (typeof REVIEW_FIELDS)[number]> {
  const copy: Partial<WageReport> = { ...report };
  for (const field of REVIEW_FIELDS) delete copy[field];
  return copy as Omit<WageReport, (typeof REVIEW_FIELDS)[number]>;
}

/** A review applied to a submitted report. A comment is required when returning it. */
export function reviewReport(report: WageReport, decision: ReviewDecision, reviewerId: string, comment: string, at = new Date().toISOString()): WageReport {
  const note = comment.trim();
  const { reviewComment: _previous, ...rest } = report;
  void _previous;
  return { ...rest, status: decision, updatedAt: at, reviewedBy: reviewerId, reviewedAt: at, ...(note ? { reviewComment: note } : {}) };
}
