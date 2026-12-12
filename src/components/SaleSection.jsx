import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ActionIcon, Alert, Anchor, Badge, Box, Button, Card, Collapse, FileButton, Grid, Group, Loader, NumberInput, Paper,
  Portal, Radio, Select, SimpleGrid, Stack, Stepper, Switch, Text, TextInput, ThemeIcon, Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { focusFirstError } from '../lib/focusError';
import {
  IconAlertTriangle, IconBuildingBank, IconCheck, IconTimeline, IconCircleCheck, IconClockHour4, IconDeviceFloppy, IconDiamond, IconFileCheck,
  IconHourglass, IconId, IconLock, IconPrinter, IconReceipt, IconSend, IconTrash, IconVideo, IconX,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { advancePledgeStage, billSale, saveSale, submitSale } from '../data/services';
import { registerSummary } from '../data/selectors';
import { GST_PCT, KARATS, KYC_DOCS, PAYOUT_MODES, PLEDGE_STAGES, nextPledgeStage, pledgeStageIndex, RELATIONS, SALE_STATUS, TXN_TYPES } from '../config';
import { OrnamentTable } from './OrnamentTable';
import { FormModal } from './ui';
import { PhotoInput } from './PhotoInput';
import { blankPledge, blankRow, purityFor, saleSummary } from '../lib/saleCalc';
import { fmtDateTime, inr, round2, todayKey } from '../lib/format';
import { digits } from '../lib/validators';

const EDITABLE = ['draft', 'rejected'];

function Step({ n, title, hint, right, done }) {
  return (
    <Group justify="space-between" wrap="nowrap" mb="sm" gap="xs">
      <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
        <ThemeIcon size={22} radius="xl" color={done ? 'green' : 'gold'} variant={done ? 'filled' : 'filled'}>
          <Text size="xs" fw={700} c="inherit">{n}</Text>
        </ThemeIcon>
        <Text fw={600} size="sm">{title}</Text>
        {hint && <Text size="xs" c="dimmed" truncate visibleFrom="sm">· {hint}</Text>}
      </Group>
      {right}
    </Group>
  );
}

function Line({ label, value, strong, color, sub }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="sm" c={strong ? undefined : 'dimmed'} fw={strong ? 600 : 400}>
        {label}
        {sub && <Text span size="xs" c="dimmed"> {sub}</Text>}
      </Text>
      <Text size={strong ? 'lg' : 'sm'} fw={strong ? 700 : 500} c={color} className="num">{value}</Text>
    </Group>
  );
}

/** Video KYC: keeps the file's details. The video itself is uploaded once a backend exists. */
function VideoInput({ value = [], onChange, disabled }) {
  const v = value[0];
  return v ? (
    <Group gap="xs" wrap="nowrap" className="fade-in">
      <ThemeIcon variant="light" color="grape" size={36} radius="sm"><IconVideo size={18} /></ThemeIcon>
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Text size="xs" fw={500} truncate>{v.name}</Text>
        <Text size="xs" c="dimmed">{(v.size / 1024 / 1024).toFixed(1)} MB</Text>
      </Box>
      {!disabled && (
        <ActionIcon variant="subtle" color="red" onClick={() => onChange([])} aria-label="Remove video"><IconTrash size={15} /></ActionIcon>
      )}
    </Group>
  ) : (
    <FileButton accept="video/*" disabled={disabled} onChange={(f) => f && onChange([{ name: f.name, size: f.size, type: f.type, addedAt: new Date().toISOString() }])}>
      {(props) => (
        <Button {...props} variant="default" size="xs" fullWidth leftSection={<IconVideo size={15} />}>
          Upload video
        </Button>
      )}
    </FileButton>
  );
}

const fromSale = (s) => ({
  items: s.items?.length ? s.items.map((r) => ({ ...r, key: r.key ?? Math.random().toString(36).slice(2, 10) })) : [blankRow(s.rate24)],
  photos: s.photos ?? [],
  // A pledge release goes either fully in cash or fully to an account.
  payoutMode: s.txnModel === 'pledge_release' ? (s.payoutMode === 'cash' ? 'cash' : 'account') : s.payoutMode ?? 'cash',
  cashPart: s.cashPart ?? '',
  bank: s.bank ?? {},
  marginAmount: s.marginAmount ?? 0,
  gstWithheld: !!s.gstWithheld,
  override: s.override ?? null,
  docs: s.docs ?? {},
  pledge: s.txnModel === 'pledge_release' ? { ...blankPledge(), ...s.pledge } : null,
});

const money = { prefix: '₹', thousandSeparator: ',', thousandsGroupStyle: 'lakh', decimalScale: 2, hideControls: true, min: 0 };

