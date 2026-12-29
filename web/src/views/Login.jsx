import { useEffect, useRef, useState } from 'react';
import { usePortal } from '../portal.jsx';
import { Icon } from '../components/Icon.jsx';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

function loadGsi() {
  if (window.google && window.google.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Google sign-in is not working. Check your connection'));
    document.head.appendChild(s);
  });
}

// Any domain starting with the prefix ("scube") is a company domain. The server checks it again.
const companyDomain = (email, prefix) => {
  const d = email.split('@')[1] || '';
  return d.startsWith(prefix) && d.includes('.');
};

export function Login() {
  const { config } = usePortal();
  const domain = config ? config.domain : 'scube-ergo.com';
  const google = !!(config && config.googleClientId);
  const otp = !!(config && config.otpLogin);

  return (
    <div className="login">
      <section className="login-art">
        <div className="login-brand"><img src="/scube-mark.png" alt="" width="56" height="56" /><span>S CUBE</span></div>
        <div className="login-copy">
          <h1>Welcome to <br /><em>S Cube Employee Portal</em></h1>
          <p>Your one-stop destination for company updates, learning and more.</p>
        </div>
        <div className="login-shapes" aria-hidden="true"><span className="h1" /><span className="h2" /></div>
      </section>
      <section className="login-panel">
        <div className="login-card">
          {otp ? <EmailCodeSignIn domain={domain} /> : <><h2>Sign in</h2><p className="muted">Use your S Cube Google Workspace account. No separate password needed.</p></>}
          {google && <>{otp && <div className="or-divider"><span>or</span></div>}<GoogleButton /></>}
          {!google && !otp && <p className="reach-note">Sign-in isn’t set up yet. Add GOOGLE_CLIENT_ID or SMTP settings on the server.</p>}
        </div>
      </section>
    </div>
  );
}

// Admins who set a password on My profile can sign in with it instead of an emailed code.
function PasswordSignIn({ domain, email: startEmail, onBack }) {
  const { config, signInPassword } = usePortal();
  const prefix = (config && config.domainPrefix) || 'scube';
  const [email, setEmail] = useState(startEmail || '');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError(`Enter your full work email, like name@${domain}.`);
    if (!companyDomain(clean, prefix)) return setError(`Only @${prefix}… company email addresses can sign in.`);
    if (!password) return setError('Enter your password.');
    setBusy(true);
    try {
      await signInPassword(clean, password);
    } catch (err) {
      setError(err.message);
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <form className="otp-form" onSubmit={submit} noValidate>
      <h2>Sign In</h2>
      <p className="muted">Enter your work email and password to access your employee portal. Passwords are for admins who set one on My profile.</p>
      <div className="field">
        <label htmlFor="pw-email">Work Email</label>
        <div className="input-icon"><Icon name="mail" size={20} />
        <input id="pw-email" type="email" inputMode="email" autoComplete="username" placeholder={`name@${domain}`}
          value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!startEmail} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pw-pass">Password</label>
        <div className="pw-wrap input-icon"><Icon name="lock" size={20} />
          <input id="pw-pass" type={show ? 'text' : 'password'} autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} autoFocus={!!startEmail} placeholder="Enter your password" />
          <button type="button" className="pw-show" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}><Icon name={show ? 'eye' : 'eyeOff'} size={20} /></button>
        </div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="primary-button wide" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</button>
      <div className="otp-links">
        <button type="button" className="text-button" disabled={busy} onClick={onBack}>Forgot password? Email me a code</button>
      </div>
    </form>
  );
}

// Step 1: work email → Continue (a 6-digit code is emailed). Step 2: enter the code.
function EmailCodeSignIn({ domain }) {
  const { config, requestCode, verifyCode } = usePortal();
  const prefix = (config && config.domainPrefix) || 'scube';
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const codeInput = useRef(null);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => { if (step === 'code' && codeInput.current) codeInput.current.focus(); }, [step]);

  const send = async () => {
    setError('');
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError(`Enter your full work email, like name@${domain}.`);
    if (!companyDomain(clean, prefix)) return setError(`Only @${prefix}… company email addresses can sign in.`);
    setBusy(true);
    try {
      const res = await requestCode(clean);
      setEmail(clean);
      setCode('');
      setStep('code');
      setResendIn(res.resendIn || 60);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const verify = async (value = code) => {
    setError('');
    if (!/^\d{6}$/.test(value)) return setError('Enter the 6-digit code from the email.');
    setBusy(true);
    try {
      await verifyCode(email, value);
    } catch (e) {
      setError(e.message);
      setCode('');
      setBusy(false);
    }
  };

  if (step === 'password') {
    return <PasswordSignIn domain={domain} email={email.trim()} onBack={() => { setStep('email'); setError(''); }} />;
  }

  if (step === 'email') {
    return (
      <form className="otp-form" onSubmit={(e) => { e.preventDefault(); send(); }} noValidate>
        <h2>Sign In</h2>
        <p className="muted">Enter your work email to access your employee portal. We’ll email you a 6-digit code.</p>
        <div className="field">
          <label htmlFor="login-email">Work Email</label>
          <div className="input-icon"><Icon name="mail" size={20} />
            <input id="login-email" type="email" inputMode="email" autoComplete="email" placeholder={`name@${domain}`}
              value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </div>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button className="primary-button wide" type="submit" disabled={busy}>{busy ? 'Sending code…' : 'Continue'}</button>
        <div className="otp-links">
          <button type="button" className="text-button" disabled={busy} onClick={() => { setStep('password'); setError(''); }}>Sign in with a password instead</button>
        </div>
      </form>
    );
  }

  return (
    <form className="otp-form" onSubmit={(e) => { e.preventDefault(); verify(); }} noValidate>
      <h2>Check your email</h2>
      <p className="muted">We sent a 6-digit code to <b>{email}</b>. It expires in 10 minutes.</p>
      <div className="field">
        <label htmlFor="login-code">Sign-in code</label>
        <input
          id="login-code" ref={codeInput} className="code-input" inputMode="numeric" autoComplete="one-time-code"
          placeholder="••••••" maxLength={6} value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(v);
            if (v.length === 6 && !busy) verify(v); // sign in as soon as all 6 digits are there
          }}
        />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="primary-button wide" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
      <div className="otp-links">
        <button type="button" className="text-button" disabled={busy || resendIn > 0} onClick={send}>
          {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
        </button>
        <button type="button" className="text-button" disabled={busy} onClick={() => { setStep('email'); setError(''); }}>Use a different email</button>
      </div>
      <p className="fine">Can’t find it? Check your spam folder. The email comes from S Cube Employee Portal.</p>
    </form>
  );
}

function GoogleButton() {
  const { config, signInGoogle } = usePortal();
  const button = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    loadGsi().then(() => {
      if (cancelled || !button.current) return;
      window.google.accounts.id.initialize({
        client_id: config.googleClientId,
        // No hd hint: it takes one domain only, and we accept every scube… domain. The server checks it.
        callback: (res) => signInGoogle(res.credential).catch((e) => setError(e.message)),
      });
      window.google.accounts.id.renderButton(button.current, { theme: 'outline', size: 'large', text: 'continue_with', width: 320 });
    }).catch((e) => setError(e.message));
    return () => { cancelled = true; };
  }, [config, signInGoogle]);
  return <>{<div className="gsi-button" ref={button} />}{error && <p className="field-error">{error}</p>}</>;
}