import { cloneElement, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Alert, Anchor, Badge, Box, Breadcrumbs, Button, Card, CloseButton, Collapse, Divider, Grid, Group, Loader, Menu, Modal, NumberInput, Paper, Radio,
  Select, SimpleGrid, Stack, Table, Text, TextInput, ThemeIcon, Title,
} from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useForm } from '@mantine/form';
import {
  IconAlertTriangle, IconCalendar, IconCash, IconCircleCheck, IconCoins, IconDeviceMobile, IconDiamond,
  IconFileDescription, IconId, IconInfoCircle, IconBuildingBank, IconPhoneCall, IconPrinter, IconUser, IconUserPlus,
  IconUsers, IconLock, IconRefresh,
} from '@tabler/icons-react';
import { modals } from '@mantine/modals';
import { useAuth } from '../auth/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { useAction, useData } from '../data/hooks';
import { changeSaleModel, createSale, discardSale, saveWalkIn, updateCustomer } from '../data/services';
import { notifications } from '@mantine/notifications';
import { SaleSection } from '../components/SaleSection';
import { focusFirstError } from '../lib/focusError';
import { inScope, isToday } from '../data/selectors';
import { rateForDay } from '../data/selectors';
import { useWorkingBranch } from '../components/pickers';
import { PhotoInput } from '../components/PhotoInput';
import {
  BRAND, SALE_STATUS, TXN_TYPES, HALLMARK_OPTIONS, ID_TYPES, NO_GOLD_REASONS, PAN_THRESHOLD, PAYOUT_MODES, PURITY_GRADES, RELATIONS, TXN_MODELS, WALKIN_TYPES,
} from '../config';
import { computeLine } from '../lib/calc';
import { digits, isGstin, isMobile, isPan } from '../lib/validators';
import { fmtDateTime, grams, inr, todayKey } from '../lib/format';

const EMPTY = {
  name: '', altMobile: '', area: '', city: '', state: 'Andhra Pradesh',
  nomineeName: '', nomineeRelation: null, nomineePhone: '',
  payoutMode: 'cash', idType: null, idNumber: '', pan: '', gstin: '',
  broughtGold: null, txnModel: 'gold_in_hand',
  grossWeight: '', pieces: '', hallmark: null, walkInType: 'Direct', ornamentPhotos: [], slipPhotos: [],
  noGoldReason: null, noGoldNote: '', followUpDate: null,
};

// The unsaved walk-in form is kept in the browser (outside the app data) so a reload doesn't wipe it.
const DRAFT_KEY = 'ngcrm-ui:walkin-draft';

function readDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
    return d && d.day === dayjs().format('YYYY-MM-DD') ? d : null;
  } catch {
    return null;
  }
}

function writeDraft({ mobile, values }) {
  const day = dayjs().format('YYYY-MM-DD');
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ day, mobile, values }));
  } catch {
    try {
      // Too big with photos: keep the typed fields at least.
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ day, mobile, values: { ...values, ornamentPhotos: [], slipPhotos: [] } }));
    } catch {
      /* ignore */
    }
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

function CardTitle({ icon: Icon, title, hint, right }) {
  return (
    <Group justify="space-between" wrap="nowrap" mb="sm" gap="xs" mih={26}>
      <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
        <Icon size={16} stroke={1.8} color="var(--mantine-primary-color-filled)" style={{ flexShrink: 0 }} />
        <Text fw={600} size="sm">{title}</Text>
        {hint && (
          <Text size="xs" c="dimmed" truncate visibleFrom="sm">
            · {hint}
          </Text>
        )}
      </Group>
      {right}
    </Group>
  );
}

function Choice({ value, icon: Icon, title, text, color }) {
  return (
    <Radio.Card value={value} px="sm" py={8} radius="md" className="choice-card" data-tone={color}>
      <Group wrap="nowrap" gap="sm">
        <ThemeIcon variant="light" color={color} size={30} radius="md" className="choice-icon">
          <Icon size={16} />
        </ThemeIcon>
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Text fw={600} size="sm">{title}</Text>
          {text && <Text size="xs" c="dimmed">{text}</Text>}
        </Box>
        <Radio.Indicator />
      </Group>
    </Radio.Card>
  );
}

function printSlip({ customer, mobile, branch, quote, input }) {
  const w = window.open('', '_blank', 'width=420,height=640');
  if (!w) return;
  const row = (k, v) => `<tr><td>${k}</td><td style="text-align:right">${v}</td></tr>`;
  w.document.write(`<!doctype html><html><head><title>Estimate slip</title><style>
    body{font-family:Inter,system-ui,sans-serif;padding:20px;color:#222;font-size:13px}
    h1{font-size:16px;margin:0}small{color:#666}table{width:100%;border-collapse:collapse;margin-top:12px}
    td{padding:6px 0;border-bottom:1px dashed #ccc}.total td{font-weight:700;font-size:15px;border:none;padding-top:10px}
    .note{margin-top:14px;font-size:11px;color:#666}</style></head><body>
    <h1>${BRAND.name}</h1><small>${branch ?? ''} · Estimate slip · ${dayjs().format('DD MMM YYYY, h:mm A')}</small>
    <table>
      ${row('Customer', `${customer} (${mobile})`)}
      ${row('Gross weight', grams(quote.gross))}
      ${row('Stone / dust', grams(quote.stone + quote.dust))}
      ${row('Net weight', grams(quote.net))}
      ${row('Purity', `${quote.purity}%`)}
      ${row(`Rate (${input.basis === 'imps' ? 'IMPS' : 'Cash'})`, `${inr(quote.rate)}/g`)}
      ${row('Deduction', `${quote.marginPct}%`)}
      <tr class="total"><td>Approx. value</td><td style="text-align:right">${inr(quote.payable)}</td></tr>
    </table>
    <p class="note">Indicative only, valid today. Final value after testing each ornament. Not a bill.</p>
    <script>window.onload=()=>{window.print()}</script></body></html>`);
  w.document.close();
}

