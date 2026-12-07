import { useMemo, useState } from 'react';
import { Badge, Box, Button, Grid, Group, Modal, Select, Stack, Tabs, Text, TextInput, Textarea, UnstyledButton } from '@mantine/core';
import { IconBuildingStore, IconInbox, IconMailOpened, IconPencil, IconSend } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { markMessageRead, sendMessage } from '../data/services';
import { fmtDateTime, fromNow } from '../lib/format';
import { isInbox } from '../components/useAlerts';
import { Empty, PageHeader, SectionCard } from '../components/ui';

function MessageList({ messages, user, label, onOpen, showUnread = true }) {
  if (!messages.length) return <Empty icon={IconInbox} title="No messages" />;
  return (
    <Stack gap={0}>
      {messages.map((m) => {
        const unread = showUnread && !m.readBy.includes(user.id);
        return (
          <UnstyledButton key={m.id} onClick={() => onOpen(m)} px="lg" py="sm" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Box style={{ minWidth: 0 }}>
                <Group gap={6} wrap="nowrap">
                  {unread && <Box w={8} h={8} bg="gold.6" style={{ borderRadius: 8, flexShrink: 0 }} />}
                  <Text size="sm" fw={unread ? 700 : 500} truncate>{m.subject}</Text>
                </Group>
                <Text size="xs" c="dimmed" truncate>{label(m)} · {m.body}</Text>
              </Box>
              <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>{fromNow(m.createdAt)}</Text>
            </Group>
          </UnstyledButton>
        );
      })}
    </Stack>
  );
}

export default function Mailbox() {
  const { user, isAdmin, branchId: scopeBranch } = useAuth();
  const d = useData('messages', 'branches', 'users');
  const send = useAction(sendMessage, { success: 'Message sent' });
  const markRead = useAction(markMessageRead);
  // Head office with a branch picked in the header writes to that branch by default.
  const [to, setTo] = useState(isAdmin ? scopeBranch ?? 'all' : 'ho');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [open, setOpen] = useState(null);

  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const sorted = [...d.messages].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const inbox = sorted.filter((m) => isInbox(m, user));
  // Head office: everything they sent (either head office login) and branch-to-branch traffic, for oversight.
  const sent = sorted.filter((m) => (isAdmin ? m.fromBranchId === null : m.fromUserId === user.id));
  const between = isAdmin ? sorted.filter((m) => m.fromBranchId !== null && m.toBranchId !== null && (!scopeBranch || m.fromBranchId === scopeBranch || m.toBranchId === scopeBranch)) : [];
  const placeName = (id) => (id === null ? 'Head office' : id === 'all' ? 'All branches' : branchById[id]?.name ?? '—');

  const recipients = [
    ...(isAdmin ? [{ value: 'all', label: 'All branches' }] : [{ value: 'ho', label: 'Head office' }]),
    ...d.branches.filter((b) => (b.active || b.id === to) && b.id !== user.branchId).map((b) => ({ value: b.id, label: `${b.name} branch` })),
  ];

  const openMessage = (m) => {
    setOpen(m);
    if (!m.readBy.includes(user.id)) markRead.run(m.id, user);
  };

  return (
    <>
      <PageHeader title="Mailbox" subtitle="Messages between branches and head office." />
      <Grid gutter="lg">
        <Grid.Col span={{ base: 12, md: 5 }} order={{ base: 2, md: 1 }}>
          <SectionCard title="Compose" icon={IconPencil}>
            <Stack>
              <Select label="To" data={recipients} value={to} onChange={setTo} />
              <TextInput label="Subject" value={subject} onChange={(e) => setSubject(e.currentTarget.value)} />
              <Textarea label="Message" autosize minRows={5} value={body} onChange={(e) => setBody(e.currentTarget.value)} />
              <Group justify="flex-end">
                <Button
                  leftSection={<IconSend size={16} />}
                  loading={send.loading}
                  disabled={!subject.trim() || !body.trim()}
                  onClick={async () => {
                    if (await send.run({ to, subject, body }, user)) {
                      setSubject('');
                      setBody('');
                    }
                  }}
                >
                  Send
                </Button>
              </Group>
            </Stack>
          </SectionCard>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 7 }} order={{ base: 1, md: 2 }}>
          <SectionCard padding={0}>
            <Tabs defaultValue="inbox">
              <Tabs.List px="md">
                <Tabs.Tab value="inbox" leftSection={<IconInbox size={16} />} rightSection={inbox.some((m) => !m.readBy.includes(user.id)) ? <Badge size="xs" variant="filled">{inbox.filter((m) => !m.readBy.includes(user.id)).length}</Badge> : null}>
                  Inbox
                </Tabs.Tab>
                <Tabs.Tab value="sent" leftSection={<IconSend size={16} />}>Sent</Tabs.Tab>
                {isAdmin && <Tabs.Tab value="between" leftSection={<IconBuildingStore size={16} />}>Between branches</Tabs.Tab>}
              </Tabs.List>
              <Tabs.Panel value="inbox">
                <MessageList messages={inbox} user={user} label={(m) => `From ${placeName(m.fromBranchId)} (${userById[m.fromUserId]?.name ?? '—'})`} onOpen={openMessage} />
              </Tabs.Panel>
              <Tabs.Panel value="sent">
                <MessageList messages={sent} user={user} showUnread={false} label={(m) => `To ${placeName(m.toBranchId)}${isAdmin && m.fromUserId !== user.id ? ` · by ${userById[m.fromUserId]?.name ?? '—'}` : ''}`} onOpen={setOpen} />
              </Tabs.Panel>
              {isAdmin && (
                <Tabs.Panel value="between">
                  <MessageList messages={between} user={user} showUnread={false} label={(m) => `${placeName(m.fromBranchId)} → ${placeName(m.toBranchId)} (${userById[m.fromUserId]?.name ?? '—'})`} onOpen={setOpen} />
                </Tabs.Panel>
              )}
            </Tabs>
          </SectionCard>
        </Grid.Col>
      </Grid>

      <Modal opened={!!open} onClose={() => setOpen(null)} title={open?.subject} size="lg">
        {open && (
          <Stack>
            <Group gap="xs">
              <IconMailOpened size={16} />
              <Text size="sm" c="dimmed">
                {placeName(open.fromBranchId)} ({userById[open.fromUserId]?.name}) → {placeName(open.toBranchId)} · {fmtDateTime(open.createdAt)}
              </Text>
            </Group>
            <Text style={{ whiteSpace: 'pre-wrap' }}>{open.body}</Text>
            {open.fromUserId !== user.id && (
              <Group justify="flex-end">
                <Button
                  variant="light"
                  onClick={() => {
                    setTo(open.fromBranchId === null ? (isAdmin ? 'all' : 'ho') : open.fromBranchId);
                    setSubject(open.subject.startsWith('Re:') ? open.subject : `Re: ${open.subject}`);
                    setOpen(null);
                  }}
                >
                  Reply
                </Button>
              </Group>
            )}
          </Stack>
        )}
      </Modal>
    </>
  );
}
