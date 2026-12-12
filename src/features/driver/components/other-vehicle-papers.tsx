import { useState } from 'react';

import {
  AppPressable,
  AppText,
  AppView,
  Icon,
  SectionLabel,
  StatusTag,
  type StatusTagTone,
} from '@/components/ui';
import {
  VehicleDocumentSheet,
  type VehicleDocumentSubmission,
  type VehicleDocumentType,
} from '@/features/fleet/components/vehicle-document-sheet';
import { SubmittedPhotos } from '@/features/registration/components';
import { rejectionMessage } from '@/lib/api/rejection-reason';
import { useTranslation } from '@/lib/i18n';

export interface PaperInfo {
  type: string;
  status: string;
  /** ISO date, when the document has one. */
  expiryDate: string | null;
  /** Optional masked identifier returned by the backend. */
  identifierMasked?: string | null;
  /** Optional signed front/back thumbnail URLs returned by the backend. */
  frontUrl?: string | null;
  backUrl?: string | null;
  /** Optional verification source (PROVIDER | DIGILOCKER | MANUAL_ADMIN). */
  verificationSource?: string | null;
  /** Raw backend rejection reason code or message. */
  rejectionReason?: string | null;
}

const PERMITS: VehicleDocumentType[] = ['STATE_PERMIT', 'NATIONAL_PERMIT'];
const PERMIT_CHOICES = [
  { type: 'STATE_PERMIT' as const, label: 'State permit' },
  { type: 'NATIONAL_PERMIT' as const, label: 'National permit' },
];

function formDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function sourceBadgeLabel(source: string | null | undefined): string | null {
  switch (source?.toUpperCase()) {
    case 'PROVIDER':
      return 'RTO Verified';
    case 'DIGILOCKER':
      return 'DigiLocker';
    case 'MANUAL_ADMIN':
      return 'Reviewed by RYNO';
    default:
      return null;
  }
}

/** What to show for a paper, and whether it can be sent (again). */
function paperState(doc: PaperInfo | undefined): {
  label: string;
  tone: StatusTagTone;
  canSend: boolean;
} {
  const today = new Date().toISOString().slice(0, 10);
  if (!doc) return { label: 'Not uploaded', tone: 'neutral', canSend: true };
  if (doc.expiryDate && doc.expiryDate < today) {
    return { label: 'Expired', tone: 'danger', canSend: true };
  }
  if (doc.status === 'VERIFIED') return { label: 'Verified', tone: 'success', canSend: false };
  if (['FAILED', 'REJECTED', 'RESUBMISSION_REQUIRED', 'EXPIRED'].includes(doc.status)) {
    return { label: 'Refused', tone: 'danger', canSend: true };
  }
  if (doc.status === 'PENDING') return { label: 'Not sent', tone: 'warning', canSend: true };
  return { label: 'In review', tone: 'warning', canSend: false };
}

/**
 * Fitness certificate and permit: papers only some vehicles need (by vehicle type, or fitness for
 * a vehicle over 15 years). Shows a row for each one that is needed or already uploaded, with an
 * upload button while it is missing, refused or expired. Nothing when neither applies.
 */
export function OtherVehiclePapers({
  needFitness,
  needPermit,
  papers,
  submitting,
  note,
  expectedPlate,
  onSubmit,
}: {
  needFitness: boolean;
  needPermit: boolean;
  papers: PaperInfo[];
  submitting: boolean;
  /** Line under the upload sheet's title. */
  note: string;
  /** Optional registration plate for OCR cross-verification in the upload sheet. */
  expectedPlate?: string | null;
  /** Resolves once sent; the sheet then closes. */
  onSubmit: (submission: VehicleDocumentSubmission) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<'FITNESS' | 'PERMIT' | null>(null);
  const fitness = papers.find((p) => p.type === 'FITNESS');
  const permit = papers.find((p) => PERMITS.includes(p.type as VehicleDocumentType));

  const rows = [
    ...(needFitness || fitness
      ? [{ key: 'FITNESS' as const, label: 'Fitness certificate', doc: fitness }]
      : []),
    ...(needPermit || permit
      ? [
          {
            key: 'PERMIT' as const,
            label: permit?.type === 'NATIONAL_PERMIT' ? 'National permit' : 'Permit',
            doc: permit,
          },
        ]
      : []),
  ];
  if (rows.length === 0) return null;

  const activeDoc = open === 'FITNESS' ? fitness : open === 'PERMIT' ? permit : null;

  return (
    <AppView className="gap-2.5">
      <SectionLabel className="mb-0 px-1">Other papers</SectionLabel>
      <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
        {rows.map((row, index) => {
          const state = paperState(row.doc);
          const sourceLabel = sourceBadgeLabel(row.doc?.verificationSource);
          const reason = rejectionMessage(row.doc?.rejectionReason);
          const thumbs = [row.doc?.frontUrl, row.doc?.backUrl];

          return (
            <AppView
              key={row.key}
              className={`gap-2.5 p-4 ${index < rows.length - 1 ? 'border-b border-divider' : ''}`}
            >
              <AppView row className="items-start justify-between gap-3">
                <AppView className="flex-1">
                  <AppText className="text-label-md font-bold text-foreground">{row.label}</AppText>
                  {row.doc?.identifierMasked || row.doc?.expiryDate ? (
                    <AppText className="mt-0.5 text-label-xs text-muted">
                      {[
                        row.doc.identifierMasked,
                        row.doc.expiryDate ? `Valid till ${formDate(row.doc.expiryDate)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </AppText>
                  ) : null}
                  {sourceLabel ? (
                    <AppView className="mt-1.5">
                      <StatusTag label={sourceLabel} tone="brand" icon="checkmark.seal.fill" />
                    </AppView>
                  ) : null}
                </AppView>
                <AppView className="items-end gap-1.5">
                  <StatusTag label={state.label} tone={state.tone} />
                  {state.canSend ? (
                    <AppPressable
                      onPress={() => setOpen(row.key)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Upload ${row.label.toLowerCase()}`}
                    >
                      <AppText className="text-label-sm font-bold text-brand">
                        {row.doc ? 'Upload again' : 'Upload'}
                      </AppText>
                    </AppPressable>
                  ) : null}
                </AppView>
              </AppView>

              {reason && state.tone === 'danger' ? (
                <AppView
                  row
                  className="items-start gap-2 rounded-xl border border-danger-border bg-danger-soft px-3 py-2"
                >
                  <Icon name="exclamationmark.circle.fill" size={15} tone="danger" />
                  <AppText className="flex-1 text-paragraph-xs font-medium text-danger">
                    {reason}
                  </AppText>
                </AppView>
              ) : null}

              {thumbs.some(Boolean) ? (
                <SubmittedPhotos
                  uris={thumbs}
                  labels={row.doc?.backUrl ? [t('ocr.frontSide'), t('ocr.backSide')] : undefined}
                  heading="Uploaded copy"
                />
              ) : null}
            </AppView>
          );
        })}
      </AppView>

      {open ? (
        <VehicleDocumentSheet
          visible
          type={
            open === 'FITNESS'
              ? 'FITNESS'
              : ((permit?.type as VehicleDocumentType | undefined) ?? 'STATE_PERMIT')
          }
          title={open === 'FITNESS' ? 'Fitness certificate' : 'Permit'}
          choices={open === 'PERMIT' ? PERMIT_CHOICES : undefined}
          expectedPlate={expectedPlate}
          existingDocument={activeDoc}
          note={note}
          submitting={submitting}
          onSubmit={async (submission) => {
            if (await onSubmit(submission)) setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </AppView>
  );
}