function EstimateSlipModal({ opened, onClose, rates, defaults, onSave, saving }) {
  const [input, setInput] = useState(() => ({ gross: defaults.gross || '', stone: 0, dust: 0, purity: 91.6, basis: 'cash', marginPct: 3, pcs: defaults.pcs || 1 }));
  const set = (k) => (v) => setInput((s) => ({ ...s, [k]: v }));
  const ok = rates && Number(input.gross) > 0 && Number(input.stone) < Number(input.gross);
  const quote = rates ? computeLine({ ...input, gross: Number(input.gross) || 0 }, rates) : null;

  return (
    <Modal opened={opened} onClose={onClose} title="Estimate slip" size="lg" centered>
      {!rates ? (
        <Alert color="orange" icon={<IconAlertTriangle size={16} />}>Today's buying rate isn't set yet. Ask head office to set it.</Alert>
      ) : (
        <Stack gap="sm">
          <Text size="xs" c="dimmed">Quick price for the customer. No KYC or payment; nothing is billed.</Text>
          <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm" verticalSpacing="sm">
            <NumberInput label="Gross (g)" min={0} decimalScale={3} value={input.gross} onChange={set('gross')} data-autofocus />
            <NumberInput label="Stone / dust (g)" min={0} decimalScale={3} value={input.stone} onChange={set('stone')} />
            <Group gap={4} wrap="nowrap" align="flex-end">
              <Select label="Purity" w={110} data={PURITY_GRADES.map((g) => ({ value: g.value, label: g.label.split(' ·')[0] }))} value={input.grade ?? '91.6'} onChange={(v) => setInput((x) => ({ ...x, grade: v, purity: Number(v) }))} allowDeselect={false} />
              <NumberInput style={{ flex: 1 }} suffix=" %" min={0} max={100} decimalScale={2} hideControls value={input.purity} onChange={set('purity')} aria-label="Purity percent" />
            </Group>
            <Select label="Rate basis" data={[{ value: 'cash', label: `Cash · ${inr(rates.cash)}/g` }, { value: 'imps', label: `IMPS · ${inr(rates.imps)}/g` }]} value={input.basis} onChange={set('basis')} allowDeselect={false} />
            <NumberInput label="Deduction %" min={0} max={20} decimalScale={2} value={input.marginPct} onChange={set('marginPct')} />
          </SimpleGrid>
          <Paper withBorder p="sm" bg="var(--mantine-primary-color-light)">
            <Table withRowBorders={false} verticalSpacing={2} fz="sm">
              <Table.Tbody>
                <Table.Tr><Table.Td c="dimmed">Net weight</Table.Td><Table.Td ta="right" className="num">{grams(quote.net)}</Table.Td></Table.Tr>
                <Table.Tr><Table.Td c="dimmed">Rate × purity</Table.Td><Table.Td ta="right" className="num">{inr(quote.rate)} × {quote.purity}%</Table.Td></Table.Tr>
                <Table.Tr>
                  <Table.Td fw={700}>Approx. value</Table.Td>
                  <Table.Td ta="right" fw={700} fz="lg" className="num">{inr(quote.payable)}</Table.Td>
                </Table.Tr>
              </Table.Tbody>
            </Table>
          </Paper>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Close</Button>
            <Button leftSection={<IconPrinter size={16} />} disabled={!ok} loading={saving} onClick={() => onSave(input, quote)}>
              Save visit & print slip
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

export default function WalkIn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Opened from Transactions as /transactions/:saleId → shows that sale with its own heading.
  const { saleId: routeSaleId } = useParams();
  const viewMode = !!routeSaleId;
  const saleParam = routeSaleId ?? params.get('sale');
  const { user, can } = useAuth();
  const { branchId, picker } = useWorkingBranch();
  const { customers, branches, rates, sales, visits, loading: dataLoading } = useData('customers', 'branches', 'rates', 'sales', 'visits');
  const qc = useQueryClient();
  const [fresh, setFresh] = useState(null); // { sale, customer } just created, until the lists refresh
  const { branchId: scopeBranch } = useAuth();
  const save = useAction(saveWalkIn, { success: (c) => `Walk-in saved for ${c.name}` });

  const [mobile, setMobile] = useState(() => digits(params.get('mobile') ?? '', 10));
  const [mobileErr, setMobileErr] = useState(null);
  const [lookup, setLookup] = useState(null); // { mobile, customer | null }
  const [searching, setSearching] = useState(false);
  const [slipOpen, setSlipOpen] = useState(false);
  const [busyIntent, setBusyIntent] = useState(null);
  const timer = useRef(null);
  const nameRef = useRef(null);
  const intent = useRef('sale');
  const [saleId, setSaleId] = useState(() => saleParam);
  const [startingSale, setStartingSale] = useState(false);
  const sale = saleId ? sales.find((x) => x.id === saleId) ?? (fresh?.sale.id === saleId ? fresh.sale : null) : null;
  const saleCustomer = sale ? customers.find((c) => c.id === sale.customerId) ?? (fresh?.customer.id === sale.customerId ? fresh.customer : null) : null;
  const openSales = inScope(sales, scopeBranch).filter(
    (x) => x.status !== 'billed' && (can('history.view') || isToday(x.createdAt)),
  );

  const todayRate = rateForDay(rates, todayKey());
  const ratesToday = todayRate?.date === todayKey() ? todayRate : null;

  const form = useForm({
    initialValues: EMPTY,
    validate: {
      name: (v) => (v.trim().length >= 2 ? null : 'Full name is required'),
      altMobile: (v) => (!v ? null : !isMobile(v) ? 'Not a valid mobile number' : v === lookup?.mobile ? 'Must differ from primary mobile' : null),
      nomineePhone: (v) => (!v || isMobile(v) ? null : 'Not a valid mobile number'),
      nomineeName: (v, all) => (v && v.trim().toLowerCase() === all.name.trim().toLowerCase() ? 'Nominee cannot be the customer' : null),
      idType: (v) => (intent.current === 'sale' && !v ? 'Required for sale' : null),
      idNumber: (v) => (intent.current === 'sale' && !v.trim() ? 'Required for sale' : null),
      pan: (v) => (!v || isPan(v) ? null : 'Format: ABCDE1234F'),
      gstin: (v) => (!v || isGstin(v) ? null : 'Not a valid GSTIN'),
      broughtGold: (v) => (intent.current === 'sale' && v !== 'yes' ? 'Select whether the customer brought gold' : null),
      grossWeight: (v) => (v === '' || Number(v) > 0 ? null : 'Must be more than 0'),
    },
  });

  useEffect(() => () => clearTimeout(timer.current), []);

  const search = (m, extra = null) => {
    const found = customers.find((c) => c.mobile === m || c.altMobile === m) ?? null;
    setLookup({ mobile: m, customer: found });
    if (found) {
      form.setValues({
        ...form.values,
        name: found.name,
        altMobile: found.altMobile ?? '',
        area: found.area ?? '',
        city: found.city ?? '',
        state: found.state || 'Andhra Pradesh',
        nomineeName: found.nominee?.name ?? '',
        nomineeRelation: found.nominee?.relation || null,
        nomineePhone: found.nominee?.phone ?? '',
        payoutMode: found.payoutMode || 'cash',
        idType: found.idType || null,
        idNumber: found.idNumber ?? '',
        pan: found.pan ?? '',
        gstin: found.gstin ?? '',
        ...extra,
      });
    } else if (extra) {
      form.setValues({ ...form.values, ...extra });
    } else {
      if (lookup?.customer) form.setValues({ ...EMPTY });
      if (!form.values.name) setTimeout(() => nameRef.current?.focus(), 50);
    }
    form.resetDirty();
  };

  // Look the customer up automatically as soon as 10 valid digits are typed.
  const onMobileChange = (value) => {
    const m = digits(value, 10);
    setMobile(m);
    setMobileErr(null);
    clearTimeout(timer.current);
    if (lookup && m !== lookup.mobile) {
      setLookup(null);
      if (lookup.customer) form.setValues(EMPTY); // drop autofilled details
    }
    if (m.length < 10) {
      setSearching(false);
      return;
    }
    if (!isMobile(m)) {
      setMobileErr('Mobile numbers start with 6, 7, 8 or 9');
      return;
    }
    if (!branchId) {
      setMobileErr('Select a branch first');
      return;
    }
    setSearching(true);
    timer.current = setTimeout(() => {
      search(m);
      setSearching(false);
    }, 450);
  };

  // Following a link to a sale (e.g. from the bell) while already on this page.
  useEffect(() => {
    if (saleParam && saleParam !== saleId) setSaleId(saleParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleParam]);

  // Opening an existing sale (?sale=id): load its customer into the form above.
  const loadedSale = useRef(null);
  useEffect(() => {
    if (!sale || !saleCustomer || loadedSale.current === sale.id || dataLoading) return;
    loadedSale.current = sale.id;
    const visit = visits.find((x) => x.id === sale.visitId);
    const intake = visit?.intake ?? {};
    const isPledge = sale.txnModel === 'pledge_release';
    setMobile(saleCustomer.mobile);
    search(saleCustomer.mobile, {
      broughtGold: 'yes',
      txnModel: sale.txnModel,
      payoutMode: sale.payoutMode || saleCustomer.payoutMode || 'cash',
      grossWeight: intake.grossWeight ?? '',
      pieces: intake.pieces ?? '',
      hallmark: intake.hallmark ?? null,
      walkInType: intake.walkInType || 'Direct',
      ornamentPhotos: isPledge ? [] : intake.photos ?? sale.photos ?? [],
      slipPhotos: isPledge ? intake.photos ?? sale.photos ?? [] : [],
      followUpDate: null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sale?.id, saleCustomer?.id, dataLoading]);

  // Unsaved walk-in: keep what's typed so a page reload doesn't lose it.
  const restoredDraft = useRef(false);
  useEffect(() => {
    if (restoredDraft.current || dataLoading || viewMode) return;
    restoredDraft.current = true;
    if (saleParam || params.get('mobile')) return;
    const draft = readDraft();
    if (!draft) return;
    setMobile(draft.mobile ?? '');
    form.setValues({ ...EMPTY, ...draft.values });
    if (draft.mobile?.length === 10) {
      setLookup({ mobile: draft.mobile, customer: customers.find((c) => c.mobile === draft.mobile || c.altMobile === draft.mobile) ?? null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataLoading]);

  useEffect(() => {
    if (viewMode) return undefined; // viewing a transaction never touches the walk-in draft
    if (!restoredDraft.current && !saleId) return undefined;
    const t = setTimeout(() => {
      const empty = !mobile && JSON.stringify(form.values) === JSON.stringify(EMPTY);
      if (saleId || empty) clearDraft();
      else writeDraft({ mobile, values: form.values });
    }, 400);
    return () => clearTimeout(t);
  }, [form.values, mobile, saleId, viewMode]);

  // Arriving with ?mobile= (e.g. from a lead) runs the lookup once data is loaded.
  useEffect(() => {
    if (mobile.length === 10 && customers.length && !lookup && params.get('mobile')) onMobileChange(mobile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customers.length]);

  const reset = () => {
    clearTimeout(timer.current);
    if (!viewMode) clearDraft();
    setSaleId(null);
    setFresh(null);
    loadedSale.current = null;
    if (viewMode) navigate('/walk-in');
    else if (params.get('sale')) navigate('/walk-in', { replace: true });
    setSearching(false);
    setLookup(null);
    setMobile('');
    setMobileErr(null);
    form.setValues(EMPTY);
  };

  /** Clears the walk-in completely; a draft sale (never sent for approval) is deleted too. */
  const startOver = () => {
    const draftSale = sale?.status === 'draft' ? sale : null;
    modals.openConfirmModal({
      title: 'Start this walk-in again?',
      centered: true,
      children: (
        <Text size="sm">
          {draftSale ? (
            <>Everything on this page will be cleared and draft sale <b>{draftSale.ref}</b> will be deleted. Customer details already saved stay in the system.</>
          ) : sale ? (
            <>The page will be cleared for a new walk-in. Sale <b>{sale.ref}</b> has already been sent to head office, so it is kept; you can reopen it from Open sales.</>
          ) : (
            <>Everything typed on this page will be cleared.</>
          )}
        </Text>
      ),
      labels: { confirm: 'Yes, clear everything', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        if (draftSale) {
          try {
            await discardSale(draftSale.id, user);
          } catch (err) {
            notifications.show({ color: 'red', title: 'Could not clear the sale', message: err.message });
            return;
          }
        }
        reset();
        qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'market-rates' });
        notifications.show({ color: 'green', message: 'Walk-in cleared. Ready for a new one.' });
      },
    });
  };

  /** Gold in hand ↔ gold in pledge: the gold details (and an open draft sale) start over for the new model. */
  const changeModel = (next) => {
    if (!next || next === form.values.txnModel) return;
    const apply = () =>
      form.setValues({
        ...form.values,
        txnModel: next,
        grossWeight: '',
        pieces: '',
        hallmark: null,
        ornamentPhotos: [],
        slipPhotos: [],
        payoutMode: lookup?.customer?.payoutMode || 'cash',
      });
    if (!sale) {
      apply();
      return;
    }
    const label = TXN_TYPES[next];
    modals.openConfirmModal({
      title: `Switch to ${label}?`,
      centered: true,
      children: <Text size="sm">The details entered in sale <b>{sale.ref}</b> below (amounts, ornaments, photos and payment) will be cleared so you can fill them in for {label.toLowerCase()}.</Text>,
      labels: { confirm: `Switch to ${label}`, cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          const updated = await changeSaleModel(sale.id, next, user);
          setFresh({ sale: updated, customer: saleCustomer });
          apply();
          await qc.invalidateQueries({ queryKey: ['sales'] });
        } catch (err) {
          notifications.show({ color: 'red', title: 'Could not switch', message: err.message });
        }
      },
    });
  };

  const existing = lookup?.customer;
  const v = form.values;
  const gold = v.broughtGold;
  const pledge = v.txnModel === 'pledge_release';
  const otherBranch = existing && existing.branchId !== branchId ? branches.find((b) => b.id === existing.branchId) : null;
  const branchName = branches.find((b) => b.id === branchId)?.name;

  /** Validates for the chosen action. Returns true when the form is good to go. */
  const check = (which) => {
    intent.current = which;
    if (!lookup) {
      setMobileErr(searching ? 'Still checking this number, try again' : 'Enter a valid 10-digit mobile number');
      focusFirstError();
      return false;
    }
    const bad = form.validate().hasErrors;
    if (bad) focusFirstError();
    return !bad;
  };

  const persist = async (which) => {
    setBusyIntent(which);
    const customer = await save.run(
      {
        branchId,
        customerId: existing?.id ?? null,
        details: {
          name: v.name,
          mobile: lookup.mobile,
          altMobile: v.altMobile,
          area: v.area,
          city: v.city,
          state: v.state,
          leadSource: existing?.leadSource || 'Walk-in',
          payoutMode: v.payoutMode,
          idType: v.idType,
          idNumber: v.idNumber,
          pan: v.pan,
          aadhaarLast4: existing?.aadhaarLast4 ?? '',
          gstin: v.gstin,
          nominee: { name: v.nomineeName, relation: v.nomineeRelation, phone: v.nomineePhone },
        },
        broughtGold: gold === 'yes',
        intent: which,
        txnModel: v.txnModel,
        intake: { grossWeight: v.grossWeight, pieces: v.pieces, hallmark: v.hallmark, walkInType: v.walkInType, photos: pledge ? v.slipPhotos : v.ornamentPhotos },
        noGoldReason: gold === 'no' ? v.noGoldReason : '',
        noGoldNote: gold === 'no' ? v.noGoldNote : '',
        followUpDate: v.followUpDate,
      },
      user,
    );
    setBusyIntent(null);
    if (customer) clearDraft();
    return customer;
  };

  const proceedToSale = async () => {
    if (!check('sale')) return;
    const customer = await persist('sale');
    if (!customer) return;
    setStartingSale(true);
    try {
      const created = await createSale(
        {
          branchId,
          customerId: customer.id,
          visitId: customer.visitId,
          txnModel: v.txnModel,
          gross: v.grossWeight,
          pcs: v.pieces,
          photos: pledge ? v.slipPhotos : v.ornamentPhotos,
          payoutMode: v.payoutMode,
        },
        user,
      );
      setLookup({ mobile: customer.mobile, customer });
      loadedSale.current = created.id;
      setFresh({ sale: created, customer });
      setSaleId(created.id);
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'market-rates' });
      navigate(`/walk-in?sale=${created.id}`, { replace: true });
      setTimeout(() => document.getElementById('sale-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
    } catch (err) {
      notifications.show({ color: 'red', title: 'Could not start the sale', message: err.message });
    } finally {
      setStartingSale(false);
    }
  };

  /** Saves edits made to the customer form above before the sale goes for approval. */
  const syncCustomer = async () => {
    intent.current = 'sale';
    if (form.validate().hasErrors) {
      notifications.show({ color: 'red', title: 'Check the customer details', message: 'Fix the highlighted field at the top of the page.' });
      focusFirstError();
      return false;
    }
    try {
      await updateCustomer(
        sale.customerId,
        {
          name: v.name, altMobile: v.altMobile, area: v.area, city: v.city, state: v.state,
          idType: v.idType, idNumber: v.idNumber, pan: v.pan, gstin: v.gstin,
          nominee: { name: v.nomineeName, relation: v.nomineeRelation, phone: v.nomineePhone },
        },
        user,
      );
      return true;
    } catch (err) {
      notifications.show({ color: 'red', title: 'Could not update the customer', message: err.message });
      return false;
    }
  };

  const logEnquiry = async () => {
    if (!check('enquiry')) return;
    if (!(await persist('enquiry'))) return;
    // Only head office has the Enquiries page; the branch just starts the next walk-in.
    if (can('history.view')) navigate('/enquiries');
    else reset();
  };

  const openSlip = () => {
    if (check('slip')) setSlipOpen(true);
  };

  const saveSlip = async (input, quote) => {
    const customer = await persist('slip');
    if (!customer) return;
    printSlip({ customer: customer.name, mobile: customer.mobile, branch: branchName, quote, input });
    setSlipOpen(false);
    reset();
  };

  const upper = (field) => ({
    ...form.getInputProps(field),
    onChange: (e) => form.setFieldValue(field, e.currentTarget.value.toUpperCase()),
  });
  const phone = (field) => ({
    ...form.getInputProps(field),
    inputMode: 'numeric',
    maxLength: 10,
    onChange: (e) => form.setFieldValue(field, digits(e.currentTarget.value, 10)),
  });

  const statusBadge = searching ? (
    <Badge variant="light" color="gray" leftSection={<Loader size={10} color="gray" />}>Searching…</Badge>
  ) : existing ? (
    <Badge variant="light" color="green" leftSection={<IconCircleCheck size={12} />} className="fade-in">Returning · {existing.code}</Badge>
  ) : lookup ? (
    <Badge variant="light" color="blue" leftSection={<IconUserPlus size={12} />} className="fade-in">New customer</Badge>
  ) : null;

  const inactive = existing?.status === 'inactive';
  const blacklisted = !!existing?.blacklisted;
  // Once a sale is sent for approval the walk-in details can't change any more.
  const locked = !!sale && !['draft', 'rejected'].includes(sale.status);

  return (
    <>
      <Group justify="space-between" mb="sm" gap="xs">
        {viewMode ? (
          <div>
            <Breadcrumbs separatorMargin={6} mb={2}>
              <Anchor component={Link} to="/transactions" size="sm">Transactions</Anchor>
              <Text size="sm" c="dimmed">{sale?.ref ?? '…'}</Text>
            </Breadcrumbs>
            <Group gap="xs" align="baseline">
              <Title order={3} fz={20}>{sale ? TXN_TYPES[sale.txnModel] : 'Transaction'}</Title>
              {saleCustomer && <Text size="sm" c="dimmed">· {saleCustomer.name} · {saleCustomer.mobile}</Text>}
              {sale && <Badge color={SALE_STATUS[sale.status].color}>{sale.status === 'billed' ? 'Billed' : SALE_STATUS[sale.status].label}</Badge>}
            </Group>
          </div>
        ) : (
          <Group gap="xs" align="baseline">
            <Title order={3} fz={20}>New walk-in</Title>
            <Text size="sm" c="dimmed" visibleFrom="sm">· returning customers fill in automatically from the mobile number</Text>
          </Group>
        )}
        <Group gap="xs">
        {!viewMode && (
          <Button variant="default" size="xs" leftSection={<IconRefresh size={14} />} onClick={startOver}>
            Refresh
          </Button>
        )}
        {sale?.status === 'billed' && sale.transactionId && (
          <Button size="xs" leftSection={<IconPrinter size={15} />} component="a" href={`/print/bill/${sale.transactionId}`} target="_blank" className="fade-in">
            Print bill
          </Button>
        )}
        {!viewMode && openSales.length > 0 && (
          <Menu position="bottom-end" width={340} shadow="md">
            <Menu.Target>
              <Button variant="light" size="xs" leftSection={<IconFileDescription size={14} />}>
                Open sales · {openSales.length}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>Sales not billed yet</Menu.Label>
              {openSales.slice(0, 12).map((x) => {
                const c = customers.find((cu) => cu.id === x.customerId);
                return (
                  <Menu.Item
                    key={x.id}
                    onClick={() => {
                      reset();
                      setSaleId(x.id);
                      navigate(`/walk-in?sale=${x.id}`, { replace: true });
                    }}
                    rightSection={<Badge size="xs" color={SALE_STATUS[x.status].color}>{SALE_STATUS[x.status].label}</Badge>}
                  >
                    <Text size="sm" fw={500}>{c?.name ?? 'Customer'}</Text>
                    <Text size="xs" c="dimmed">{x.ref} · {fmtDateTime(x.createdAt)}</Text>
                  </Menu.Item>
                );
              })}
            </Menu.Dropdown>
          </Menu>
        )}
        </Group>
      </Group>

      <Stack gap="md">
        {locked && (
          <Alert color="gray" variant="light" icon={<IconLock size={16} />} py={8}>
            This sale has been sent to head office, so the customer and visit details below are locked.
          </Alert>
        )}
        <fieldset disabled={locked} className="plain-fieldset">
        <Stack gap="md">
        <Grid gutter="md">
          {/* Customer */}
          <Grid.Col span={{ base: 12, lg: 7 }}>
            <Card padding="md" h="100%">
              <CardTitle
                icon={IconUser}
                title="Customer"
                hint={existing ? `last visit ${fmtDateTime(existing.lastVisitAt)}` : null}
                right={
                  <Group gap="xs" wrap="nowrap">
                    {statusBadge}
                    {picker && cloneElement(picker, { label: null, size: 'xs', w: 200, 'aria-label': 'Branch' })}
                  </Group>
                }
              />
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="md" verticalSpacing="sm">
                <TextInput
                  label="Mobile number"
                  withAsterisk
                  placeholder="10-digit mobile"
                  leftSection={<IconDeviceMobile size={16} />}
                  rightSection={searching ? <Loader size={14} /> : lookup ? <CloseButton size="sm" aria-label="Clear" onClick={reset} /> : null}
                  value={mobile}
                  onChange={(e) => onMobileChange(e.currentTarget.value)}
                  error={mobileErr}
                  inputMode="numeric"
                  autoFocus
                />
                <TextInput label="Full name" withAsterisk ref={nameRef} placeholder="As on ID" {...form.getInputProps('name')} />
                <TextInput label="Alternate mobile" placeholder="Optional" {...phone('altMobile')} />
                <TextInput label="Area / locality" {...form.getInputProps('area')} />
                <TextInput label="City" {...form.getInputProps('city')} />
                <TextInput label="State" {...form.getInputProps('state')} />
              </SimpleGrid>
              <Divider
                my="sm"
                labelPosition="left"
                label={
                  <Group gap={6}>
                    <IconUsers size={14} />
                    <Text size="xs" fw={600}>Nominee</Text>
                    <Text size="xs" c="dimmed">optional</Text>
                  </Group>
                }
              />
              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md" verticalSpacing="sm">
                <TextInput label="Nominee name" {...form.getInputProps('nomineeName')} />
                <Select label="Relation" placeholder="Select" data={RELATIONS} clearable allowDeselect {...form.getInputProps('nomineeRelation')} />
                <TextInput label="Nominee mobile" {...phone('nomineePhone')} />
              </SimpleGrid>
              {blacklisted && (
                <Alert color="red" variant="filled" icon={<IconAlertTriangle size={16} />} p="xs" mt="sm" title="Blacklisted customer">
                  {existing.blacklistReason || 'Head office has blacklisted this customer.'} A sale cannot be started. Contact head office.
                </Alert>
              )}
              {inactive && (
                <Alert color="red" icon={<IconAlertTriangle size={16} />} p="xs" mt="sm">
                  This customer is inactive. A manager must reactivate them before a new visit.
                </Alert>
              )}
              {otherBranch && (
                <Alert color="blue" p="xs" mt="sm">
                  Registered at <b>{otherBranch.name}</b>. This visit will be logged to your branch.
                </Alert>
              )}
            </Card>
          </Grid.Col>

          {/* KYC */}
          <Grid.Col span={{ base: 12, lg: 5 }}>
              <Card padding="md" h="100%">
                <CardTitle icon={IconId} title="KYC" hint={`ID needed for sale · PAN above ${inr(PAN_THRESHOLD)}`} />
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md" verticalSpacing="sm">
                  <Select label="ID type" placeholder="Select" data={ID_TYPES} clearable allowDeselect {...form.getInputProps('idType')} />
                  <TextInput label="ID number" placeholder="Full number as on ID" {...upper('idNumber')} />
                  <TextInput label="PAN" placeholder="ABCDE1234F" maxLength={10} {...upper('pan')} />
                  <TextInput label="GSTIN" placeholder="Business customers" maxLength={15} {...upper('gstin')} />
                </SimpleGrid>
                <Divider my="sm" />
                <Radio.Group label="Did the customer bring gold today?" withAsterisk {...form.getInputProps('broughtGold')}>
                  <Group gap="md" mt={4}>
                    <Radio value="yes" label="Yes" color="green" />
                    <Radio value="no" label="No, only enquiry" color="red" />
                  </Group>
                </Radio.Group>
              </Card>
          </Grid.Col>
        </Grid>

        {/* Visit: appears once "Did the customer bring gold today?" is answered (always shown for an open sale). */}
        {(gold || sale) && (
        <Card padding="md" className="fade-in">
          <CardTitle icon={IconCoins} title="Visit" hint={ratesToday ? `today's rate · cash ${inr(ratesToday.cash)}/g · IMPS ${inr(ratesToday.imps)}/g` : "today's rate not set yet"} />

          {gold === 'yes' && (
            <Radio.Group label="Transaction model" withAsterisk className="fade-in" {...form.getInputProps('txnModel')} onChange={changeModel}>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" mt={4}>
                <Choice value={TXN_MODELS[0].value} icon={IconCash} title={TXN_MODELS[0].label} text={TXN_MODELS[0].description} />
                <Choice value={TXN_MODELS[1].value} icon={IconBuildingBank} title={TXN_MODELS[1].label} text={TXN_MODELS[1].description} />
              </SimpleGrid>
            </Radio.Group>
          )}
          {gold === 'no' && (
            <Paper withBorder p="sm" radius="md" className="fade-in reason-box">
              <Group gap={6} mb={6}>
                <IconInfoCircle size={15} color="var(--mantine-color-orange-6)" />
                <Text size="sm" fw={500}>Why no gold today?</Text>
                <Text size="xs" c="dimmed">optional, helps follow-up</Text>
              </Group>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <Select placeholder="Select reason" data={NO_GOLD_REASONS} clearable aria-label="Reason" {...form.getInputProps('noGoldReason')} />
                <TextInput placeholder="Note (optional)" aria-label="Reason note" {...form.getInputProps('noGoldNote')} />
              </SimpleGrid>
            </Paper>
          )}

          <Collapse expanded={gold === 'yes'}>
            <Paper withBorder p="sm" mt="md" radius="md" className="intake-box">
              <Group gap={6} mb="xs">
                <IconDiamond size={16} color="var(--mantine-primary-color-filled)" />
                <Text size="sm" fw={600}>What gold did they bring?</Text>
                <Text size="xs" c="dimmed" visibleFrom="sm">· quick snapshot, full per-ornament check happens on the estimate</Text>
              </Group>
              <Grid gutter="sm">
                <Grid.Col span={{ base: 6, md: 2 }}>
                  <NumberInput label="Gross weight (g)" placeholder="e.g. 17.130" min={0} decimalScale={3} hideControls {...form.getInputProps('grossWeight')} />
                </Grid.Col>
                <Grid.Col span={{ base: 6, md: 2 }}>
                  <NumberInput label="No. of ornaments" placeholder="e.g. 6" min={1} allowDecimal={false} hideControls {...form.getInputProps('pieces')} />
                </Grid.Col>
                <Grid.Col span={{ base: 6, md: 2.5 }}>
                  <Select label="Hallmark" placeholder="Select" data={HALLMARK_OPTIONS} clearable {...form.getInputProps('hallmark')} />
                </Grid.Col>
                <Grid.Col span={{ base: 6, md: 2.5 }}>
                  <Select label="Walk-in type" data={WALKIN_TYPES} allowDeselect={false} {...form.getInputProps('walkInType')} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, md: 3 }}>
                  {pledge ? (
                    <PhotoInput key="slip" label="Pledge slip photos" value={v.slipPhotos} onChange={(p) => form.setFieldValue('slipPhotos', p)} />
                  ) : (
                    <PhotoInput key="ornament" label="Ornament photos" value={v.ornamentPhotos} onChange={(p) => form.setFieldValue('ornamentPhotos', p)} />
                  )}
                </Grid.Col>
                <Grid.Col span={{ base: 12, md: 7 }}>
                  <Radio.Group label="Preferred payout" {...form.getInputProps('payoutMode')}>
                    <Group gap="md" mt={4}>
                      {PAYOUT_MODES.map((m) => (
                        <Radio key={m.value} value={m.value} label={m.label} />
                      ))}
                    </Group>
                  </Radio.Group>
                </Grid.Col>
                <Grid.Col span={{ base: 12, md: 5 }}>
                  <DatePickerInput
                    label="Follow-up date (enquiry)"
                    placeholder="Pick a date"
                    leftSection={<IconCalendar size={16} />}
                    minDate={dayjs().format('YYYY-MM-DD')}
                    valueFormat="DD MMM YYYY"
                    clearable
                    {...form.getInputProps('followUpDate')}
                  />
                </Grid.Col>
              </Grid>
            </Paper>
          </Collapse>

          {gold !== 'yes' && (
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md" mt="md">
              <DatePickerInput
                  label="Follow-up date (enquiry)"
                  placeholder="Pick a date"
                  leftSection={<IconCalendar size={16} />}
                  minDate={dayjs().format('YYYY-MM-DD')}
                  valueFormat="DD MMM YYYY"
                  clearable
                  {...form.getInputProps('followUpDate')}
                />
            </SimpleGrid>
          )}

          {sale ? (
            <Group mt="md" gap="xs" justify="space-between" className="fade-in">
              <Text size="sm" c="dimmed">Sale {sale.ref} is open below. Changes to the customer above are saved when you submit it.</Text>
              <Button variant="subtle" size="xs" onClick={() => document.getElementById('sale-section')?.scrollIntoView({ behavior: 'smooth' })}>Go to sale ↓</Button>
            </Group>
          ) : (
          <Stack gap="xs" mt="md">
            {gold === 'yes' && (
              <Button size="md" fullWidth leftSection={<IconCash size={18} />} onClick={proceedToSale} loading={busyIntent === 'sale' || startingSale} disabled={inactive || blacklisted || (!!busyIntent && busyIntent !== 'sale')} className="fade-in">
                Proceed to sale
              </Button>
            )}
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
              <Button variant="outline" leftSection={<IconFileDescription size={16} />} onClick={openSlip} disabled={inactive || !!busyIntent}>
                Estimate slip
              </Button>
              <Button variant="default" leftSection={<IconPhoneCall size={16} />} onClick={logEnquiry} loading={busyIntent === 'enquiry'} disabled={inactive || (!!busyIntent && busyIntent !== 'enquiry')}>
                Log enquiry
              </Button>
            </SimpleGrid>
            <Group justify="space-between" gap="xs">
              <Text size="xs" c="dimmed">
                Sale needs gold and KYC. Estimate slip gives a quick price here with no KYC or payment. Enquiry is for follow-up later.
              </Text>
              <Button variant="subtle" color="gray" size="xs" onClick={reset}>
                Clear form
              </Button>
            </Group>
          </Stack>
          )}
        </Card>
        )}
        </Stack>
        </fieldset>

        {sale && <SaleSection
            key={sale.id + sale.status + sale.txnModel}
            sale={sale}
            customer={saleCustomer}
            beforeSubmit={syncCustomer}
            onNext={reset}
            onCustomerError={(field, message) => {
              form.setFieldError(field, message);
              focusFirstError();
            }}
          />}
        {saleId && !sale && (dataLoading || startingSale ? (
          <Card padding="lg">
            <Group gap="sm" justify="center"><Loader size="sm" /><Text size="sm" c="dimmed">Opening the sale…</Text></Group>
          </Card>
        ) : (
          <Alert color="orange" icon={<IconAlertTriangle size={16} />} title="Sale not found">
            It may have been removed. <Button variant="subtle" size="compact-xs" onClick={reset}>Start a new walk-in</Button>
          </Alert>
        ))}
      </Stack>

      {slipOpen && (
        <EstimateSlipModal
          opened
          onClose={() => setSlipOpen(false)}
          rates={ratesToday}
          defaults={{ gross: v.grossWeight, pcs: v.pieces }}
          onSave={saveSlip}
          saving={busyIntent === 'slip'}
        />
      )}
    </>
  );
}
