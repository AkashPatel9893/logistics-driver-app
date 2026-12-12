import { useRouter } from 'expo-router';

import { AppPressable, AppText, AppView, Icon } from '@/components/ui';
import type { DriverJob } from '@/lib/api/models';
import { formatRupees, placeName } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { JOB_STAGE_LABEL } from '../job-stage';

export interface ActiveDeliveryCardProps {
  job: DriverJob;
  className?: string;
}

export function ActiveDeliveryCard({ job, className = '' }: ActiveDeliveryCardProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const totalFare = job.payment.hasFinalAmount ? job.fare : job.fare + job.tipTotal;

  return (
    <AppPressable
      onPress={() => router.push('/active-delivery')}
      pressScale={0.97}
      accessibilityLabel={`Current trip ${job.number}, ${JOB_STAGE_LABEL[job.status]}. Open trip`}
      className={`flex-row items-center justify-between rounded-full border border-divider bg-surface p-3 shadow-card active:bg-surface-muted ${className}`}
    >
      <AppView className="size-12 items-center justify-center rounded-full bg-brand">
        <Icon name="box.truck.fill" size={20} tone="brand-foreground" />
      </AppView>

      <AppView className="min-w-0 flex-1 px-3.5">
        <AppText className="text-label-md font-bold text-foreground" numberOfLines={1}>
          {placeName(job.pickup.label)} → {placeName(job.drop.label)}
        </AppText>
        <AppText className="mt-0.5 text-label-xs font-medium text-muted" numberOfLines={1}>
          {JOB_STAGE_LABEL[job.status]} · {t('offer.totalFare')} {formatRupees(totalFare)}
        </AppText>
      </AppView>

      <AppView className="size-10 items-center justify-center rounded-full bg-brand">
        <Icon name="arrow.right" size={18} tone="brand-foreground" />
      </AppView>
    </AppPressable>
  );
}
