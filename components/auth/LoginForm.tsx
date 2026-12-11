'use client';

import { useActionState, useState, type FormEvent } from 'react';
import { useFormStatus } from 'react-dom';

import {
  login,
  type LoginFormState,
} from '@/app/(auth)/login/actions';

const INITIAL_STATE: LoginFormState = {
  email: '',
  error: null,
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="block text-center w-full p-4 rounded-[15px] bg-linear-to-b from-[#F4977E] to-[#EE8164] text-white font-extrabold text-base cursor-default shadow-[0_10px_22px_-8px_rgba(238,129,100,0.7)] disabled:cursor-not-allowed disabled:opacity-70"
    >
      {pending ? 'Ingresando…' : 'Iniciar sesión'}
    </button>
  );
}

type LoginFormProps = {
  next?: string;
};

export default function LoginForm({ next = '' }: LoginFormProps) {
  const [state, formAction, pending] = useActionState(login, INITIAL_STATE);
  const [email, setEmail] = useState(INITIAL_STATE.email);
  const [validationError, setValidationError] = useState<string | null>(null);
  const error = validationError ?? state.error;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (pending) {
      event.preventDefault();
      return;
    }

    const password = new FormData(event.currentTarget).get('password');

    if (!email.trim() || typeof password !== 'string' || !password) {
      event.preventDefault();
      setValidationError('Completá tu email y contraseña.');
      return;
    }

    if (!EMAIL_PATTERN.test(email.trim())) {
      event.preventDefault();
      setValidationError('Ingresá un email válido.');
      return;
    }

    setValidationError(null);
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} noValidate>
      <input type="hidden" name="next" value={next} readOnly />

      {/* Email */}
      <label
        htmlFor="email"
        className="block text-xs font-bold tracking-wider text-[#94887B] mb-2"
      >
        EMAIL
      </label>
      <input
        id="email"
        type="email"
        name="email"
        required
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'login-error' : undefined}
        className="w-full p-3.5 px-4 rounded-[14px] border-[1.5px] border-[#EADFD0] bg-white text-base text-[#3F362E] mb-4 placeholder:text-[#B6A99B]"
      />

      {/* Password */}
      <label
        htmlFor="password"
        className="block text-xs font-bold tracking-wider text-[#94887B] mb-2"
      >
        CONTRASEÑA
      </label>
      <input
        id="password"
        type="password"
        name="password"
        required
        autoComplete="current-password"
        defaultValue=""
        placeholder="••••••••"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'login-error' : undefined}
        className="w-full p-3.5 px-4 rounded-[14px] border-[1.5px] border-[#EADFD0] bg-white text-base text-[#3F362E] mb-2.5 placeholder:text-[#B6A99B]"
      />

      {error ? (
        <p
          id="login-error"
          role="alert"
          className="mt-1 mb-4 text-sm font-bold text-[#C5503A]"
        >
          {error}
        </p>
      ) : null}

      {/* Forgot password */}
      <div className="text-right mb-5">
        <span className="text-[#C5503A] text-[13.5px] font-bold cursor-default">
          ¿Olvidaste tu contraseña?
        </span>
      </div>

      <SubmitButton />
    </form>
  );
}
