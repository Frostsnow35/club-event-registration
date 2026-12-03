<script setup lang="ts">
import { computed } from 'vue';

type RegistrationStatus = 'ADMITTED' | 'WAITLISTED' | 'CANCELLED' | 'WITHDRAWN' | 'WAITLIST_LEFT' | 'PROMOTED';

interface BadgeConfig {
  label: string;
  variant: 'admitted' | 'waitlisted' | 'cancelled' | 'neutral' | 'promoted';
}

const props = defineProps<{
  status: RegistrationStatus | string;
}>();

const CONFIG: Partial<Record<RegistrationStatus, BadgeConfig>> = {
  ADMITTED: { label: '成功', variant: 'admitted' },
  WAITLISTED: { label: '候补', variant: 'waitlisted' },
  CANCELLED: { label: '取消', variant: 'cancelled' },
  WITHDRAWN: { label: '已退报', variant: 'neutral' },
  WAITLIST_LEFT: { label: '已退出候补', variant: 'neutral' },
  PROMOTED: { label: '已递补', variant: 'promoted' },
};

const current = computed<BadgeConfig>(
  () => CONFIG[props.status as RegistrationStatus] ?? { label: props.status, variant: 'neutral' },
);
</script>

<template>
  <span class="status-badge" :class="`status-badge--${current.variant}`" :data-status="status">
    <span class="status-badge__code">{{ status }}</span>
    <span class="status-badge__label">{{ current.label }}</span>
  </span>
</template>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border: 1px solid var(--color-edge);
  border-radius: 999px;
  font-size: var(--text-caption);
  line-height: 1.6;
  white-space: nowrap;
}

.status-badge__code {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.status-badge__label {
  opacity: 0.9;
}

.status-badge--admitted {
  color: var(--color-success);
  background: var(--color-success-dim);
  border-color: transparent;
}

.status-badge--waitlisted {
  color: var(--color-warning);
  background: var(--color-warning-dim);
  border-color: transparent;
}

.status-badge--cancelled {
  color: var(--color-danger);
  background: var(--color-danger-dim);
  border-color: transparent;
}

.status-badge--promoted {
  color: var(--color-accent);
  background: rgba(88, 166, 255, 0.16);
  border-color: transparent;
}

.status-badge--neutral {
  color: var(--color-ink-muted);
  background: var(--color-neutral-dim);
}
</style>
