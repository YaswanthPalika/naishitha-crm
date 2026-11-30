import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Group, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconAlertCircle, IconArrowRight, IconBuildingStore, IconChecklist, IconLock, IconReceipt2, IconShieldCheck, IconUser } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useAuth } from '../auth/AuthContext';
import { canOpenPath } from '../auth/permissions';
import { BRAND } from '../config';
import { Logo } from '../components/Logo';

const HIGHLIGHTS = [
  { icon: IconBuildingStore, text: 'Every branch, one view for head office' },
  { icon: IconReceipt2, text: 'Walk-in to invoice in a few clicks' },
  { icon: IconChecklist, text: 'Approvals and pledge release tracked step by step' },
  { icon: IconShieldCheck, text: 'KYC, PAN and cash checks built in' },
];

// Fixed positions so the sparkles look scattered but never jump between renders.
const SPARKS = [
  [8, 82, 0, 7], [18, 64, 2.4, 9], [27, 90, 4.1, 8], [36, 72, 1.2, 10], [47, 86, 3.3, 7.5],
  [58, 70, 0.6, 9.5], [66, 92, 2.9, 8.5], [75, 76, 5.2, 10], [84, 88, 1.8, 7], [92, 68, 3.9, 9],
  [13, 40, 6.1, 11], [88, 36, 4.6, 10.5], [52, 24, 7.2, 12], [30, 18, 5.6, 11.5],
];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Highlights() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % HIGHLIGHTS.length), 3200);
    return () => clearInterval(t);
  }, []);
  const H = HIGHLIGHTS[i];
  return (
    <div className="lg-highlight" key={i}>
      <H.icon size={18} stroke={1.6} />
      <span>{H.text}</span>
    </div>
  );
}

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [shake, setShake] = useState(0);
  const form = useForm({
    initialValues: { username: '', password: '' },
    validate: {
      username: (v) => (v.trim() ? null : 'Enter your username'),
      password: (v) => (v ? null : 'Enter your password'),
    },
  });

  // Go back to the page that asked for a sign-in, but only if this user is allowed to open it.
  const landing = (u) => {
    const from = location.state?.from;
    return from && canOpenPath(u, from.split('?')[0]) ? from : '/';
  };

  if (user) return <Navigate to={landing(user)} replace />;

  const submit = form.onSubmit(
    async ({ username, password }) => {
      setError(null);
      setLoading(true);
      try {
        const u = await login(username, password);
        navigate(landing(u), { replace: true });
      } catch (e) {
        setError(e.message);
        setShake((n) => n + 1);
      } finally {
        setLoading(false);
      }
    },
    () => setShake((n) => n + 1),
  );

  const caps = (e) => setCapsOn(e.getModifierState?.('CapsLock') ?? false);

  return (
    <div className="lg">
      {/* ── Brand side ─────────────────────────────── */}
      <Box visibleFrom="md" className="lg-brand">
        <div className="lg-glow" />
        <div className="lg-rays" />
        {SPARKS.map(([x, y, delay, dur], k) => (
          <span key={k} className="lg-spark" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${delay}s`, animationDuration: `${dur}s` }} />
        ))}

        <div className="lg-brand-center">
          <div className="lg-logo">
            <Logo variant="full" size={340} radius={0} style={{ background: 'transparent' }} />
            <span className="lg-shine" />
          </div>
          <Highlights />
        </div>

        <div className="lg-brand-foot">
          <span>© {new Date().getFullYear()} {BRAND.name}</span>
        </div>
      </Box>

      {/* ── Sign-in side ─────────────────────────────── */}
      <div className="lg-side">
        <div className="lg-orb lg-orb-a" />
        <div className="lg-orb lg-orb-b" />

        <div className="lg-card" key={shake} data-shake={shake > 0 || undefined}>
          <Group justify="center" hiddenFrom="md" mb="md" className="lg-in" style={{ '--d': '0ms' }}>
            <Logo variant="full" size={150} radius={14} />
          </Group>

          <Text size="xs" c="dimmed" fw={500} mb={6} className="lg-in" style={{ '--d': '40ms' }}>
            {dayjs().format('dddd, D MMMM YYYY')}
          </Text>

          <div className="lg-in" style={{ '--d': '90ms' }}>
            <Title order={2} fz={28} lh={1.15}>{greeting()} 👋</Title>
            <Text c="dimmed" size="sm" mt={4}>Sign in with the account head office gave you.</Text>
          </div>

          {error && (
            <Alert color="red" icon={<IconAlertCircle size={18} />} variant="light" mt="md" className="lg-in" style={{ '--d': '0ms' }}>
              {error}
            </Alert>
          )}

          <form onSubmit={submit}>
            <Stack gap="md" mt="lg">
              <div className="lg-in" style={{ '--d': '140ms' }}>
                <TextInput
                  size="md"
                  label="Username"
                  placeholder="your username"
                  leftSection={<IconUser size={18} />}
                  autoComplete="username"
                  autoFocus
                  classNames={{ input: 'lg-input' }}
                  {...form.getInputProps('username')}
                />
              </div>
              <div className="lg-in" style={{ '--d': '190ms' }}>
                <PasswordInput
                  size="md"
                  label="Password"
                  placeholder="••••••••"
                  leftSection={<IconLock size={18} />}
                  autoComplete="current-password"
                  classNames={{ input: 'lg-input' }}
                  onKeyUp={caps}
                  onKeyDown={caps}
                  description={capsOn ? <Text span size="xs" c="orange.7" fw={600}>Caps Lock is on</Text> : null}
                  inputWrapperOrder={['label', 'input', 'description', 'error']}
                  {...form.getInputProps('password')}
                />
              </div>
              <div className="lg-in" style={{ '--d': '240ms' }}>
                <Button type="submit" size="md" fullWidth loading={loading} className="lg-btn" rightSection={<IconArrowRight size={18} className="lg-btn-arrow" />}>
                  Sign in
                </Button>
              </div>
            </Stack>
          </form>

          <Text size="xs" c="dimmed" ta="center" mt="lg" className="lg-in" style={{ '--d': '300ms' }}>
            Forgot your password? Ask head office to reset it.
          </Text>
        </div>
      </div>
    </div>
  );
}