/** Gold in pledge · pledge slip, loan and the loan-to-value check. */
function PledgeSlipCard({ p, setP, sum, rate24, errorFor = () => undefined }) {
  const pc = sum.pledge;
  return (
    <Card padding="md">
      <Step n={1} title="Pledge slip & loan" hint="from the slip the customer brought" done={!!p.slipNo && pc.release > 0} />
      <Grid gutter="sm">
        <Grid.Col span={{ base: 12, sm: 6, md: 4 }}>
          <TextInput size="xs" label="Pledge slip / loan account no." withAsterisk placeholder="e.g. PLG-2024-00123" value={p.slipNo} onChange={(e) => setP({ slipNo: e.currentTarget.value })} error={errorFor('pledge.slipNo')} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 6, md: 2.5 }}>
          <TextInput size="xs" label="Pledged with" placeholder="Bank / NBFC" value={p.institution} onChange={(e) => setP({ institution: e.currentTarget.value })} />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 2.75 }}>
          <NumberInput size="xs" label="Principal" withAsterisk {...money} value={p.principal} onChange={(v) => setP({ principal: v })} error={errorFor('pledge.principal')} />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 2.75 }}>
          <NumberInput size="xs" label="Interest" {...money} value={p.interest} onChange={(v) => setP({ interest: v })} />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 2 }}>
          <NumberInput size="xs" label="Total gross weight (g)" withAsterisk placeholder="from pledge slip" min={0} decimalScale={3} hideControls value={p.gross} onChange={(v) => setP({ gross: v })} error={errorFor('pledge.gross')} />
        </Grid.Col>
        <Grid.Col span={{ base: 6, md: 2 }}>
          <Group gap={4} wrap="nowrap" align="flex-end">
            <Select size="xs" label="Purity" w={80} data={KARATS} allowDeselect={false} value={KARATS.some((k) => k.value === p.karat) ? p.karat : '22'} onChange={(v) => setP({ karat: v, purity: purityFor(v) })} comboboxProps={{ withinPortal: true }} />
            <NumberInput size="xs" style={{ flex: 1 }} suffix=" %" min={0} max={100} decimalScale={2} hideControls value={p.purity} onChange={(v) => setP({ purity: v })} aria-label="Purity percent" error={errorFor('pledge.purity')} />
          </Group>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Text size="xs" c="dimmed" mt={{ md: 22 }}>Weight and purity from the slip drive the LTV check only. Each ornament is checked when the gold is collected.</Text>
        </Grid.Col>
      </Grid>

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm" mt="sm">
        <Paper p="sm" radius="md" className="release-box">
          <Text size="xs" c="dimmed">Total release amount</Text>
          <Text fz={24} fw={800} c="red.8" className="num" lh={1.2}>{inr(pc.release)}</Text>
          <Text size="xs" c="dimmed">Principal + interest</Text>
        </Paper>
        <Paper p="sm" radius="md" withBorder className="ltv-box" data-band={pc.band?.color}>
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div>
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Loan-to-value (LTV)</Text>
              <Text fz={24} fw={800} lh={1.2} c={pc.band ? `${pc.band.color}.8` : 'dimmed'} className="num">{pc.ltv == null ? '—' : `${pc.ltv.toFixed(1)}%`}</Text>
              <Text size="xs" c="dimmed" className="num">Gold value {inr(pc.goldValue)} · exposure {inr(pc.exposure)}</Text>
            </div>
            {pc.band && (
              <Badge size="lg" color={pc.band.color} variant="filled">
                {pc.band.label}{pc.band.max !== Infinity ? ` (≤${pc.band.max}%)` : ''}
              </Badge>
            )}
          </Group>
          {pc.ltv == null && <Text size="xs" c="dimmed">Enter weight and purity to check. Uses today's 24K rate {inr(rate24)}/g.</Text>}
        </Paper>
      </SimpleGrid>
    </Card>
  );
}

