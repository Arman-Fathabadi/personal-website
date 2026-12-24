'use client';

import { useState } from 'react';
import { site } from '@/data/site';
import styles from './Page.module.css';

type Field = 'name' | 'email' | 'message';
const CHECKS: Record<Field, (v: string) => string> = {
  name: (v) => (v ? '' : 'Add your name so I know who is writing.'),
  email: (v) => (!v ? 'Add your email so I can answer.' : /^\S+@\S+\.\S+$/.test(v) ? '' : 'That email looks incomplete. It should look like name@example.com.'),
  message: (v) => (v ? '' : 'Write a message first.'),
};

/** Opens the visitor's own email app with the message filled in. Nothing is sent from here. */
export default function ContactForm() {
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [opened, setOpened] = useState(false);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (f: Field) => String(data.get(f) ?? '').trim();
    const found = Object.fromEntries((Object.keys(CHECKS) as Field[]).map((f) => [f, CHECKS[f](value(f))])) as Record<Field, string>;
    setErrors(found);
    const first = (Object.keys(found) as Field[]).find((f) => found[f]);
    setOpened(!first);
    if (first) return form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    const subject = `Portfolio message from ${value('name')}`;
    const body = `${value('message')}\n\n${value('name')}\n${value('email')}`;
    window.location.href = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const field = (name: Field, label: string, input: React.ReactNode) => (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      {input}
      {errors[name] && (
        <p id={`${name}-error`} className={styles.error}>
          {errors[name]}
        </p>
      )}
    </div>
  );
  const shared = (name: Field) => ({
    id: name,
    name,
    required: true,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
    onChange: () => errors[name] && setErrors({ ...errors, [name]: '' }),
  });

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      {field('name', 'Your name', <input {...shared('name')} type="text" autoComplete="name" />)}
      {field('email', 'Your email', <input {...shared('email')} type="email" autoComplete="email" />)}
      {field('message', 'Message', <textarea {...shared('message')} rows={4} />)}
      <button type="submit" className={styles.submit}>
        Write this email
      </button>
      <p role="status" className={styles.note}>
        {opened
          ? `Your email app should be open with this message in it. If nothing happened, write to ${site.email}.`
          : 'This opens your email app with the message ready to send.'}
      </p>
    </form>
  );
}
