import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconAlertCircle, IconArrowRight, IconLock, IconUser } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { canOpenPath } from '../auth/permissions';
import { BRAND } from '../config';
import { Logo } from '../components/Logo';


// Gold-themed shapes drawn in the background (soft, slow-floating). Inline SVG so nothing is downloaded.
function GoldBar() {
  return (
    <svg viewBox="0 0 120 70" aria-hidden>
      <defs>
        <linearGradient id="lgBarTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6dd8c" /><stop offset="1" stopColor="#d4a537" /></linearGradient>
        <linearGradient id="lgBarFront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e2b445" /><stop offset="1" stopColor="#b5841f" /></linearGradient>
      </defs>
      <polygon points="22,8 98,8 112,30 8,30" fill="url(#lgBarTop)" />
      <polygon points="8,30 112,30 104,62 16,62" fill="url(#lgBarFront)" />
      <text x="60" y="51" textAnchor="middle" fontSize="13" fontWeight="700" fill="#8a6212" fontFamily="Georgia, serif">999.9</text>
    </svg>
  );
}
function Coin() {
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs><radialGradient id="lgCoin" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stopColor="#fbe7a1" /><stop offset="0.6" stopColor="#dcae3f" /><stop offset="1" stopColor="#b07d1c" /></radialGradient></defs>
      <circle cx="40" cy="40" r="36" fill="url(#lgCoin)" />
      <circle cx="40" cy="40" r="28" fill="none" stroke="#9c6f16" strokeWidth="2" strokeDasharray="3 3" />
      <text x="40" y="51" textAnchor="middle" fontSize="30" fontWeight="700" fill="#8a6212" fontFamily="Georgia, serif">₹</text>
    </svg>
  );
}
function Ring() {
  return (
    <svg viewBox="0 0 80 90" aria-hidden>
      <circle cx="40" cy="56" r="26" fill="none" stroke="#d6a63a" strokeWidth="7" />
      <circle cx="40" cy="56" r="26" fill="none" stroke="#f3d98b" strokeWidth="2" strokeDasharray="10 30" />
      <polygon points="40,6 54,20 40,34 26,20" fill="#e9f2f7" stroke="#9bb8c9" strokeWidth="1.5" />
      <polyline points="26,20 54,20" stroke="#9bb8c9" strokeWidth="1" fill="none" />
    </svg>
  );
}
function Diamond() {
  return (
    <svg viewBox="0 0 80 70" aria-hidden>
      <polygon points="16,6 64,6 78,24 40,66 2,24" fill="#fdf6e0" stroke="#d1a43c" strokeWidth="2" />
      <polyline points="2,24 78,24" stroke="#d1a43c" strokeWidth="1.5" fill="none" />
      <polyline points="16,6 28,24 40,66 52,24 64,6" stroke="#d1a43c" strokeWidth="1.2" fill="none" />
      <polyline points="28,24 40,6 52,24" stroke="#d1a43c" strokeWidth="1.2" fill="none" />
    </svg>
  );
}
function Sparkle() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden>
      <path d="M20 0 C22 14 26 18 40 20 C26 22 22 26 20 40 C18 26 14 22 0 20 C14 18 18 14 20 0 Z" fill="#e2b445" />
    </svg>
  );
}
const SHAPES = { bar: GoldBar, coin: Coin, ring: Ring, diamond: Diamond, sparkle: Sparkle };
// [shape, left %, top %, size px, rotate deg, float duration s]
const DECOR = [
  ['bar', 6, 12, 130, -14, 8.8], ['coin', 84, 9, 84, 10, 6.9], ['ring', 12, 70, 90, 12, 8.1], ['diamond', 80, 66, 96, -8, 9.4],
  ['coin', 3, 44, 56, -20, 7.5], ['bar', 70, 84, 110, 8, 10.0], ['sparkle', 24, 22, 26, 0, 3.8], ['sparkle', 72, 30, 20, 0, 4.4],
  ['sparkle', 90, 46, 24, 0, 5.0], ['sparkle', 30, 86, 18, 0, 4.1], ['diamond', 40, 4, 48, 12, 7.5], ['coin', 52, 90, 46, 18, 6.2],
  ['ring', 92, 24, 54, -16, 8.8],
];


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
      {/* Soft gold objects floating in the background */}
      <div className="lg-decor" aria-hidden>
        {DECOR.map(([shape, x, y, size, rot, dur], k) => {
          const Shape = SHAPES[shape];
          return (
            <span key={k} className={`lg-obj lg-obj--${shape}`} style={{ left: `${x}%`, top: `${y}%`, width: size, '--rot': `${rot}deg`, animationDuration: `${dur}s`, animationDelay: `${-k * 1.3}s` }}>
              <Shape />
            </span>
          );
        })}
      </div>

      <main className="lg-main">
        <div className="lg-card" key={shake} data-shake={shake > 0 || undefined}>
          <div className="lg-logo-wrap lg-in" style={{ '--d': '0ms' }}>
            <div className="lg-logo">
              <Logo variant="full" size={340} radius={0} style={{ width: '100%', height: 'auto', aspectRatio: '4 / 3' }} />
              <span className="lg-shine" />
            </div>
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
                  placeholder="Enter your username"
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
                  placeholder="Enter your password"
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

          <Text size="xs" c="dimmed" ta="center" mt="md" className="lg-in" style={{ '--d': '300ms' }}>
            Forgot your password? Ask head office to reset it.
          </Text>
        </div>

        <div className="lg-below lg-in" style={{ '--d': '360ms' }}>
          <Text size="xs" c="dimmed">© {new Date().getFullYear()} {BRAND.name}</Text>
        </div>
      </main>
    </div>
  );
}