/** Gold in pledge · "Gold re-checked" (branch): the balance paid to the customer on top of the release. */
function PledgeBalanceModal({ sale, onClose, onDone }) {
  const { user } = useAuth();
  const advance = useAction(advancePledgeStage, { success: 'Gold re-checked · balance sent to head office' });
  const [balance, setBalance] = useState(sale.pledge?.balance ?? '');
  const [note, setNote] = useState('');
  const sum = saleSummary({ ...sale, pledge: { ...sale.pledge, balance: Number(balance) || 0 } });
  const goldValue = sum.pledge?.goldValue ?? 0;
  const over = goldValue > 0 && sum.final > goldValue;

  const submit = async () => {
    if (await advance.run(sale.id, user, { balance, balanceNote: note })) onDone();
  };

  return (
    <FormModal title="Gold re-checked · balance to customer" size="md" onClose={onClose}>
      <Stack gap="sm">
        <Paper withBorder p="sm" radius="md">
          <Line label={`Release paid to ${sale.pledge?.institution || 'lender'}`} value={inr(sum.release)} sub={`slip ${sale.pledge?.slipNo || '—'}`} />
          <Line label="Gold value at the day's rate" value={goldValue ? inr(goldValue) : '—'} sub={sale.pledge?.gross ? `${Number(sale.pledge.gross).toFixed(3)} g @ ${sale.pledge.purity}%` : undefined} />
        </Paper>
        <NumberInput
          label="Balance amount paid to the customer"
          description="On top of the release. Enter 0 if there is no balance."
          withAsterisk
          prefix="₹"
          thousandSeparator=","
          thousandsGroupStyle="lakh"
          decimalScale={2}
          min={0}
          hideControls
          data-autofocus
          value={balance}
          onChange={setBalance}
        />
        <TextInput label="Note" placeholder="Optional, e.g. weight after re-check" value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Paper withBorder p="sm" radius="md" bg="var(--mantine-color-gray-light)">
          <Line label="Total purchase price" value={inr(sum.final)} sub="release + balance" />
          {sum.gst > 0 && <Line label={`− GST ${GST_PCT}% withheld`} value={inr(sum.gst)} sub={sum.balance > 0 ? 'from the balance' : 'from the release'} />}
          {sum.balance > 0 && <Line label="Customer receives" value={inr(sum.balancePaid)} />}
          {goldValue > 0 && <Line label="Left from gold value" value={inr(round2(goldValue - sum.final))} sub="company margin" />}
        </Paper>
        <Text size="xs" c="dimmed">
          {sale.payoutMode === 'cash'
            ? "Paid in cash: the release and the balance both come out of this branch's register (Funds) when head office closes the pledge."
            : 'Paid by bank transfer: the branch register (Funds) is not touched.'}
        </Text>
        {over && (
          <Alert color="red" p="xs" icon={<IconAlertTriangle size={16} />}>
            Release + balance ({inr(sum.final)}) is more than the gold value ({inr(goldValue)}). Check the amount before going on.
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={advance.loading} disabled={balance === '' || balance == null} leftSection={<IconCheck size={18} />}>
            Save & mark re-checked
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

/**
 * Gold in pledge · steps after approval. Head office marks its own steps (approval, balance paid);
 * the branch manager marks the rest. `floating` pins it to the bottom of the screen like a bottom bar
 * from the moment the page opens, until the pledge is closed.
 */
export function PledgeProgress({ sale, floating = false }) {
  const { user, can } = useAuth();
  const advance = useAction(advancePledgeStage, { success: (x) => (x.pledgeStage === 'closed' ? 'Pledge closed and bill generated' : 'Progress updated') });
  const [balanceOpen, setBalanceOpen] = useState(false);
  // Phones and narrow drawers: stack the steps above a full-width button instead of side by side.
  const narrow = useMediaQuery('(max-width: 62em)');
  const phone = useMediaQuery('(max-width: 48em)');
  const vertical = phone && !floating; // in a card (admin drawer) the steps read top to bottom
  const scroller = useRef(null);
  const current = pledgeStageIndex(sale);
  const next = nextPledgeStage(sale);
  const isAdmin = user?.role === 'admin';
  const mine = next && sale.status === 'approved' && (isAdmin || (next.by === 'branch' && can('bill.convert')));
  const waitingForHo = next && !mine && next.by === 'admin';
  const doneCount = current + 1;
  // The re-check asks for the balance first; every other step (closing included) is a single tap.
  const hasBalance = sale.pledge?.balance != null && (current >= 3 || sale.status === 'billed');

  // Swipeable steps: bring the step being worked on into view.
  useEffect(() => {
    const box = scroller.current;
    if (!box || vertical) return;
    const step = box.querySelectorAll('.mantine-Stepper-step')[Math.min(doneCount, PLEDGE_STAGES.length - 1)];
    if (step) box.scrollLeft = Math.max(0, step.offsetLeft - box.clientWidth / 2 + step.clientWidth / 2);
  }, [doneCount, vertical, narrow]);

  const action = !next ? (
    <Badge color="green" size="xl" leftSection={<IconCheck size={16} />}>Pledge closed</Badge>
  ) : mine ? (
    <Button size="md" fullWidth={narrow} onClick={() => (next.key === 'rechecked' ? setBalanceOpen(true) : advance.run(sale.id, user))} loading={advance.loading} leftSection={next.key === 'closed' ? <IconReceipt size={18} /> : <IconCheck size={18} />}>
      {next.key === 'closed' ? 'Close & generate bill' : `Mark "${next.label}" done`}
    </Button>
  ) : waitingForHo ? (
    <Paper px="md" py={8} radius="md" bg="var(--mantine-color-grape-light)">
      <Group gap={8} wrap="nowrap">
        <IconHourglass size={18} color="var(--mantine-color-grape-6)" />
        <div>
          <Text size="sm" fw={600}>Waiting for head office</Text>
          <Text size="xs" c="dimmed">{next.label}</Text>
        </div>
      </Group>
    </Paper>
  ) : null;

  const body = (
    <Group justify="space-between" align="center" gap={narrow ? 'sm' : 'lg'} wrap="nowrap" className="pledge-bar-inner" data-stacked={narrow || undefined}>
      <Box style={{ flex: 1, minWidth: 0, width: narrow ? '100%' : undefined }}>
        <Group gap={8} mb={8} wrap="nowrap">
          <IconTimeline size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={700}>Pledge progress</Text>
          <Badge variant="light" color={next ? 'gold' : 'green'}>{doneCount}/{PLEDGE_STAGES.length}</Badge>
          {next && <Text size="sm" c="dimmed" truncate visibleFrom="md">· next: <b>{next.label}</b>{next.hint ? ` — ${next.hint}` : ''}</Text>}
        </Group>
        {hasBalance && (
          <Text size="xs" c="dimmed" mb={6} className="num">
            Release <b>{inr(saleSummary(sale).release)}</b> + balance to customer <b>{inr(sale.pledge.balance)}</b> = <b>{inr(saleSummary(sale).final)}</b>
          </Text>
        )}
        <div ref={scroller} className="pledge-stepper-scroll" data-vertical={vertical || undefined}>
        <Stepper active={next ? doneCount : PLEDGE_STAGES.length} orientation={vertical ? 'vertical' : 'horizontal'} size="sm" iconSize={vertical ? 26 : 30} color="green" allowNextStepsSelect={false} className="pledge-stepper">
          {PLEDGE_STAGES.map((st) => {
            const at = sale[`stageAt_${st.key}`] ?? (st.key === 'approved' ? sale.decidedAt : null);
            return (
              <Stepper.Step
                key={st.key}
                label={st.label}
                description={at ? fmtDateTime(at) : st.by === 'admin' ? 'Head office' : 'Branch'}
                icon={st.by === 'admin' ? <IconBuildingBank size={15} /> : undefined}
                color={st.by === 'admin' && st.key === next?.key ? 'grape' : undefined}
              />
            );
          })}
        </Stepper>
        </div>
      </Box>
      {action && <Box style={{ flexShrink: 0, width: narrow ? '100%' : undefined }}>{action}</Box>}
    </Group>
  );
  const modal = balanceOpen && <PledgeBalanceModal sale={sale} onClose={() => setBalanceOpen(false)} onDone={() => setBalanceOpen(false)} />;

  if (!floating) {
    return <Card padding="md" withBorder>{body}{modal}</Card>;
  }
  return (
    <>
      <div className="pledge-bar-spacer" />
      <Portal>
        <div className="pledge-bar fade-in">{body}</div>
      </Portal>
      {modal}
    </>
  );
}

function StatusBanner({ sale, onBill, billing, canBill, cashShort, waitingPayment }) {
  const st = sale.status;
  if (st === 'pending') {
    return (
      <Alert color="yellow" icon={<IconHourglass size={18} />} title="Waiting for head office approval" className="fade-in">
        Sent {fmtDateTime(sale.submittedAt)}. This page updates by itself when head office decides.
      </Alert>
    );
  }
  if (st === 'rejected') {
    return (
      <Alert color="red" icon={<IconX size={18} />} title="Rejected by head office" className="fade-in">
        {sale.decisionNote || 'No reason given.'} Fix the details below and submit again.
      </Alert>
    );
  }
  if (st === 'approved') {
    const amended = round2(sale.approvedAmount) !== round2(sale.totals?.offer ?? sale.approvedAmount);
    return (
      <Alert color="green" icon={<IconCircleCheck size={18} />} title="Approved by head office" className="fade-in">
        <Group justify="space-between" align="flex-end" gap="sm">
          <div>
            <Text size="sm">
              Approved amount <b className="num">{inr(sale.approvedAmount)}</b>
              {amended && <Text span c="orange.8" fw={600}> · amended by admin</Text>}
              {' '}· customer receives <b className="num">{inr(sale.totals?.payable)}</b>
            </Text>
            {sale.decisionNote && <Text size="xs" c="dimmed">Note: {sale.decisionNote}</Text>}
            {waitingPayment && <Text size="xs" c="dimmed">Head office records the payment to the customer; the invoice appears in Transactions once it's marked paid.</Text>}
            {canBill && cashShort && <Text size="xs" c="red">{cashShort}</Text>}
          </div>
          {canBill && (
            <Button color="green" leftSection={<IconReceipt size={16} />} onClick={onBill} loading={billing} disabled={!!cashShort}>
              Generate final bill
            </Button>
          )}
        </Group>
      </Alert>
    );
  }
  if (st === 'billed') {
    return (
      <Alert color="blue" icon={<IconFileCheck size={18} />} title="Bill generated" className="fade-in">
        <Group justify="space-between" gap="sm">
          <Text size="sm">Customer receives <b className="num">{inr(sale.totals?.payable)}</b>.</Text>
          <Button variant="light" size="xs" leftSection={<IconPrinter size={15} />} component="a" href={`/print/bill/${sale.transactionId}`} target="_blank">
            Print bill
          </Button>
        </Group>
      </Alert>
    );
  }
  return null;
}

/**
 * Gold assessment → payment → KYC → submit for approval → final bill, all on the walk-in page.
 * `beforeSubmit` saves any changes to the customer's details made in the walk-in form above.
 */
export function SaleSection({ sale, customer, beforeSubmit, onNext, onCustomerError }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { registers, cash } = useData('registers', 'cash');
  const editable = EDITABLE.includes(sale.status);
  const [d, setD] = useState(() => fromSale(sale));
  const [saving, setSaving] = useState(false);
  const [margin, setMargin] = useState({ amount: sale.marginAmount || '', pct: '' });
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({}); // { field: message } from the last failed submit
  const errorFor = (field) => errors[field] || undefined;
  const bill = useAction(billSale, { success: 'Final bill generated' });
  const timer = useRef(null);
  const firstRun = useRef(true);

  const pledge = sale.txnModel === 'pledge_release';
  const sum = useMemo(() => {
    const base = { ...d, txnModel: sale.txnModel, rate24: sale.rate24 };
    return saleSummary(sale.status === 'approved' || sale.status === 'billed' ? { ...base, approvedAmount: sale.approvedAmount } : base);
  }, [d, sale.status, sale.approvedAmount, sale.txnModel, sale.rate24]);
  const account = d.payoutMode !== 'cash';
  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const setBank = (k, v) => setD((x) => ({ ...x, bank: { ...x.bank, [k]: v } }));
  const setDoc = (k, v) => setD((x) => ({ ...x, docs: { ...x.docs, [k]: v } }));
  const setP = (patch) => setD((x) => ({ ...x, pledge: { ...x.pledge, ...patch } }));

  // Any edit clears the highlight from the last failed submit.
  const lastD = useRef(d);
  useEffect(() => {
    if (lastD.current !== d && Object.keys(errors).length) setErrors({});
    lastD.current = d;
  }, [d, errors]);

  // Auto-save the draft a moment after each change (quietly, without a toast).
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return undefined;
    }
    if (!editable) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setSaving(true);
      try {
        await saveSale(sale.id, d, user);
        qc.invalidateQueries({ queryKey: ['sales'] });
      } catch {
        /* shown on submit */
      } finally {
        setSaving(false);
      }
    }, 1200);
    return () => clearTimeout(timer.current);
  }, [d, editable, sale.id, user, qc]);

  // Margin can be typed as ₹ or %, each keeps the other in step.
  const calc = sum.calculated;
  const onMarginAmount = (v) => {
    const amt = Math.min(Number(v) || 0, calc);
    setMargin({ amount: v, pct: calc > 0 && v !== '' ? round2((amt / calc) * 100) : '' });
    set({ marginAmount: amt });
  };
  const onMarginPct = (v) => {
    const amt = round2((calc * (Number(v) || 0)) / 100);
    setMargin({ amount: v === '' ? '' : amt, pct: v });
    set({ marginAmount: amt });
  };
  const shownPct = margin.pct !== '' ? margin.pct : calc > 0 && d.marginAmount ? round2((d.marginAmount / calc) * 100) : '';

  const send = () =>
    modals.openConfirmModal({
      title: 'Submit for head office approval?',
      children: (
        <Text size="sm">
          {pledge ? <>Release amount <b>{inr(sum.offer)}</b> for pledge slip {d.pledge?.slipNo || '—'}{sum.pledge?.ltv != null ? ` (LTV ${sum.pledge.ltv.toFixed(1)}%)` : ''}.</> : <>Final offer <b>{inr(d.override?.amount || sum.offer)}</b> for {sum.count} ornament(s), {sum.net.toFixed(3)} g net.</>} You can't change it while it's waiting for approval.
        </Text>
      ),
      labels: { confirm: 'Submit', cancel: 'Cancel' },
      onConfirm: async () => {
        clearTimeout(timer.current);
        if (beforeSubmit && !(await beforeSubmit())) return;
        setSubmitting(true);
        try {
          await submitSale(sale.id, d, user);
          setErrors({});
          qc.invalidateQueries();
          notifications.show({ color: 'green', title: 'Done', message: 'Sent to head office for approval' });
        } catch (err) {
          notifications.show({ color: 'red', title: 'Could not complete', message: err.message, autoClose: 6000 });
          if (err.field?.startsWith('customer.')) {
            onCustomerError?.(err.field.slice('customer.'.length), err.message);
          } else if (err.field) {
            setErrors({ [err.field]: err.message });
          }
          focusFirstError();
        } finally {
          setSubmitting(false);
        }
      },
    });

  const reg = registerSummary(registers, cash, sale.branchId, todayKey());
  const cashNeeded = sale.payoutMode === 'cash' ? sum.payable : sale.payoutMode === 'cash_account' ? Number(sale.cashPart) || 0 : 0;
  const cashShort = sale.status !== 'approved' || cashNeeded <= 0
    ? null
    : !reg.register || reg.register.closedAt
      ? "Today's cash register isn't open, so the cash can't be paid out yet."
      : reg.balance < cashNeeded
        ? `Not enough cash in the register (${inr(reg.balance)} available, ${inr(cashNeeded)} needed).`
        : null;

  const docRequired = (doc) => !!doc.required;

  const renderDoc = (doc) => {
    const req = docRequired(doc);
    const has = d.docs?.[doc.key]?.length > 0;
    return (
      <Paper key={doc.key} withBorder p="xs" radius="md" className="doc-row" data-done={has || undefined}>
        <Group justify="space-between" align="flex-start" gap="sm">
          <Group gap={6} wrap="nowrap" mt={4}>
            {doc.kind === 'video' ? <IconVideo size={15} /> : <IconId size={15} />}
            <Text size="sm" fw={500}>
              {doc.label}
              {req && <Text span c="red"> *</Text>}
            </Text>
            {!req && !has && <Badge size="xs" color="gray" variant="light">Optional</Badge>}
            {has && <Badge size="xs" color="green">Uploaded</Badge>}
          </Group>
          <Box w={{ base: '100%', sm: 460 }}>
            {doc.kind === 'video' ? (
              <VideoInput value={d.docs?.[doc.key]} disabled={!editable} onChange={(v) => setDoc(doc.key, v)} />
            ) : (
              <PhotoInput label={null} value={d.docs?.[doc.key] ?? []} disabled={!editable} onChange={(v) => setDoc(doc.key, v)} error={errorFor(`docs.${doc.key}`)} />
            )}
          </Box>
        </Group>
      </Paper>
    );
  };
  const docsDone = KYC_DOCS.filter(docRequired).every((doc) => d.docs?.[doc.key]?.length);

  return (
    <Stack gap="md" id="sale-section" className="fade-in">
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <IconDiamond size={18} color="var(--mantine-primary-color-filled)" />
          <Text fw={700}>{TXN_TYPES[sale.txnModel]}</Text>
          <Text size="sm" c="dimmed">· {customer?.name} · {customer?.mobile} · {sale.ref}</Text>
          <Badge color={SALE_STATUS[sale.status].color}>{SALE_STATUS[sale.status].label}</Badge>
        </Group>
        <Group gap="xs">
          {editable && (
            <Text size="xs" c="dimmed">
              {saving ? <><Loader size={10} /> Saving…</> : <><IconDeviceFloppy size={12} /> Draft saved automatically</>}
            </Text>
          )}
          <Badge variant="outline" color="gold" size="lg">24K rate {inr(sale.rate24)}/g</Badge>
        </Group>
      </Group>

      {sale.status !== 'billed' && <StatusBanner
        sale={{ ...sale, totals: sum }}
        canBill={false}
        waitingPayment={!pledge}
        cashShort={cashShort}
        billing={bill.loading}
        onBill={() => bill.run(sale.id, user)}
      />}


      {pledge ? (
        <fieldset disabled={!editable} className="plain-fieldset">
          <Stack gap="md">
            <PledgeSlipCard p={d.pledge} setP={setP} sum={sum} rate24={sale.rate24} errorFor={errorFor} />
            <Card padding="md">
              <Step n={2} title="Pledged ornaments" hint="optional now · checked again when the gold is collected" done={sum.count > 0} right={<Badge variant="light" color="gray">{sum.count} added</Badge>} />
              <OrnamentTable rows={d.items} rate={sale.rate24} priced={false} readOnly={!editable} onChange={(items) => set({ items })} errorRow={Object.keys(errors).find((k) => k.startsWith('items.')) ? Number(Object.keys(errors).find((k) => k.startsWith('items.')).split('.')[1]) : null} />
              <Box mt="sm" maw={520}>
                <PhotoInput label="Pledge / estimate slip photos *" value={d.photos} disabled={!editable} onChange={(photos) => set({ photos })} error={errorFor('photos')} />
                <Text size="xs" c="dimmed" mt={4}>Upload the pledge copy or bank estimate slip the customer brought.</Text>
              </Box>
            </Card>
          </Stack>
        </fieldset>
      ) : (
      <Card padding="md">
        <Step n={1} title="Gold assessment" hint="type straight into the table · use + / − to add or remove rows" done={sum.count > 0 && sum.offer > 0} />
        <OrnamentTable rows={d.items} rate={sale.rate24} readOnly={!editable} onChange={(items) => set({ items })} errorRow={Object.keys(errors).find((k) => k.startsWith('items.')) ? Number(Object.keys(errors).find((k) => k.startsWith('items.')).split('.')[1]) : null} />
        <Grid gutter="md" mt="sm" align="flex-end">
          <Grid.Col span={{ base: 12, md: 6 }}>
            <PhotoInput label={pledge ? 'Gold / pledge slip photos *' : 'Gold / ornament photos *'} value={d.photos} disabled={!editable} onChange={(photos) => set({ photos })} error={errorFor('photos')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <SimpleGrid cols={4} spacing="xs" className="mini-stats">
              <div><Text size="xs" c="dimmed">Ornaments</Text><Text fw={700} className="num">{sum.count}</Text></div>
              <div><Text size="xs" c="dimmed">Gross</Text><Text fw={700} className="num">{sum.gross.toFixed(3)} g</Text></div>
              <div><Text size="xs" c="dimmed">Net gold</Text><Text fw={700} className="num">{sum.net.toFixed(3)} g</Text></div>
              <div><Text size="xs" c="dimmed">Calculated</Text><Text fw={700} c="green.8" className="num">{inr(sum.calculated)}</Text></div>
            </SimpleGrid>
          </Grid.Col>
        </Grid>
      </Card>
      )}

      <fieldset disabled={!editable} className="plain-fieldset">
        <Grid gutter="md">
          {/* 2 · Payment */}
          <Grid.Col span={{ base: 12, lg: 6 }}>
            <Card padding="md" h="100%">
              <Step n={pledge ? 3 : 2} title={pledge ? 'Release payment' : 'Payment to customer'} hint={pledge ? 'how the release is carried' : 'paid by the branch after approval'} />
              {pledge ? (
                <>
                  <Switch size="sm" label={`Withhold ${GST_PCT}% GST (deducted from payout)`} checked={d.gstWithheld} onChange={(e) => set({ gstWithheld: e.currentTarget.checked })} />
                  {d.gstWithheld && <Text size="xs" c="dimmed" mt={4}>GST {inr(sum.gst)} withheld and remitted to govt.</Text>}
                  <Group gap="sm" mt="sm" wrap="nowrap">
                    <Text size="sm" fw={account ? 600 : 400} c={account ? undefined : 'dimmed'}>Transfer to account</Text>
                    <Switch
                      size="md"
                      checked={!account}
                      onChange={(e) => set({ payoutMode: e.currentTarget.checked ? 'cash' : 'account' })}
                      aria-label="Pay the release in cash instead of transfer to account"
                    />
                    <Text size="sm" fw={account ? 400 : 600} c={account ? 'dimmed' : undefined}>Cash</Text>
                  </Group>
                  <Collapse expanded={account}>
                    <Paper withBorder p="sm" mt="sm" radius="md">
                      <Group gap={6} mb={6}>
                        <IconBuildingBank size={15} />
                        <Text size="sm" fw={600}>Transfer to account</Text>
                        <Text size="xs" c="dimmed">pledge institution, customer or relative</Text>
                      </Group>
                      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs" verticalSpacing={6}>
                        <TextInput size="xs" label="Account holder" error={errorFor('bank.holder')} value={d.bank.holder ?? ''} onChange={(e) => setBank('holder', e.currentTarget.value)} />
                        <Select size="xs" label="Relationship" data={['Self', 'Pledge institution', ...RELATIONS]} allowDeselect={false} value={d.bank.relation ?? 'Self'} onChange={(v) => setBank('relation', v)} />
                        <TextInput size="xs" label="Account number" error={errorFor('bank.accountNo')} inputMode="numeric" value={d.bank.accountNo ?? ''} onChange={(e) => setBank('accountNo', digits(e.currentTarget.value, 18))} />
                        <TextInput size="xs" label="IFSC" error={errorFor('bank.ifsc')} maxLength={11} value={d.bank.ifsc ?? ''} onChange={(e) => setBank('ifsc', e.currentTarget.value.toUpperCase())} />
                        <TextInput size="xs" label="Bank name" error={errorFor('bank.bankName')} value={d.bank.bankName ?? ''} onChange={(e) => setBank('bankName', e.currentTarget.value)} />
                        <TextInput size="xs" label="Branch" value={d.bank.branchName ?? ''} onChange={(e) => setBank('branchName', e.currentTarget.value)} />
                      </SimpleGrid>
                    </Paper>
                  </Collapse>
                  <Stack gap={4} mt="sm" className="summary-box">
                    <Line label="Release amount" value={inr(sum.calculated)} />
                    {sale.approvedAmount != null && sale.status !== 'rejected' && <Line label="Approved amount" value={inr(sum.final)} />}
                    {d.gstWithheld && <Line label={`− GST ${GST_PCT}%`} value={inr(sum.gst)} sub="remitted to govt" />}
                    <Line strong label="Release payout" value={inr(sum.payable)} color="green.8" />
                  </Stack>
                </>
              ) : (
              <>
              <Radio.Group label="Payout preference" withAsterisk value={d.payoutMode} onChange={(v) => set({ payoutMode: v })}>
                <Group gap="md" mt={4}>
                  {PAYOUT_MODES.map((m) => <Radio key={m.value} value={m.value} label={m.label} />)}
                </Group>
              </Radio.Group>

              <Collapse expanded={account}>
                <Paper withBorder p="sm" mt="sm" radius="md">
                  <Group gap={6} mb={6}>
                    <IconBuildingBank size={15} />
                    <Text size="sm" fw={600}>Payout bank account</Text>
                    <Text size="xs" c="dimmed">customer's own or a relative's</Text>
                  </Group>
                  <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs" verticalSpacing={6}>
                    <TextInput size="xs" label="Account holder" error={errorFor('bank.holder')} value={d.bank.holder ?? ''} onChange={(e) => setBank('holder', e.currentTarget.value)} />
                    <Select size="xs" label="Relationship" data={['Self', ...RELATIONS]} allowDeselect={false} value={d.bank.relation ?? 'Self'} onChange={(v) => setBank('relation', v)} />
                    <TextInput size="xs" label="Account number" error={errorFor('bank.accountNo')} inputMode="numeric" value={d.bank.accountNo ?? ''} onChange={(e) => setBank('accountNo', digits(e.currentTarget.value, 18))} />
                    <TextInput size="xs" label="IFSC" error={errorFor('bank.ifsc')} maxLength={11} value={d.bank.ifsc ?? ''} onChange={(e) => setBank('ifsc', e.currentTarget.value.toUpperCase())} />
                    <TextInput size="xs" label="Bank name" error={errorFor('bank.bankName')} value={d.bank.bankName ?? ''} onChange={(e) => setBank('bankName', e.currentTarget.value)} />
                    <TextInput size="xs" label="Branch" value={d.bank.branchName ?? ''} onChange={(e) => setBank('branchName', e.currentTarget.value)} />
                  </SimpleGrid>
                  {d.payoutMode === 'cash_account' && (
                    <NumberInput size="xs" mt={6} label="Cash part (rest goes to the account)" prefix="₹" thousandSeparator="," thousandsGroupStyle="lakh" min={0} decimalScale={2} hideControls value={d.cashPart} onChange={(v) => set({ cashPart: v })} maw={260} error={errorFor('cashPart')} />
                  )}
                </Paper>
              </Collapse>

              <Paper withBorder p="sm" mt="sm" radius="md" className="margin-box">
                <Group gap={6} mb={6}>
                  <IconLock size={14} />
                  <Text size="sm" fw={600}>Internal margin</Text>
                  <Text size="xs" c="dimmed">not shown to the customer</Text>
                </Group>
                <Group gap="xs" wrap="nowrap" align="center">
                  <NumberInput size="xs" style={{ flex: 1 }} prefix="₹" thousandSeparator="," thousandsGroupStyle="lakh" min={0} decimalScale={2} hideControls placeholder="0.00" value={margin.amount === '' && d.marginAmount ? d.marginAmount : margin.amount} onChange={onMarginAmount} aria-label="Margin amount" />
                  <Text size="xs" c="dimmed">or</Text>
                  <NumberInput size="xs" w={110} suffix=" %" min={0} max={100} decimalScale={2} hideControls placeholder="0 %" value={shownPct} onChange={onMarginPct} aria-label="Margin percent" />
                </Group>
              </Paper>

              <Group justify="space-between" mt="sm">
                <Switch size="sm" label={`Withhold ${GST_PCT}% GST (deducted from payout)`} checked={d.gstWithheld} onChange={(e) => set({ gstWithheld: e.currentTarget.checked })} />
              </Group>

              <Stack gap={4} mt="sm" className="summary-box">
                <Line label="Calculated value" value={inr(sum.calculated)} />
                <Line label="− Internal margin" value={inr(sum.margin)} />
                <Line label={sale.approvedAmount != null && sale.status !== 'rejected' ? 'Approved amount' : 'Final offer'} value={inr(sum.final)} />
                {d.gstWithheld && <Line label={`− GST ${GST_PCT}%`} value={inr(sum.gst)} sub="remitted to govt" />}
                <Line strong label="Customer receives" value={inr(sum.payable)} color="green.8" />
              </Stack>

              {editable && (
                <Box mt="xs">
                  {d.override ? (
                    <Paper withBorder p="xs" radius="md" className="fade-in">
                      <Group justify="space-between" mb={4}>
                        <Text size="xs" fw={600}>Request a different final amount</Text>
                        <Anchor size="xs" c="red" onClick={() => set({ override: null })}>Remove</Anchor>
                      </Group>
                      <Group gap="xs" wrap="nowrap" align="flex-start">
                        <NumberInput size="xs" w={150} prefix="₹" thousandSeparator="," thousandsGroupStyle="lakh" hideControls decimalScale={2} placeholder="Amount" value={d.override.amount} onChange={(v) => set({ override: { ...d.override, amount: v } })} error={errorFor('override.amount') ? true : undefined} />
                        <TextInput size="xs" style={{ flex: 1 }} placeholder="Reason, e.g. customer quoted a competitor's rate" value={d.override.reason} onChange={(e) => set({ override: { ...d.override, reason: e.currentTarget.value } })} error={errorFor('override.reason') ? true : undefined} />
                      </Group>
                    </Paper>
                  ) : (
                    <Anchor size="xs" onClick={() => set({ override: { amount: '', reason: '' } })}>Request override of the final amount</Anchor>
                  )}
                </Box>
              )}
              {!editable && sale.override && (
                <Text size="xs" c="orange.8" mt="xs">Override requested: {inr(sale.override.amount)} · {sale.override.reason}</Text>
              )}
              </>
              )}
            </Card>
          </Grid.Col>

          {/* 3 · KYC & documents */}
          <Grid.Col span={{ base: 12, lg: 6 }}>
            <Card padding="md" h="100%">
              <Step n={pledge ? 4 : 3} title="KYC & documents" hint="only the customer photo is required" done={docsDone} right={<Badge color={docsDone ? 'green' : 'gray'} variant="light">{KYC_DOCS.filter((x) => d.docs?.[x.key]?.length).length}/{KYC_DOCS.length} uploaded</Badge>} />
              <Stack gap="xs">
                {/* Required first, then the optional ones, all always visible. */}
                {KYC_DOCS.filter(docRequired).map(renderDoc)}
                {KYC_DOCS.filter((x) => !docRequired(x)).map(renderDoc)}
              </Stack>
            </Card>
          </Grid.Col>
        </Grid>
      </fieldset>

      {editable && (
        <Card padding="sm" className="action-bar">
          <Group justify="space-between" gap="sm">
            <Group gap={6}>
              {sum.offer > 0 ? <IconClockHour4 size={16} color="var(--mantine-color-dimmed)" /> : <IconAlertTriangle size={16} color="var(--mantine-color-orange-6)" />}
              <Text size="sm" c="dimmed">
                {sum.offer > 0 ? <>{pledge ? 'Release amount' : 'Final offer'} <b className="num">{inr(d.override?.amount || sum.offer)}</b> · head office is notified on submit</> : pledge ? 'Fill in the pledge slip to see the release amount' : 'Fill in the ornaments to see the offer'}
              </Text>
            </Group>
            <Group gap="xs">
              <Tooltip label="Start the next walk-in. This sale stays saved as a draft.">
                <Button variant="default" onClick={onNext}>Later</Button>
              </Tooltip>
              <Button leftSection={<IconSend size={16} />} onClick={send} loading={submitting}>
                Submit for admin approval
              </Button>
            </Group>
          </Group>
        </Card>
      )}
      {pledge && sale.status === 'approved' && <PledgeProgress sale={sale} floating />}
      {pledge && sale.status === 'billed' && <PledgeProgress sale={sale} />}
      {sale.status === 'billed' && <StatusBanner sale={{ ...sale, totals: sum }} />}

      {!editable && (
        <Group justify="flex-end">
          <Button variant="default" component={Link} to="/walk-in" onClick={onNext}>Start next walk-in</Button>
        </Group>
      )}
    </Stack>
  );
}
