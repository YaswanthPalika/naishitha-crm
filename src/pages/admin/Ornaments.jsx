import { useState } from 'react';
import { ActionIcon, Badge, Button, Group, NumberInput, SegmentedControl, SimpleGrid, Stack, Switch, Text, TextInput, Tooltip } from '@mantine/core';
import { IconDiamond, IconPencil, IconPlus, IconSearch } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { saveOrnament } from '../../data/services';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard } from '../../components/ui';

function OrnamentModal({ existing, nextSort, onClose }) {
  const { user } = useAuth();
  const save = useAction(saveOrnament, { success: (o) => `${o.name} saved` });
  const [v, setV] = useState({
    name: existing?.name ?? '',
    metal: existing?.metal ?? 'Gold',
    code: existing?.code ?? '',
    sort: existing?.sort ?? nextSort,
    active: existing?.active !== false,
  });
  const set = (k) => (x) => setV((s) => ({ ...s, [k]: x }));

  return (
    <FormModal title={existing ? `Edit ${existing.name}` : 'Add ornament type'} onClose={onClose} size="md">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save.run(existing?.id ?? null, v, user)) onClose();
        }}
      >
        <Stack>
          <TextInput label="Name" withAsterisk placeholder="e.g. Chain with Locket" value={v.name} onChange={(e) => set('name')(e.currentTarget.value)} data-autofocus />
          <div>
            <Text size="sm" fw={500} mb={4}>Metal</Text>
            <SegmentedControl fullWidth value={v.metal} onChange={set('metal')} data={['Gold', 'Silver']} />
          </div>
          <SimpleGrid cols={2}>
            <TextInput label="Code" placeholder="Auto" description="Left blank → next number" value={v.code} onChange={(e) => set('code')(e.currentTarget.value.replace(/\s/g, ''))} />
            <NumberInput label="Sort order" description="Lower shows first" min={0} allowDecimal={false} value={v.sort} onChange={set('sort')} />
          </SimpleGrid>
          <Switch label="Active (shown when adding ornaments)" checked={v.active} onChange={(e) => set('active')(e.currentTarget.checked)} />
          <Group justify="flex-end" grow>
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={save.loading} disabled={!v.name.trim()}>
              {existing ? 'Save' : 'Add'}
            </Button>
          </Group>
        </Stack>
      </form>
    </FormModal>
  );
}

export default function Ornaments() {
  const { user } = useAuth();
  const d = useData('ornaments');
  const toggle = useAction(saveOrnament, { success: (o) => `${o.name} is now ${o.active ? 'active' : 'hidden'}` });
  const [editing, setEditing] = useState(null); // {} = new, row = edit
  const [q, setQ] = useState('');

  const term = q.trim().toLowerCase();
  const rows = d.ornaments.filter((o) => !term || o.name.toLowerCase().includes(term) || String(o.code).includes(term));
  const nextSort = d.ornaments.reduce((m, o) => Math.max(m, Number(o.sort) || 0), 0) + 1;

  return (
    <>
      <PageHeader
        title="Ornament master"
        subtitle="The ornament types branches pick from when weighing gold."
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing({})}>
            Add ornament
          </Button>
        }
      />

      <SectionCard title={`${d.ornaments.filter((o) => o.active !== false).length} active of ${d.ornaments.length}`} icon={IconDiamond} padding={0}>
        <TextInput m="sm" placeholder="Search name or code" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        <DataTable
          loading={d.loading}
          rows={rows}
          pageSize={20}
          minWidth={620}
          initialSort={{ key: 'sort', dir: 'asc' }}
          empty={<Empty icon={IconDiamond} title={q ? 'No match' : 'No ornament types yet'} />}
          columns={[
            { key: 'name', header: 'Name', mobile: 'title', sort: (o) => o.name, render: (o) => <Text size="sm" fw={500}>{o.name}</Text> },
            { key: 'active', header: 'Active', mobile: 'badge', sort: (o) => (o.active !== false ? 0 : 1), render: (o) => (o.active !== false ? <Badge color="green">Active</Badge> : <Badge color="gray">Hidden</Badge>) },
            { key: 'code', header: 'Code', sort: (o) => Number(o.code) || 0, render: (o) => <Text size="sm" className="mono">{o.code}</Text> },
            { key: 'metal', header: 'Metal', render: (o) => <Badge color={o.metal === 'Silver' ? 'gray' : 'gold'} variant="light">{o.metal}</Badge> },
            { key: 'sort', header: 'Sort', align: 'right', sort: (o) => Number(o.sort) || 0, render: (o) => o.sort },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (o) => (
                <Group gap="xs" justify="flex-end" wrap="nowrap">
                  <Switch
                    size="sm"
                    aria-label={o.active !== false ? 'Hide' : 'Show'}
                    checked={o.active !== false}
                    onChange={(e) => toggle.run(o.id, { ...o, active: e.currentTarget.checked }, user)}
                  />
                  <Tooltip label="Edit">
                    <ActionIcon variant="default" aria-label="Edit" onClick={() => setEditing(o)}>
                      <IconPencil size={16} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              ),
            },
          ]}
        />
      </SectionCard>

      {editing && <OrnamentModal existing={editing.id ? editing : null} nextSort={nextSort} onClose={() => setEditing(null)} />}
    </>
  );
}
