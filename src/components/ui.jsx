import { Anchor, Badge, Breadcrumbs, Card, EmptyState, Group, Paper, Skeleton, Stack, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { Link } from 'react-router-dom';
import { IconInbox } from '@tabler/icons-react';

export function PageHeader({ title, subtitle, actions, crumbs }) {
  return (
    <Stack gap={4} mb="lg">
      {crumbs && (
        <Breadcrumbs separatorMargin={6}>
          {crumbs.map((c) =>
            c.to ? (
              <Anchor key={c.label} component={Link} to={c.to} size="sm">
                {c.label}
              </Anchor>
            ) : (
              <Text key={c.label} size="sm" c="dimmed">
                {c.label}
              </Text>
            ),
          )}
        </Breadcrumbs>
      )}
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
        <div>
          <Title order={2} fz={{ base: 22, sm: 26 }}>
            {title}
          </Title>
          {subtitle && (
            <Text c="dimmed" size="sm" mt={2}>
              {subtitle}
            </Text>
          )}
        </div>
        {actions && <Group gap="xs">{actions}</Group>}
      </Group>
    </Stack>
  );
}

export function StatCard({ label, value, icon: Icon, color = 'gold', hint, to, loading }) {
  const body = (
    <Paper withBorder p="md" h="100%">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div style={{ minWidth: 0 }}>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" style={{ letterSpacing: 0.4 }}>
            {label}
          </Text>
          {loading ? (
            <Skeleton h={28} w={110} mt={8} />
          ) : (
            <Text fz={{ base: 18, sm: 24 }} fw={700} mt={4} className="num" truncate>
              {value}
            </Text>
          )}
          {hint && (
            <Text size="xs" c="dimmed" mt={2}>
              {hint}
            </Text>
          )}
        </div>
        {Icon && (
          <ThemeIcon variant="light" color={color} size={40} radius="md">
            <Icon size={22} stroke={1.6} />
          </ThemeIcon>
        )}
      </Group>
    </Paper>
  );
  if (!to) return body;
  return (
    <UnstyledButton component={Link} to={to} style={{ display: 'block', height: '100%' }}>
      {body}
    </UnstyledButton>
  );
}

export function SectionCard({ title, icon: Icon, actions, children, padding = 'lg', ...rest }) {
  return (
    <Card padding={0} {...rest}>
      {(title || actions) && (
        <Group justify="space-between" px="lg" py="sm" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }} wrap="nowrap">
          <Group gap={8} wrap="nowrap">
            {Icon && <Icon size={18} stroke={1.7} color="var(--mantine-color-dimmed)" />}
            <Text fw={600}>{title}</Text>
          </Group>
          {actions && <Group gap="xs">{actions}</Group>}
        </Group>
      )}
      <div style={{ padding: padding === 0 ? 0 : `var(--mantine-spacing-${padding})` }}>{children}</div>
    </Card>
  );
}

export function StatusBadge({ status }) {
  if (!status) return null;
  return (
    <Badge color={status.color} variant="light">
      {status.label}
    </Badge>
  );
}

export function Empty({ title = 'Nothing here yet', description, icon: Icon = IconInbox, children }) {
  return (
    <EmptyState py="xl" title={title} description={description} icon={<Icon size={28} stroke={1.5} />} withIndicatorBackground>
      {children}
    </EmptyState>
  );
}

export function InfoRow({ label, children }) {
  return (
    <Group justify="space-between" py={8} wrap="nowrap" gap="md" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
      <Text size="sm" c="dimmed" style={{ flexShrink: 0 }}>
        {label}
      </Text>
      <Text size="sm" fw={500} ta="right" style={{ wordBreak: 'break-word' }}>
        {children || '—'}
      </Text>
    </Group>
  );
}
