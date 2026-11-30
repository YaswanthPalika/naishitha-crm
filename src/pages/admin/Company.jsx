import { useState } from 'react';
import { Alert, Button, Card, Grid, Group, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconBuildingBank, IconDeviceFloppy, IconInfoCircle } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useCompany } from '../../data/hooks';
import { saveCompanySettings } from '../../data/services';
import { PageHeader } from '../../components/ui';

const FIELDS = ['name', 'tagline', 'gstin', 'stateCode', 'stateName', 'address', 'phone', 'email', 'website', 'hsn'];

export default function Company() {
  const { user } = useAuth();
  const company = useCompany();
  const save = useAction(saveCompanySettings, { success: 'Company details saved' });
  const [edits, setEdits] = useState({});
  const v = Object.fromEntries(FIELDS.map((k) => [k, edits[k] ?? company[k] ?? '']));
  const set = (k, upper = false) => (e) => {
    const x = e.currentTarget.value;
    setEdits((s) => ({ ...s, [k]: upper ? x.toUpperCase() : x }));
  };
  const dirty = Object.keys(edits).length > 0;

  return (
    <>
      <PageHeader title="Company settings" subtitle="Your business details as printed on bills and invoices." />

      <Card maw={860} mx="auto">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save.run(v, user)) setEdits({});
          }}
        >
          <Stack>
            <Group gap={8}>
              <IconBuildingBank size={18} />
              <Text fw={600}>Company profile</Text>
            </Group>
            <Alert color="yellow" variant="light" icon={<IconInfoCircle size={16} />} py={8}>
              These details appear on every bill you print. Set them once, correctly.
            </Alert>
            <Grid gutter="sm">
              <Grid.Col span={{ base: 12, sm: 7 }}>
                <TextInput label="Company name" withAsterisk value={v.name} onChange={set('name')} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 5 }}>
                <TextInput label="Tagline" value={v.tagline} onChange={set('tagline')} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <TextInput label="GSTIN" maxLength={15} description="15 characters · first 2 digits = state code" value={v.gstin} onChange={set('gstin', true)} className="mono" />
              </Grid.Col>
              <Grid.Col span={{ base: 4, sm: 2 }}>
                <TextInput label="State code" maxLength={2} inputMode="numeric" value={v.stateCode} onChange={set('stateCode')} />
              </Grid.Col>
              <Grid.Col span={{ base: 8, sm: 4 }}>
                <TextInput label="State" value={v.stateName} onChange={set('stateName')} />
              </Grid.Col>
              <Grid.Col span={12}>
                <Textarea label="Registered address" autosize minRows={2} value={v.address} onChange={set('address')} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <TextInput label="Phone" inputMode="tel" value={v.phone} onChange={set('phone')} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <TextInput label="Email" type="email" value={v.email} onChange={set('email')} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 8 }}>
                <TextInput label="Website" value={v.website} onChange={set('website')} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 4 }}>
                <TextInput label="HSN code (gold)" value={v.hsn} onChange={set('hsn')} />
              </Grid.Col>
            </Grid>
            <Group justify="space-between" wrap="wrap" gap="sm">
              <Button variant="subtle" component={Link} to="/admin/branches" size="sm" px={0}>
                Branch GSTINs are set on the Branches page →
              </Button>
              <Group gap="xs" grow style={{ flexGrow: 1, maxWidth: 360 }}>
                {dirty && (
                  <Button variant="default" onClick={() => setEdits({})}>
                    Undo changes
                  </Button>
                )}
                <Button type="submit" leftSection={<IconDeviceFloppy size={16} />} loading={save.loading} disabled={!dirty}>
                  Save settings
                </Button>
              </Group>
            </Group>
          </Stack>
        </form>
      </Card>
    </>
  );
}
